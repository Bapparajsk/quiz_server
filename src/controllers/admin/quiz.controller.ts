import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/utils/appError";
import type { CreateQuizInput, QuizListQuery, UpdateQuizInput } from "@/zod/quiz";
import { getInternalUserId, getParam } from "@/controllers/quiz/quiz-controller.utils";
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
  invalidateQuizCache,
  setMineQuizDetail,
  setMineQuizList,
} from "@/services/quiz/quiz-cache.service";
import { invalidateAllSubjectProgressCaches } from "@/services/user";

export const createQuiz: RequestHandler = async (req, res) => {
  const data: CreateQuizInput = req.body;
  const internalUserId = await getInternalUserId(req.userId);
  const { questions, ...quizData } = data;
  const subject = await prisma.subject.findUnique({
    where: { id: quizData.subject_id },
    select: { id: true },
  });
  if (!subject) {
    throw new AppError("Subject not found", 404);
  }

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
          correctOptionOrders: question.correctOptionOrders,
          order: question.order ?? index + 1,
          options: {
            create: question.options.map((option) => ({
              text: option.text,
              order: option.order,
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
      randomize_quiz: true,
      randomize_quiz_question: true,
      show_correct_answers: true,
      createdAt: true,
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
  if (data.subject_id !== undefined) {
    const subject = await prisma.subject.findUnique({
      where: { id: data.subject_id },
      select: { id: true },
    });
    if (!subject) {
      throw new AppError("Subject not found", 404);
    }
  }
  const result = await prisma.quiz.updateMany({
    where: { id, created_by: internalUserId, status: "DRAFT" },
    data: {
      ...(data.title !== undefined ? { title: data.title } : {}),
      ...(data.chapter !== undefined ? { chapter: data.chapter } : {}),
      ...(data.description !== undefined ? { description: data.description } : {}),
      ...(data.difficulty !== undefined ? { difficulty: data.difficulty } : {}),
      ...(data.icon !== undefined ? { icon: data.icon } : {}),
      ...(data.duration !== undefined ? { duration: data.duration } : {}),
      ...(data.point !== undefined ? { point: data.point } : {}),
      ...(data.show_correct_answers !== undefined ? { show_correct_answers: data.show_correct_answers } : {}),
      ...(data.randomize_quiz !== undefined ? { randomize_quiz: data.randomize_quiz } : {}),
      ...(data.randomize_quiz_question !== undefined ? { randomize_quiz_question: data.randomize_quiz_question } : {}),
      ...(data.subject_id !== undefined ? { subject_id: data.subject_id } : {}),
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
  await invalidateAllSubjectProgressCaches();
  res.json(await prisma.quiz.findUniqueOrThrow({ where: { id } }));
};

export const deleteDraftQuiz: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  await deleteDraftQuizForOwner(id, internalUserId);
  await invalidateQuizCache(id, internalUserId);
  await invalidateAllSubjectProgressCaches();
  res.status(204).send();
};

export const publishQuiz: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  const quiz = await publishQuizForOwner(id, internalUserId);
  await invalidateQuizCache(id, internalUserId);
  await invalidateAllSubjectProgressCaches();
  res.json(quiz);
};

export const archiveQuiz: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  const quiz = await archiveQuizForOwner(id, internalUserId);
  await invalidateQuizCache(id, internalUserId);
  await invalidateAllSubjectProgressCaches();
  res.json(quiz);
};
