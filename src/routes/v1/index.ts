import { Router } from "express";
import { meRouter } from "@/routes/v1/me/me.routes.js";

export const v1Routes = Router();

v1Routes.use("/me", meRouter);
