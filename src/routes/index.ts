import { Router } from "express";
import { getStatus } from "../controllers/status.controller.js";
import { healthRouter } from "./health.routes.js";
import { meRouter } from "./me.routes.js";
import { v1Routes } from "./v1/index.js";

export const routes = Router();
const apiRoutes = Router();

routes.get("/", getStatus);
routes.use("/health", healthRouter);

apiRoutes.use("/v1", v1Routes);
apiRoutes.use("/me", meRouter);
routes.use("/api", apiRoutes);
