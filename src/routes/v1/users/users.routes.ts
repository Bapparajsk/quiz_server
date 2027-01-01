import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler";
import { getTopUsersByXP } from "@/controllers/user";

export const usersRouter = Router();

usersRouter.get("/top", asyncHandler(getTopUsersByXP));
usersRouter.get("/top-3", asyncHandler(getTopUsersByXP));
