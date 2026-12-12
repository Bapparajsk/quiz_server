import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";
import { AppError } from "@/utils/appError";
import type { SubmitQuizAnswerInput } from "@/zod/quiz";
import { getInternalUserId, getParam } from "@/controllers/quiz/quiz-controller.utils";
import {
  invalidateUserCache,
  invalidateWeeklyActivityCache,
} from "@/services/user";
import {
  calculateQuizExplorerProgress,
  calculateQuizXP,
} from "@/services/user/user-quiz-explorer.service";
import {
  beginAttemptFinish,
  countAttemptAnswers,
  getAttemptAnswers,
  getAttemptQuestion,
  getAttemptSession,
  markAttemptCompleted,
  markAttemptExpired,
  optionOrdersMatch,
  recordAttemptAnswer,
  restoreAttemptFinish,
  storeAttemptSession,
  summarizeAttemptAnswers,
} from "@/services/quiz/quiz-attempt.service";

function isSerializationConflict(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === "P2034";
}

function isAttemptExpired(expiresAt: string): boolean {
  const expirationGraceMs = redisConfig.QUIZ_EXPIRATION_GRACE_SECONDS * 1000;
  return Date.now() >= new Date(expiresAt).getTime() + expirationGraceMs;
}

export const startQuizAttempt: RequestHandler = async (req, res) => {
  const quizId = getParam(req.params.id);
  if (redis.status !== "ready") {
    throw new AppError("Quiz attempt storage is unavailable", 503);
  }

  const internalUserId = await getInternalUserId(req.userId);
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, status: "PUBLISHED" },
    select: {
      id: true,
      title: true,
      chapter: true,
      description: true,
      difficulty: true,
      icon: true,
      duration: true,
      randomize: true,
      show_correct_answers: true,
      questions: {
        select: {
          id: true,
          question: true,
          type: true,
          points: true,
          randomize: true,
          order: true,
          correctOptionOrders: true,
          options: {
            select: { id: true, text: true, order: true },
          },
        },
        orderBy: { order: "asc" },
      },
    },
  });

  if (!quiz) {
    throw new AppError("Quiz not found", 404);
  }
  if (quiz.questions.length === 0) {
    throw new AppError("Quiz has no questions", 409);
  }

  const attemptId = randomUUID();
  const durationSeconds = quiz.duration * 60;

  const startedAt = new Date();
  const expiresAt = new Date(
    startedAt.getTime() + durationSeconds * 1000
  );

  const ttlSeconds = durationSeconds + redisConfig.QUIZ_EXTRA_TTL_SECONDS;

  await storeAttemptSession(
    attemptId,
    {
      quizId: quiz.id,
      clerkUserId: req.userId,
      internalUserId,
      startedAt: startedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      showCorrectAnswers: quiz.show_correct_answers,
      totalQuestions: quiz.questions.length,
    },
    quiz.questions.map(({ id, points, correctOptionOrders, options }) => ({
      id,
      points,
      correctOptionOrders,
      options: options.map(({ id: optionId, order }) => ({ id: optionId, order })),
    })),
    ttlSeconds,
  );

  const { questions, ...quizDetails } = quiz;
  res.status(201).json({
    attemptId,
    startedAt,
    expiresAt,
    quiz: {
      ...quizDetails,
      questions: questions.map(({ correctOptionOrders: _answer, ...question }) => question),
    },
  });
};

export const submitQuizAnswer: RequestHandler = async (req, res) => {
  const attemptId = getParam(req.params.attemptId);
  const data: SubmitQuizAnswerInput = req.body;
  const session = await getAttemptSession(attemptId);

  if (!session || session.clerkUserId !== req.userId) {
    throw new AppError("Quiz attempt not found", 404);
  }
  if (session.status === "COMPLETED") {
    throw new AppError("Quiz attempt is already completed", 409);
  }
  if (session.status === "FINISHING") {
    throw new AppError("Quiz attempt is being finalized", 409);
  }
  if (session.status === "EXPIRED" || isAttemptExpired(session.expiresAt)) {
    await markAttemptExpired(attemptId);
    throw new AppError("Quiz attempt has expired", 410);
  }

  const question = await getAttemptQuestion(attemptId, data.questionId);
  if (!question) {
    throw new AppError("Question does not belong to this quiz attempt", 400);
  }

  const selectedOptionOrders: number[] = [];
  for (const optionId of data.selectedOptionIds) {
    const option = question.options.find(({ id }) => id === optionId);
    if (!option) {
      throw new AppError("One or more selected options do not belong to this question", 400);
    }
    selectedOptionOrders.push(option.order);
  }

  const isCorrect = optionOrdersMatch(selectedOptionOrders, question.correctOptionOrders);
  const answer = {
    questionId: question.id,
    selectedOptionIds: data.selectedOptionIds,
    isCorrect,
    pointsAwarded: isCorrect ? question.points : 0,
  };
  const ttlSeconds = Math.max(
    1,
    Math.ceil((new Date(session.expiresAt).getTime() - Date.now()) / 1000)
    + redisConfig.QUIZ_EXTRA_TTL_SECONDS,
  );
  const recordResult = await recordAttemptAnswer(
    attemptId,
    answer,
    ttlSeconds,
    redisConfig.QUIZ_EXPIRATION_GRACE_SECONDS * 1000,
  );
  if (recordResult === "duplicate") {
    throw new AppError("Question has already been answered", 409);
  }
  if (recordResult === "inactive") {
    throw new AppError("Quiz attempt is no longer active", 409);
  }
  if (recordResult === "expired") {
    throw new AppError("Quiz attempt has expired", 410);
  }

  res.status(201).json({
    questionId: question.id,
    ...(session.showCorrectAnswers
      ? { isCorrect, pointsAwarded: answer.pointsAwarded }
      : {}),
    answered: await countAttemptAnswers(attemptId),
    totalQuestions: session.totalQuestions,
    completed: false,
  });
};

