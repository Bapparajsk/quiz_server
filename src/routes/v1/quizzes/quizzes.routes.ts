import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { validateBody, validateQuery } from "@/middleware";
import {
  publicQuizListQuerySchema,
  submitQuizAnswerSchema,
} from "@/zod/quiz";
import {
  getQuizzes,
  finishQuizAttempt,
  startQuizAttempt,
  submitQuizAnswer,
} from "@/controllers/quiz";
import { getSubjects } from "@/controllers/quiz";

export const quizzesRouter = Router();


quizzesRouter.get("/", validateQuery(publicQuizListQuerySchema), asyncHandler(getQuizzes));
quizzesRouter.get("/subjects", asyncHandler(getSubjects));

quizzesRouter.post("/:id/start", asyncHandler(startQuizAttempt));
quizzesRouter.post(
  "/attempts/:attemptId/answers",
  validateBody(submitQuizAnswerSchema),
  asyncHandler(submitQuizAnswer),
);
quizzesRouter.post("/attempts/:attemptId/finish", asyncHandler(finishQuizAttempt));


