import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { validateBody, validateQuery } from "@/middleware";
import {
  createQuizSchema,
  updateQuizSchema,
  quizListQuerySchema,
  publicQuizListQuerySchema,
} from "@/zod/quiz";
import {
  archiveQuiz,
  createQuiz,
  deleteDraftQuiz,
  getQuizById,
  getQuizzes,
  getMineQuizById,
  getMineQuizzes,
  publishQuiz,
  updateQuiz,
} from "@/controllers/quiz";

export const quizzesRouter = Router();

quizzesRouter.post("/", validateBody(createQuizSchema), asyncHandler(createQuiz));
quizzesRouter.get("/", validateQuery(publicQuizListQuerySchema), asyncHandler(getQuizzes));
quizzesRouter.get("/mine", validateQuery(quizListQuerySchema), asyncHandler(getMineQuizzes));
quizzesRouter.get("/mine/:id", asyncHandler(getMineQuizById));
quizzesRouter.get("/:id", asyncHandler(getQuizById));
quizzesRouter.patch("/:id", validateBody(updateQuizSchema), asyncHandler(updateQuiz));
quizzesRouter.delete("/:id", asyncHandler(deleteDraftQuiz));
quizzesRouter.post("/:id/publish", asyncHandler(publishQuiz));
quizzesRouter.post("/:id/archive", asyncHandler(archiveQuiz));
