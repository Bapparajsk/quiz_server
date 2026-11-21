import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/utils/appError";
import type { CreateQuizInput, UpdateQuizInput } from "@/zod/quiz";
import { getUserByClerkId } from "@/services/user/user-cache.service";

async function getInternalUserId(clerkUserId: string) {
  const user = await getUserByClerkId(clerkUserId);

  if (!user) {
    throw new AppError("User profile not found", 404);
  }

  return user.id;
}

async function findOwnedQuiz(id: string, internalUserId: string) {
  const quiz = await prisma.quiz.findFirst({
    where: { id, created_by: internalUserId },
  });

  if (!quiz) {
    throw new AppError("Quiz not found", 404);
  }

  return quiz;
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
          order: question.order ?? index + 1,
          options: {
            create: question.options.map((option, optionIndex) => ({
              text: option.text,
              is_correct: option.is_correct,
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

  res.status(201).json(quiz);
};

export const getQuizzes: RequestHandler = async (req, res) => {
  const status = typeof req.query.status === "string"
    ? req.query.status.toUpperCase()
    : undefined;

  if (status && !["DRAFT", "PUBLISHED", "ARCHIVED"].includes(status)) {
    throw new AppError("Invalid quiz status", 400);
  }

  const limitValue = typeof req.query.limit === "string"
    ? Number(req.query.limit)
    : 20;

  if (!Number.isInteger(limitValue) || limitValue < 1 || limitValue > 100) {
    throw new AppError("Limit must be an integer between 1 and 100", 400);
  }

  let cursor: { createdAt: Date; id: string } | undefined;
  if (typeof req.query.cursor === "string" && req.query.cursor) {
    try {
      const decoded = JSON.parse(
        Buffer.from(req.query.cursor, "base64url").toString("utf8"),
      ) as { createdAt?: unknown; id?: unknown };

      if (
        typeof decoded.createdAt !== "string"
        || typeof decoded.id !== "string"
        || Number.isNaN(new Date(decoded.createdAt).getTime())
      ) {
        throw new Error("Invalid cursor");
      }

      cursor = { createdAt: new Date(decoded.createdAt), id: decoded.id };
    } catch {
      throw new AppError("Invalid cursor", 400);
    }
  }

  const quizzes = await prisma.quiz.findMany({
    where: {
      ...(status ? { status: status as "DRAFT" | "PUBLISHED" | "ARCHIVED" } : {}),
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
    include: {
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
    ? Buffer.from(JSON.stringify({
        createdAt: lastQuiz.createdAt.toISOString(),
        id: lastQuiz.id,
      })).toString("base64url")
    : null;

  res.json({
    data: page,
    pagination: {
      limit: limitValue,
      hasNext,
      nextCursor,
    },
  });
};

export const getQuizById: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const quiz = await prisma.quiz.findUnique({
    where: { id },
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

  res.json(quiz);
};

export const updateQuiz: RequestHandler = async (req, res) => {
  const data: UpdateQuizInput = req.body;
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  await findOwnedQuiz(id, internalUserId);

  const quiz = await prisma.quiz.update({
    where: { id },
    data,
  });

  res.json(quiz);
};

export const deleteDraftQuiz: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  const quiz = await findOwnedQuiz(id, internalUserId);

  if (quiz.status !== "DRAFT") {
    throw new AppError("Only draft quizzes can be deleted", 409);
  }

  await prisma.quiz.delete({ where: { id: quiz.id } });
  res.status(204).send();
};

export const publishQuiz: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  const quiz = await findOwnedQuiz(id, internalUserId);

  if (quiz.status !== "DRAFT") {
    throw new AppError("Only draft quizzes can be published", 409);
  }

  const published = await prisma.quiz.update({
    where: { id: quiz.id },
    data: { status: "PUBLISHED" },
  });

  res.json(published);
};

export const archiveQuiz: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);
  const internalUserId = await getInternalUserId(req.userId);
  const quiz = await findOwnedQuiz(id, internalUserId);

  if (quiz.status === "ARCHIVED") {
    throw new AppError("Quiz is already archived", 409);
  }

  const archived = await prisma.quiz.update({
    where: { id: quiz.id },
    data: { status: "ARCHIVED" },
  });

  res.json(archived);
};
