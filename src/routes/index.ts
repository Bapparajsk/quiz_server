import { Router } from "express";
import { v1Routes } from "@/routes/v1/index.js";

export const routes = Router();

routes.use("/api/v1", v1Routes);
