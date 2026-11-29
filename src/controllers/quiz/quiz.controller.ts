import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/utils/appError";
import type { CreateQuizInput, UpdateQuizInput } from "@/zod/quiz";
import type { QuizListQuery } from "@/zod/quiz";
import { getUserByClerkId } from "@/services/user/user-cache.service";
import {
  archiveQuizForOwner,
  deleteDraftQuizForOwner,
  decodeCursor,
  encodeCursor,
  publishQuizForOwner,
} from "@/services/quiz/quiz.service";
import {
  getMineQuizDetail,
  getMineQuizList,
  getPublicQuizDetail,
  getPublicQuizList,
  invalidateQuizCache,
  setMineQuizDetail,
  setMineQuizList,
  setPublicQuizDetail,
  setPublicQuizList,
} from "@/services/quiz/quiz-cache.service";
import { redisConfig } from "@/config/redis";

async function getInternalUserId(clerkUserId: string) {
  const user = await getUserByClerkId(clerkUserId);

  if (!user) {
    throw new AppError("User profile not found", 404);
  }

  return user.id;
}

function getParam(value: string | string[] | undefined): string {
  if (typeof value !== "string" || !value) {
    throw new AppError("Invalid resource ID", 400);
  }
  return value;
}

export const createQuiz: RequestHandler = async (req, res) => {
  const data: CreateQuizInput = req.body;
  const internalUserId = await getInternalUserId(req.userId);
  const { questions, ...quizData } = data;

  const questionOrders = questions.map((question, index) => question.order ?? index + 1);
  if (new Set(questionOrders).size !== questionOrders.length) {
    throw new AppError("Question order values must be unique", 400);
  }

  const quiz = await prisma.quiz.create({
    data: {
      ...quizData,
      status: "DRAFT",
      created_by: internalUserId,
      questions: {
        create: questions.map((question, index) => ({
          question: question.question,
          type: question.type,
          explanation: question.explanation,
          points: question.points,
          correctOptionOrders: question.correctOptionOrders,
          order: question.order ?? index + 1,
          options: {
            create: question.options.map((option, optionIndex) => ({
              text: option.text,
              order: optionIndex + 1,
            })),
          },
        })),
      },
    },
    include: {
      questions: {
        include: { options: true },
        orderBy: { order: "asc" },
      },
    },
  });

  await invalidateQuizCache(quiz.id, internalUserId);

  res.status(201).json(quiz);
};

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
  const nextCursor = hasNext && lastQuiz
    ? encodeCursor(lastQuiz.createdAt, lastQuiz.id)
    : null;

  const response = {
    data: page,
    pagination: {
      limit: limitValue,
      hasNext,
      nextCursor,
    },
  };

  await setPublicQuizList(limitValue, query.cursor, response);
  res.json(response);
};

export const getMineQuizzes: RequestHandler = async (req, res) => {
  const query = res.locals.validatedQuery as QuizListQuery;
  const limitValue = query.limit;
  const cursor = decodeCursor(query.cursor);
  const status = query.status;
  const internalUserId = await getInternalUserId(req.userId);

  const cached = await getMineQuizList(internalUserId, status, limitValue, query.cursor);
  if (cached !== null) {
    res.json(cached);
    return;
  }

  const quizzes = await prisma.quiz.findMany({
    where: {
      created_by: internalUserId,
      ...(status ? { status } : {}),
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
      _count: { select: { questions: true } },
      id: true,
      title: true,
      chapter: true,
      attempts: true,
      difficulty: true,
      status: true,
      randomize: true,
      show_correct_answers: true,
      createdAt: true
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

  await setMineQuizList(internalUserId, status, limitValue, query.cursor, response);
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

export const getMineQuizById: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  const cached = await getMineQuizDetail(internalUserId, id);
  if (cached !== null) {
    res.json(cached);
    return;
  }

  const quiz = await prisma.quiz.findFirst({
    where: { id, created_by: internalUserId },
    include: {
      questions: {
        include: { options: true },
        orderBy: { order: "asc" },
      },
    },
  });

  if (!quiz) {
    throw new AppError("Quiz not found", 404);
  }

  await setMineQuizDetail(internalUserId, id, quiz);
  res.json(quiz);
};

export const updateQuiz: RequestHandler = async (req, res) => {
  const data: UpdateQuizInput = req.body;
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  const result = await prisma.quiz.updateMany({
    where: { id, created_by: internalUserId, status: "DRAFT" },
    data: {
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.chapter !== undefined ? { chapter: data.chapter } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.difficulty !== undefined ? { difficulty: data.difficulty } : {}),
      ...(data.icon !== undefined ? { icon: data.icon } : {}),
      ...(data.duration !== undefined ? { duration: data.duration } : {}),
    },
  });

  if (result.count !== 1) {
    const quiz = await prisma.quiz.findFirst({
      where: { id, created_by: internalUserId },
      select: { id: true, status: true },
    });
    if (!quiz) {
      throw new AppError("Quiz not found", 404);
    }
    throw new AppError("Only draft quizzes can be edited", 409);
  }

  await invalidateQuizCache(id, internalUserId);
  res.json(await prisma.quiz.findUniqueOrThrow({ where: { id } }));
};

export const deleteDraftQuiz: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  await deleteDraftQuizForOwner(id, internalUserId);
  await invalidateQuizCache(id, internalUserId);
  res.status(204).send();
};

export const publishQuiz: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  const quiz = await publishQuizForOwner(id, internalUserId);
  await invalidateQuizCache(id, internalUserId);
  res.json(quiz);
};

export const archiveQuiz: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  const quiz = await archiveQuizForOwner(id, internalUserId);
  await invalidateQuizCache(id, internalUserId);
  res.json(quiz);
};
