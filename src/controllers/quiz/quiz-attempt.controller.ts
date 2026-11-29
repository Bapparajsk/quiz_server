import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";
import { AppError } from "@/utils/appError";
import type { SubmitQuizAnswerInput } from "@/zod/quiz";
import {
  getAttemptCorrectOptionOrders,
  optionOrdersMatch,
  storeAttemptAnswerKey,
} from "@/services/quiz/quiz-attempt.service";
import { getInternalUserId, getParam } from "@/controllers/quiz/quiz-controller.utils";

export const startQuizAttempt: RequestHandler = async (req, res) => {
  const quizId = getParam(req.params.id);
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

  if (!redis.isReady) {
    throw new AppError("Quiz attempt storage is unavailable", 503);
  }

  const attempt = await prisma.quizAttempt.create({
    data: {
      quiz_id: quiz.id,
      user_id: internalUserId,
    },
    select: { id: true, startedAt: true },
  });
  const ttlSeconds = (quiz.duration * 60) + redisConfig.QUIZ_EXTRA_TTL_SECONDS;

  try {
    await storeAttemptAnswerKey(
      attempt.id,
      quiz.questions.map(({ id, correctOptionOrders }) => ({ id, correctOptionOrders })),
      ttlSeconds,
    );
  } catch (error) {
    try {
      await prisma.quizAttempt.updateMany({
        where: { id: attempt.id, status: "IN_PROGRESS" },
        data: { status: "ABANDONED" },
      });
    } catch (cleanupError) {
      console.error("Failed to abandon attempt after answer-key storage failure:", cleanupError);
    }
    throw error;
  }

  const { questions, ...quizDetails } = quiz;
  res.status(201).json({
    attemptId: attempt.id,
    startedAt: attempt.startedAt,
    expiresAt: new Date(attempt.startedAt.getTime() + quiz.duration * 60 * 1000),
    quiz: {
      ...quizDetails,
      questions: questions.map(({ correctOptionOrders: _answer, ...question }) => question),
    },
  });
};

export const submitQuizAnswer: RequestHandler = async (req, res) => {
  const attemptId = getParam(req.params.attemptId);
  const data: SubmitQuizAnswerInput = req.body;
  const internalUserId = await getInternalUserId(req.userId);
  const attempt = await prisma.quizAttempt.findFirst({
    where: { id: attemptId, user_id: internalUserId },
    select: {
      id: true,
      startedAt: true,
      status: true,
      quiz: {
        select: {
          duration: true,
          show_correct_answers: true,
          questions: {
            select: {
              id: true,
              points: true,
              options: { select: { id: true, order: true } },
            },
          },
        },
      },
    },
  });

  if (!attempt) {
    throw new AppError("Quiz attempt not found", 404);
  }
  if (attempt.status !== "IN_PROGRESS") {
    throw new AppError("Quiz attempt is no longer active", 409);
  }
  const expiresAt = attempt.startedAt.getTime() + attempt.quiz.duration * 60 * 1000;
  if (Date.now() >= expiresAt) {
    await prisma.quizAttempt.updateMany({
      where: { id: attempt.id, status: "IN_PROGRESS" },
      data: { status: "ABANDONED" },
    });
    throw new AppError("Quiz attempt has expired", 410);
  }

  const question = attempt.quiz.questions.find(({ id }) => id === data.questionId);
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

  const correctOptionOrders = await getAttemptCorrectOptionOrders(attempt.id, question.id);
  if (correctOptionOrders === null) {
    await prisma.quizAttempt.updateMany({
      where: { id: attempt.id, status: "IN_PROGRESS" },
      data: { status: "ABANDONED" },
    });
    throw new AppError("Quiz attempt answer key has expired", 410);
  }

  const isCorrect = optionOrdersMatch(selectedOptionOrders, correctOptionOrders);
  const answer = await prisma.$transaction(async (tx) => {
    const existingAnswer = await tx.quizAnswer.findUnique({
      where: {
        attempt_id_question_id: {
          attempt_id: attempt.id,
          question_id: question.id,
        },
      },
      select: { id: true },
    });
    if (existingAnswer) {
      throw new AppError("Question has already been answered", 409);
    }

    const createdAnswer = await tx.quizAnswer.create({
      data: {
        attempt_id: attempt.id,
        question_id: question.id,
        is_correct: isCorrect,
        points_awarded: isCorrect ? question.points : 0,
        selected_options: {
          create: data.selectedOptionIds.map((optionId) => ({ option_id: optionId })),
        },
      },
      select: { id: true },
    });
    const answeredCount = await tx.quizAnswer.count({
      where: { attempt_id: attempt.id },
    });
    const previousCounts = await tx.quizAttempt.findUniqueOrThrow({
      where: { id: attempt.id },
      select: { correct: true, incorrect: true, score: true },
    });
    const correct = previousCounts.correct + Number(isCorrect);
    const incorrect = previousCounts.incorrect + Number(!isCorrect);
    const completed = answeredCount === attempt.quiz.questions.length;

    await tx.quizAttempt.update({
      where: { id: attempt.id },
      data: {
        correct,
        incorrect,
        score: previousCounts.score + (isCorrect ? question.points : 0),
        accuracy: (correct / answeredCount) * 100,
        ...(completed ? { status: "COMPLETED", completedAt: new Date() } : {}),
      },
    });

    return { id: createdAnswer.id, completed, correct, incorrect };
  }, { isolationLevel: "Serializable" });

  res.status(201).json({
    answerId: answer.id,
    questionId: question.id,
    ...(attempt.quiz.show_correct_answers
      ? {
          isCorrect,
          pointsAwarded: isCorrect ? question.points : 0,
          correctOptionOrders,
        }
      : {}),
    completed: answer.completed,
    ...(answer.completed
      ? { correct: answer.correct, incorrect: answer.incorrect }
      : {}),
  });
};
