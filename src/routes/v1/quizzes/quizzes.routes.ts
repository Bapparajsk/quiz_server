import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { validateBody } from "@/middleware";
import { createQuizSchema, updateQuizSchema } from "@/zod/quiz";
import {
  archiveQuiz,
  createQuiz,
  deleteDraftQuiz,
  getQuizById,
  getQuizzes,
  publishQuiz,
  updateQuiz,
} from "@/controllers/quiz";

export const quizzesRouter = Router();

quizzesRouter.post("/", validateBody(createQuizSchema), asyncHandler(createQuiz));
quizzesRouter.get("/", asyncHandler(getQuizzes));
quizzesRouter.get("/:id", asyncHandler(getQuizById));
quizzesRouter.patch("/:id", validateBody(updateQuizSchema), asyncHandler(updateQuiz));
quizzesRouter.delete("/:id", asyncHandler(deleteDraftQuiz));
quizzesRouter.post("/:id/publish", asyncHandler(publishQuiz));
quizzesRouter.post("/:id/archive", asyncHandler(archiveQuiz));
