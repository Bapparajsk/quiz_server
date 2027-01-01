import { Router } from "express";
import { adminRouter } from "@/routes/v1/admin";
import { meRouter } from "@/routes/v1/me/me.routes.js";
import { quizzesRouter } from "@/routes/v1/quizzes/quizzes.routes.js";
import { usersRouter } from "@/routes/v1/users/users.routes.js";

export const v1Routes = Router();

v1Routes.use("/me", meRouter);
v1Routes.use("/quizzes", quizzesRouter);
v1Routes.use("/users", usersRouter);
v1Routes.use("/admin", adminRouter);
