import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { getInternalUserId } from "@/controllers/quiz/quiz-controller.utils";
import {
  decodeCursor,
  encodeCursor,
} from "@/services/quiz/quiz.service";
import type { QuizHistoryQuery } from "@/zod/quiz";

export const getQuizHistory: RequestHandler = async (req, res) => {
  const query = res.locals.validatedQuery as QuizHistoryQuery;
  const cursor = decodeCursor(query.cursor);
  const internalUserId = await getInternalUserId(req.userId);

  const attempts = await prisma.quizAttempt.findMany({
    where: {
      user_id: internalUserId,
      status: "COMPLETED",
      completedAt: { not: null },
      ...(cursor ? {
        OR: [
          { completedAt: { lt: cursor.createdAt } },
          {
            completedAt: { equals: cursor.createdAt },
            id: { lt: cursor.id },
          },
        ],
      } : {}),
    },
    select: {
      id: true,
      status: true,
      isFirstAttempt: true,
      score: true,
      accuracy: true,
      correct: true,
      incorrect: true,
      startedAt: true,
      completedAt: true,
      quiz: {
        select: {
          id: true,
          title: true,
          chapter: true,
          description: true,
          difficulty: true,
          icon: true,
          duration: true,
          subject: {
            omit: {
              createdAt: true,
              updatedAt: true,
            },
          },
          _count: { select: { questions: true } },
        },
      },
    },
    orderBy: [
      { completedAt: "desc" },
      { id: "desc" },
    ],
    take: query.limit + 1,
  });

  const hasNext = attempts.length > query.limit;
  const page = hasNext ? attempts.slice(0, query.limit) : attempts;
  const lastAttempt = page.at(-1);
  const response = {
    data: page,
    pagination: {
      limit: query.limit,
      hasNext,
      nextCursor: hasNext && lastAttempt?.completedAt
        ? encodeCursor(lastAttempt.completedAt, lastAttempt.id)
        : null,
    },
  };

  res.json(response);
};
