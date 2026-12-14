import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { validateBody, validateQuery } from "@/middleware";
import {
  createQuizSchema,
  quizListQuerySchema,
  updateQuizSchema,
} from "@/zod/quiz";
import {
  archiveQuiz,
  createQuiz,
  deleteDraftQuiz,
  getMineQuizById,
  getMineQuizzes,
  publishQuiz,
  updateQuiz,
} from "@/controllers/admin";
import { createSubjectSchema } from "@/zod/subject";
import { createSubject, deleteSubject } from "@/controllers/admin";

export const adminQuizzesRouter = Router();

adminQuizzesRouter.post("/", validateBody(createQuizSchema), asyncHandler(createQuiz));

adminQuizzesRouter.get("/mine", validateQuery(quizListQuerySchema), asyncHandler(getMineQuizzes));
adminQuizzesRouter.get("/mine/:id", asyncHandler(getMineQuizById));

adminQuizzesRouter.patch("/:id", validateBody(updateQuizSchema), asyncHandler(updateQuiz));
adminQuizzesRouter.post("/:id/publish", asyncHandler(publishQuiz));
adminQuizzesRouter.post("/:id/archive", asyncHandler(archiveQuiz));
adminQuizzesRouter.delete("/:id", asyncHandler(deleteDraftQuiz));

adminQuizzesRouter.post("/subjects", validateBody(createSubjectSchema), asyncHandler(createSubject));
adminQuizzesRouter.delete("/subjects/:id", asyncHandler(deleteSubject));
