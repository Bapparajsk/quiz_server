import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler.js";
import {
    getMe,
    getSubjectProgressForMe,
    getWeeklyActivity,
    getAchievementStatsForMe,
    updateMe,
} from "@/controllers/me";
import { validateBody } from "@/middleware";
import { updateUserSchema } from "@/zod/user";

export const meRouter = Router();

meRouter.get("/", asyncHandler(getMe));
meRouter.get("/activity/weekly", asyncHandler(getWeeklyActivity));
meRouter.get("/subject-progress", asyncHandler(getSubjectProgressForMe));
meRouter.get("/achievement-stats", asyncHandler(getAchievementStatsForMe));
meRouter.patch("/update", validateBody(updateUserSchema), asyncHandler(updateMe));
