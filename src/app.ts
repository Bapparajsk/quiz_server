import express from "express";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";
import { authMiddleware } from "./middleware/auth.middleware.js";
import { errorMiddleware } from "./middleware/error.middleware.js";
import { healthRouter } from "./routes/health.js";
import { meRouter } from "./routes/me.js";
import { env } from "./config/env.js";

export const app = express();

app.use(cors());
app.use(express.json());
app.use(clerkMiddleware({
    publishableKey: env.CLERK_PUBLISHABLE_KEY,
    secretKey: env.CLERK_SECRET_KEY,
}));
app.use(authMiddleware);

app.get("/", (_req, res) => res.json({ name: "quiz-server", status: "ready" }));
app.use("/health", healthRouter);
app.use("/api/me", meRouter);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorMiddleware);
