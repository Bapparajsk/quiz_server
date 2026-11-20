import type { RequestHandler } from "express";

export const getStatus: RequestHandler = (_req, res) => {
    res.json({ name: "quiz-server", status: "ready" });
};
