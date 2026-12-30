import express, { RequestHandler } from "express";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";
import {
  requestLogger,
  errorMiddleware,
  authMiddleware,
  compressionMiddleware,
} from "@/middleware/index.js";
import { routes } from "@/routes/index.js";
import { env } from "@/config/env.js";
import { clerkWebhookRouter } from "@/routes/v1/webhook/clerk-webhook.routes.js";

export const app = express();

app.use(requestLogger);

app.use(cors());
app.use(compressionMiddleware);

app.use("/api/v1/webhooks/clerk", clerkWebhookRouter);
app.use(express.json());

app.get("/health", (_req, res) => {
  res.json({ name: "quiz-server", status: "ready" });
});

app.use(
  clerkMiddleware({
    publishableKey: env.CLERK_PUBLISHABLE_KEY,
    secretKey: env.CLERK_SECRET_KEY,
    jwtKey: env.CLERK_JWT_KEY,
  }),
);

app.use(authMiddleware);

app.use(routes);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorMiddleware);