export const finishQuizAttempt: RequestHandler = async (req, res) => {
  const attemptId = getParam(req.params.attemptId);
  const session = await getAttemptSession(attemptId);

  if (!session || session.clerkUserId !== req.userId) {
    throw new AppError("Quiz attempt not found", 404);
  }
  if (session.status === "COMPLETED") {
    if (session.result) {
      res.json({ attemptId, status: "COMPLETED", ...session.result });
      return;
    }
    throw new AppError("Quiz attempt has already been finalized", 409);
  }

  if (session.status === "FINISHING") {
    throw new AppError("Quiz attempt is already being finalized", 409);
  }

  const originalStatus = session.status;
  const finishState = await beginAttemptFinish(attemptId);
  if (finishState === "busy") {
    throw new AppError("Quiz attempt is already being finalized", 409);
  }
  if (finishState === "inactive") {
    throw new AppError("Quiz attempt is no longer available", 409);
  }
  if (finishState === "completed") {
    const finishedSession = await getAttemptSession(attemptId);
    if (finishedSession?.result) {
      res.json({ attemptId, status: "COMPLETED", ...finishedSession.result });
      return;
    }
    throw new AppError("Quiz attempt has already been finalized", 409);
  }

  try {
    const answers = await getAttemptAnswers(attemptId);
    const isExpired = session.status === "EXPIRED"
      || isAttemptExpired(session.expiresAt);
    const result = summarizeAttemptAnswers(
      answers,
      isExpired ? session.totalQuestions : undefined,
    );
    const createAttemptData = {
      id: attemptId,
      quiz_id: session.quizId,
      user_id: session.internalUserId,
      status: "COMPLETED" as const,
      score: result.score,
      correct: result.correct,
      incorrect: result.incorrect,
      accuracy: result.accuracy,
      startedAt: new Date(session.startedAt),
      completedAt: new Date(),
      ...(answers.length > 0
        ? {
          answers: {
            create: answers.map((answer) => ({
              question_id: answer.questionId,
              is_correct: answer.isCorrect,
              points_awarded: answer.pointsAwarded,
              selected_options: {
                create: answer.selectedOptionIds.map((optionId) => ({ option_id: optionId })),
              },
            })),
          },
        }
        : {}),
    };

    let persistedAttempt;
    for (let retry = 0; ; retry += 1) {
      try {
        persistedAttempt = await prisma.$transaction(async (tx) => {
          const existingAttempt = await tx.quizAttempt.findUnique({
            where: { id: attemptId },
            select: {
              status: true,
              score: true,
              correct: true,
              incorrect: true,
              accuracy: true,
            },
          });

          if (existingAttempt) {
            return {
              attempt: existingAttempt,
              answered: await tx.quizAnswer.count({ where: { attempt_id: attemptId } }),
            };
          }

          const attempt = await tx.quizAttempt.create({
            data: createAttemptData,
            select: {
              status: true,
              score: true,
              correct: true,
              incorrect: true,
              accuracy: true,
            },
          });

          const explorer = await tx.quizExplorer.upsert({
            where: { user_id: session.internalUserId },
            create: { user_id: session.internalUserId },
            update: {},
            select: {
              level: true,
              solved: true,
              accuracy: true,
              currentXP: true,
              nextLevelXP: true,
            },
          });
          const totalAnsweredQuestions = await tx.quizAnswer.count({
            where: { attempt: { user_id: session.internalUserId } },
          });
          const totalCorrectAnswers = await tx.quizAnswer.count({
            where: {
              attempt: { user_id: session.internalUserId },
              is_correct: true,
            },
          });

          const xpAwarded = calculateQuizXP(
            result.score,
            result.correct,
            session.totalQuestions,
          );
          const progress = calculateQuizExplorerProgress(
            explorer,
            {
              correctAnswersThisAttempt: result.correct,
              totalCorrectAnswers,
              totalAnsweredQuestions,
              xpAwarded,
            },
          );

          await tx.quizExplorer.update({
            where: { user_id: session.internalUserId },
            data: progress,
          });

          return { attempt, answered: result.answered };
        }, { isolationLevel: "Serializable" });
        break;
      } catch (error) {
        if (!isSerializationConflict(error) || retry >= 2) {
          throw error;
        }
      }
    }

    const finalResult = {
      score: persistedAttempt.attempt.score,
      correct: persistedAttempt.attempt.correct,
      incorrect: persistedAttempt.attempt.incorrect,
      accuracy: persistedAttempt.attempt.accuracy,
      answered: persistedAttempt.answered,
    };
    await invalidateUserCache(req.userId);
    await invalidateWeeklyActivityCache(session.internalUserId);
    await markAttemptCompleted(attemptId, finalResult);
    res.json({ attemptId, status: persistedAttempt.attempt.status, ...finalResult });
  } catch (error) {
    try {
      await restoreAttemptFinish(attemptId, originalStatus);
    } catch (restoreError) {
      console.error("Failed to restore quiz attempt after finalization error:", restoreError);
    }
    throw error;
  }
};
