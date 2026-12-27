import type { RequestHandler } from "express";
import { Prisma } from "../../../prisma/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { CreateSubjectInput } from "@/zod/subject";
import { AppError } from "@/utils/appError";
import { getParam } from "@/controllers/quiz/quiz-controller.utils";
import { invalidateSubjectsCache } from "@/services/subject";

export const createSubject: RequestHandler = async (req, res) => {
  const data: CreateSubjectInput = req.body;

  try {
    const subject = await prisma.subject.create({ data });
    await invalidateSubjectsCache();
    res.status(201).json(subject);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError
      && error.code === "P2002"
    ) {
      throw new AppError("Subject name or slug already exists", 409);
    }
    throw error;
  }
};

export const deleteSubject: RequestHandler = async (req, res) => {
  const id = getParam(req.params.id);

  try {
    await prisma.subject.delete({ where: { id } });
    await invalidateSubjectsCache();
    res.status(204).send();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2025") {
        throw new AppError("Subject not found", 404);
      }
      if (error.code === "P2003") {
        throw new AppError("Subject has associated quizzes and cannot be deleted", 409);
      }
    }
    throw error;
  }
};
