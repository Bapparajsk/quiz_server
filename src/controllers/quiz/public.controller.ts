import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/utils/appError";
import { getParam } from "@/controllers/quiz/quiz-controller.utils";
import { decodeCursor, encodeCursor } from "@/services/quiz/quiz.service";
import {
  getPublicQuizDetail,
  getPublicQuizList,
  setPublicQuizDetail,
  setPublicQuizList,
} from "@/services/quiz/quiz-cache.service";
import { redisConfig } from "@/config/redis";

export const getQuizzes: RequestHandler = async (req, res) => {
  const query = res.locals.validatedQuery as { limit: number; cursor?: string };
  const limitValue = query.limit;
  const cursor = decodeCursor(query.cursor);

  const cached = await getPublicQuizList(limitValue, query.cursor);
  if (cached !== null) {
    res.json(cached);
    return;
  }

  const quizzes = await prisma.quiz.findMany({
    where: {
      status: "PUBLISHED",
      ...(cursor ? {
        OR: [
          { createdAt: { lt: cursor.createdAt } },
          {
            createdAt: { equals: cursor.createdAt },
            id: { lt: cursor.id },
          },
        ],
      } : {}),
    },
    select: {
      id: true,
      title: true,
      chapter: true,
      description: true,
      difficulty: true,
      icon: true,
      duration: true,
      status: true,
      randomize: true,
      show_correct_answers: true,
      createdAt: true,
      updatedAt: true,
      _count: { select: { questions: true } },
    },
    orderBy: [
      { createdAt: "desc" },
      { id: "desc" },
    ],
    take: limitValue + 1,
  });

  const hasNext = quizzes.length > limitValue;
  const page = hasNext ? quizzes.slice(0, limitValue) : quizzes;
  const lastQuiz = page.at(-1);
  const response = {
    data: page,
    pagination: {
      limit: limitValue,
      hasNext,
      nextCursor: hasNext && lastQuiz
        ? encodeCursor(lastQuiz.createdAt, lastQuiz.id)
        : null,
    },
  };

  await setPublicQuizList(limitValue, query.cursor, response);
  res.json(response);
};

export const getQuizById: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const cached = await getPublicQuizDetail(id);
  if (cached !== null) {
    res.json(cached);
    return;
  }

  const quiz = await prisma.quiz.findFirst({
    where: { id, status: "PUBLISHED" },
    select: {
      id: true,
      title: true,
      chapter: true,
      description: true,
      difficulty: true,
      icon: true,
      duration: true,
      status: true,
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

  await setPublicQuizDetail(id, quiz, (quiz.duration * 60) + redisConfig.QUIZ_EXTRA_TTL_SECONDS);
  res.json(quiz);
};
