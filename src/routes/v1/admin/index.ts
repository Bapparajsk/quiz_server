import { adminMiddleware } from "@/middleware";
import { Router } from "express";
import { adminQuizzesRouter } from "./quizzes.routes";

export const adminRouter = Router();

adminRouter.use(adminMiddleware);

adminRouter.use("/quizzes", adminQuizzesRouter)