import { Router } from "express";
import { getMe } from "../controllers/me.controller.js";
import { asyncHandler } from "../utils/asyncHandler.js";

export const meRouter = Router();

meRouter.get("/", asyncHandler(getMe));
