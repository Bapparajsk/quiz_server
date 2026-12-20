import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { decodeCursor, encodeCursor } from "@/services/quiz/quiz.service";
import {
  getPublicQuizList,
  setPublicQuizList,
} from "@/services/quiz/quiz-cache.service";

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
      subject: {
        omit: {
          createdAt: true,
          updatedAt: true,
        }
      },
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
