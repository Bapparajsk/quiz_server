import { Router } from "express";
import { prisma } from "../lib/prisma";
import { redis } from "../lib/redis.js";
import { getWebSocketServer } from "../lib/websocket";

export const healthRouter = Router();

healthRouter.get("/", async (_req, res) => {
  try {

    const wss = getWebSocketServer()

    wss.emit("hey", {
      userid: "abc123",
      roll: 4
    })

    await redis.ping();
    res.json({ status: "ok" });
  } catch (error) {
    console.error("Health check failed:", error);
    res.status(503).json({ status: "unavailable" });
  }
});
