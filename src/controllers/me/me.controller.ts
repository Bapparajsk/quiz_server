import type { RequestHandler } from "express";

export const getMe: RequestHandler = (_req, res) => {
    res.json({ status: "ok" });
};
