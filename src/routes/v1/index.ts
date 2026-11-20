import { Router } from "express";
import { meRouter } from "../me.routes.js";

export const v1Routes = Router();

v1Routes.use("/me", meRouter);
