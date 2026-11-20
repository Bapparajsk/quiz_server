import { Router } from "express";
import { asyncHandler } from "../../../utils/asyncHandler";
import { getMe } from "../../../controllers/me/me.controller";

export const meRouter = Router();

meRouter.get("/", asyncHandler(getMe));
