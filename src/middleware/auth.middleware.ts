import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";

export const authMiddleware: RequestHandler = (req, res, next) => {
    const { userId } = getAuth(req);
    if (!userId) {
        res.status(401).json({ error: "Unauthorized" });
        return;
    }

    req.userId = userId;
    next();
};