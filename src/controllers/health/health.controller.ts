import type { RequestHandler } from "express";
import { redis } from "../../lib/redis.js";
import { getWebSocketServer } from "../../lib/websocket.js";

export const getHealth: RequestHandler = async (_req, res) => {
    try {
        const wss = getWebSocketServer();

        wss.emit("hey", {
            userid: "abc123",
            roll: 4,
        });

        await redis.ping();
        res.json({ status: "ok" });
    } catch (error) {
        console.error("Health check failed:", error);
        res.status(503).json({ status: "unavailable" });
    }
};
