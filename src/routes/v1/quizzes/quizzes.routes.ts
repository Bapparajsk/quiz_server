import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { validateBody, validateQuery } from "@/middleware";
import {
  createQuizSchema,
  updateQuizSchema,
  quizListQuerySchema,
  publicQuizListQuerySchema,
  submitQuizAnswerSchema,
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
  finishQuizAttempt,
  startQuizAttempt,
  submitQuizAnswer,
  updateQuiz,
} from "@/controllers/quiz";

export const quizzesRouter = Router();

// admin
quizzesRouter.post("/", validateBody(createQuizSchema), asyncHandler(createQuiz));
quizzesRouter.patch("/:id", validateBody(updateQuizSchema), asyncHandler(updateQuiz));

quizzesRouter.post("/:id/publish", asyncHandler(publishQuiz));
quizzesRouter.post("/:id/archive", asyncHandler(archiveQuiz));

quizzesRouter.get("/mine", validateQuery(quizListQuerySchema), asyncHandler(getMineQuizzes));
quizzesRouter.get("/mine/:id", asyncHandler(getMineQuizById));

quizzesRouter.delete("/:id", asyncHandler(deleteDraftQuiz));

// public
quizzesRouter.post("/:id/start", asyncHandler(startQuizAttempt));
quizzesRouter.post(
  "/attempts/:attemptId/answers",
  validateBody(submitQuizAnswerSchema),
  asyncHandler(submitQuizAnswer),
);
quizzesRouter.post("/attempts/:attemptId/finish", asyncHandler(finishQuizAttempt));
quizzesRouter.get("/", validateQuery(publicQuizListQuerySchema), asyncHandler(getQuizzes));
quizzesRouter.get("/:id", asyncHandler(getQuizById));

