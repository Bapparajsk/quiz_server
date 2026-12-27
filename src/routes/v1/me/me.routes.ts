import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler.js";
import {
    getMe,
    getSubjectProgressForMe,
    getWeeklyActivity,
    getAchievementStatsForMe,
    updateMe,
    getQuizHistory,
    getSubjectsForMe,
} from "@/controllers/me";
import { validateBody, validateQuery } from "@/middleware";
import { updateUserSchema } from "@/zod/user";
import { quizHistoryQuerySchema } from "@/zod/quiz";

export const meRouter = Router();

meRouter.get("/", asyncHandler(getMe));
meRouter.get("/activity/weekly", asyncHandler(getWeeklyActivity));
meRouter.get("/subject-progress", asyncHandler(getSubjectProgressForMe));
meRouter.get("/achievement-stats", asyncHandler(getAchievementStatsForMe));
meRouter.get("/quiz-history", validateQuery(quizHistoryQuerySchema), asyncHandler(getQuizHistory));
meRouter.get("/subjects", asyncHandler(getSubjectsForMe));
meRouter.patch("/update", validateBody(updateUserSchema), asyncHandler(updateMe));
