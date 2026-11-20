import express from "express";
import cors from "cors";
import { clerkMiddleware } from "@clerk/express";
import { authMiddleware } from "./middleware/auth.middleware.js";
import { errorMiddleware } from "./middleware/error.middleware.js";
import { routes } from "./routes/index.js";
import { env } from "./config/env.js";

export const app = express();

app.use(cors());
app.use(express.json());
// app.use(clerkMiddleware({
//     publishableKey: env.CLERK_PUBLISHABLE_KEY,
//     secretKey: env.CLERK_SECRET_KEY,
// }));
// app.use(authMiddleware);

app.use(routes);

app.use((_req, res) => res.status(404).json({ error: "Not found" }));
app.use(errorMiddleware);
