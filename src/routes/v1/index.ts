import { Router } from "express";
import { meRouter } from "./me/me.routes";

export const v1Routes = Router();

v1Routes.use("/me", meRouter);
