import { Router } from "express";
import { asyncHandler } from "@/utils/asyncHandler.js";
import { getMe } from "@/controllers/me/me.controller.js";

export const meRouter = Router();

meRouter.get("/", asyncHandler(getMe));
