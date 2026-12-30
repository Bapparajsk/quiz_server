import { randomUUID } from "node:crypto";
import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";
import { AppError } from "@/utils/appError";
import type { SubmitQuizAnswerInput } from "@/zod/quiz";
import { getParam } from "@/controllers/quiz/quiz-controller.utils";
import { getUserIdentityByClerkId } from "@/services/user";
import {
  countAttemptAnswers,
  getAttemptQuestion,
  getAttemptSession,
  isQuizAttemptExpired,
  markAttemptExpired,
  optionOrdersMatch,
  recordAttemptAnswer,
  storeAttemptSession,
  type AttemptResult,
} from "@/services/quiz/quiz-attempt.service";
import {
  finalizeQuizAttempt,
} from "@/services/quiz/quiz-attempt-finalizer.service";

function isAttemptExpired(expiresAt: string): boolean {
  return isQuizAttemptExpired(
    expiresAt,
    redisConfig.QUIZ_EXPIRATION_GRACE_SECONDS * 1000,
  );
}

function buildFinishQuizResponse(
  attemptId: string,
  result: AttemptResult,
) {
  return {
    attemptId,
    status: "COMPLETED",
    ...result
  };
}

export const startQuizAttempt: RequestHandler = async (req, res) => {
  const quizId = getParam(req.params.id);
  if (redis.status !== "ready") {
    throw new AppError("Quiz attempt storage is unavailable", 503);
  }

  const identity = await getUserIdentityByClerkId(req.userId);
  if (!identity) {
    throw new AppError("User profile not found", 404);
  }
  const internalUserId = identity.id;
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, status: "PUBLISHED" },
    select: {
      id: true,
      title: true,
      chapter: true,
      description: true,
      difficulty: true,
      subject: {
        omit: {
          createdAt: true,
          updatedAt: true,
        },
      },
      icon: true,
      duration: true,
      point: true,
      show_correct_answers: true,
      randomize_quiz: true,
      randomize_quiz_question: true,
      questions: {
        select: {
          id: true,
          question: true,
          type: true,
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
      timezone: identity.timezone,
      startedAt: startedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      showCorrectAnswers: quiz.show_correct_answers,
      quizPoint: quiz.point,
      totalQuestions: quiz.questions.length,
    },
    quiz.questions.map(({ id, correctOptionOrders, options }) => ({
      id,
      correctOptionOrders,
      options: options.map(({ id: optionId, order }) => ({ id: optionId, order })),
    })),
    ttlSeconds,
  );
  const { enqueueAutoFinishQuizAttempt } = await import(
    "@/services/quiz/quiz-attempt-job.service"
  );
  await enqueueAutoFinishQuizAttempt(attemptId, expiresAt);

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
    pointsAwarded: isCorrect ? 1 : 0,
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
      const { cancelAutoFinishQuizAttempt } = await import(
        "@/services/quiz/quiz-attempt-job.service"
      );
      await cancelAutoFinishQuizAttempt(attemptId);
      res.json(buildFinishQuizResponse(attemptId, session.result));
      return;
    }
    throw new AppError("Quiz attempt has already been finalized", 409);
  }

  if (session.status === "FINISHING") {
    throw new AppError("Quiz attempt is already being finalized", 409);
  }

  const finalized = await finalizeQuizAttempt(attemptId, { updateStreak: true });
  if (finalized.status === "BUSY") {
    throw new AppError("Quiz attempt is already being finalized", 409);
  }
  if (finalized.status === "INACTIVE") {
    throw new AppError("Quiz attempt is no longer available", 409);
  }
  if (finalized.status === "EXPIRED") {
    throw new AppError("Quiz attempt has expired", 410);
  }
  if (finalized.status === "NOT_FOUND") {
    throw new AppError("Quiz attempt not found", 404);
  }
  const { cancelAutoFinishQuizAttempt } = await import(
    "@/services/quiz/quiz-attempt-job.service"
  );
  await cancelAutoFinishQuizAttempt(attemptId);
  res.json(buildFinishQuizResponse(attemptId, finalized.result));
};
