import { prisma } from "@/lib/prisma";
import { AppError } from "@/utils/appError";

type QuizWithContent = {
  id: string;
  created_by: string;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  questions: Array<{
    question: string;
    type: "SINGLE_CHOICE" | "MULTIPLE_CHOICE" | "TRUE_FALSE";
    points: number;
    order: number;
    correctOptionOrders: number[];
    options: Array<{
      text: string;
      order: number;
    }>;
  }>;
};

export function validateQuizForPublishing(quiz: QuizWithContent): void {
  if (quiz.questions.length === 0) {
    throw new AppError("Quiz must contain at least one question", 400);
  }

  const orders = new Set<number>();

  for (const question of quiz.questions) {
    if (!question.question.trim()) {
      throw new AppError("Question text cannot be empty", 400);
    }
    if (!Number.isInteger(question.points) || question.points <= 0) {
      throw new AppError("Question points must be a positive integer", 400);
    }
    if (!Number.isInteger(question.order) || question.order <= 0) {
      throw new AppError("Question ordering must contain positive integers", 400);
    }
    if (orders.has(question.order)) {
      throw new AppError("Question ordering must be unique", 400);
    }
    orders.add(question.order);

    if (question.options.length < 2) {
      throw new AppError("Every question must have at least two options", 400);
    }

    for (const option of question.options) {
      if (!option.text.trim()) {
        throw new AppError("Option text cannot be empty", 400);
      }
      if (!Number.isInteger(option.order) || option.order <= 0) {
        throw new AppError("Option ordering must contain positive integers", 400);
      }
    }

    const optionOrders = new Set(question.options.map((option) => option.order));
    if (
      question.correctOptionOrders.length === 0
      || new Set(question.correctOptionOrders).size !== question.correctOptionOrders.length
      || question.correctOptionOrders.some((order) => !optionOrders.has(order))
    ) {
      throw new AppError("Correct option orders must match unique question options", 400);
    }

    if (question.type === "SINGLE_CHOICE" && question.correctOptionOrders.length !== 1) {
      throw new AppError("SINGLE_CHOICE questions must have exactly one correct option", 400);
    }
    if (question.type === "MULTIPLE_CHOICE" && question.correctOptionOrders.length < 1) {
      throw new AppError("MULTIPLE_CHOICE questions must have at least one correct option", 400);
    }
    if (question.type === "TRUE_FALSE") {
      if (question.options.length !== 2 || question.correctOptionOrders.length !== 1) {
        throw new AppError("TRUE_FALSE questions require two options and exactly one correct option", 400);
      }
    }
  }
}

export function decodeCursor(cursor?: string): { createdAt: Date; id: string } | undefined {
  if (!cursor) {
    return undefined;
  }

  try {
    const decoded = JSON.parse(
      Buffer.from(cursor, "base64url").toString("utf8"),
    ) as { createdAt?: unknown; id?: unknown };

    if (
      typeof decoded.createdAt !== "string"
      || typeof decoded.id !== "string"
      || decoded.id.length === 0
      || Number.isNaN(new Date(decoded.createdAt).getTime())
    ) {
      throw new Error("Invalid cursor");
    }

    return { createdAt: new Date(decoded.createdAt), id: decoded.id };
  } catch {
    throw new AppError("Invalid cursor", 400);
  }
}

export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify({
    createdAt: createdAt.toISOString(),
    id,
  })).toString("base64url");
}

export async function publishQuizForOwner(id: string, ownerId: string) {
  return prisma.$transaction(async (tx) => {
    const quiz = await tx.quiz.findFirst({
      where: { id, created_by: ownerId },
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
    if (quiz.status !== "DRAFT") {
      throw new AppError("Only draft quizzes can be published", 409);
    }

    validateQuizForPublishing(quiz);

    const result = await tx.quiz.updateMany({
      where: { id, created_by: ownerId, status: "DRAFT" },
      data: { status: "PUBLISHED" },
    });

    if (result.count !== 1) {
      throw new AppError("Quiz state changed during publication", 409);
    }

    return tx.quiz.findUniqueOrThrow({
      where: { id },
      include: {
        questions: { include: { options: true }, orderBy: { order: "asc" } },
      },
    });
  }, { isolationLevel: "Serializable" });
}

export async function archiveQuizForOwner(id: string, ownerId: string) {
  const result = await prisma.quiz.updateMany({
    where: { id, created_by: ownerId, status: "PUBLISHED" },
    data: { status: "ARCHIVED" },
  });

  if (result.count !== 1) {
    const quiz = await prisma.quiz.findFirst({
      where: { id, created_by: ownerId },
      select: { id: true },
    });
    if (!quiz) {
      throw new AppError("Quiz not found", 404);
    }
    throw new AppError("Only published quizzes can be archived", 409);
  }

  return prisma.quiz.findUniqueOrThrow({ where: { id } });
}

export async function deleteDraftQuizForOwner(id: string, ownerId: string) {
  const result = await prisma.quiz.deleteMany({
    where: { id, created_by: ownerId, status: "DRAFT" },
  });

  if (result.count !== 1) {
    const quiz = await prisma.quiz.findFirst({
      where: { id, created_by: ownerId },
      select: { id: true },
    });
    if (!quiz) {
      throw new AppError("Quiz not found", 404);
    }
    throw new AppError("Only draft quizzes can be deleted", 409);
  }
}
