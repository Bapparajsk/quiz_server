import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { decodeCursor, encodeCursor } from "@/services/quiz/quiz.service";
import {
  getPublicQuizList,
  setPublicQuizList,
} from "@/services/quiz/quiz-cache.service";
import { getInternalUserId } from "@/controllers/quiz/quiz-controller.utils";
import type { PublicQuizListQuery } from "@/zod/quiz";

export const getQuizzes: RequestHandler = async (req, res) => {
  const query = res.locals.validatedQuery as PublicQuizListQuery;
  const limitValue = query.limit;
  const cursor = decodeCursor(query.cursor);
  const internalUserId = await getInternalUserId(req.userId);
  const completionStatus = query.completion_status
    ?? (query.completed === true
      ? "COMPLETED"
      : query.completed === false
        ? "UNCOMPLETED"
        : undefined);
  const completion = (completionStatus === "COMPLETED"
      ? true
      : completionStatus === "UNCOMPLETED"
        ? false
        : undefined);

  const cached = await getPublicQuizList(
    internalUserId,
    limitValue,
    query.cursor,
    query.subject_id,
    query.difficulty,
    completion,
  );
  if (cached !== null) {
    res.json(cached);
    return;
  }

  const quizzes = await prisma.quiz.findMany({
    where: {
      status: "PUBLISHED",
      ...(query.subject_id ? { subject_id: query.subject_id } : {}),
      ...(query.difficulty ? { difficulty: query.difficulty } : {}),
      ...(completion === true ? {
        attempts: {
          some: {
            user_id: internalUserId,
            status: "COMPLETED",
          },
        },
      } : {}),
      ...(completion === false ? {
        attempts: {
          none: {
            user_id: internalUserId,
            status: "COMPLETED",
          },
        },
      } : {}),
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
      randomize_quiz: true,
      randomize_quiz_question: true,
      point: true,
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
      attempts: {
        where: {
          user_id: internalUserId,
          status: "COMPLETED",
        },
        select: { id: true },
        take: 1,
      },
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
    data: page.map(({ attempts, ...quiz }) => ({
      ...quiz,
      isCompleted: attempts.length > 0,
    })),
    pagination: {
      limit: limitValue,
      hasNext,
      nextCursor: hasNext && lastQuiz
        ? encodeCursor(lastQuiz.createdAt, lastQuiz.id)
        : null,
    },
  };

  await setPublicQuizList(
    internalUserId,
    limitValue,
    query.cursor,
    response,
    query.subject_id,
    query.difficulty,
    completion,
  );
  res.json(response);
};
