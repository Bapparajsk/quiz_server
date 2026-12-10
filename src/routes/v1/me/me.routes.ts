import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler.js";
import { getMe, getWeeklyActivity, updateMe } from "@/controllers/me";
import { validateBody } from "@/middleware";
import { updateUserSchema } from "@/zod/user";

export const meRouter = Router();

meRouter.get("/", asyncHandler(getMe));
meRouter.get("/activity/weekly", asyncHandler(getWeeklyActivity));
meRouter.patch("/update", validateBody(updateUserSchema), asyncHandler(updateMe));
