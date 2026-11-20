import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import { devConfig } from "../config/dev.js";

export const authMiddleware: RequestHandler = (req, res, next) => {

    if (devConfig.skipAuth) {
        req.userId = "dev-user";
        return next();
    }

    const { userId } = getAuth(req);

    if (!userId) {
        res.status(401).json({ error: "Unauthorized" });
        return;
    }

    req.userId = userId;
    next();
};