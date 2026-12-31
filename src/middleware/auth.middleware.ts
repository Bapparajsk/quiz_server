import { getAuth } from "@clerk/express";
import type { RequestHandler } from "express";
import { devConfig } from "@/config/dev.js";
import { resolveUserIdByClerkId } from "@/services/user/user-identity.service";

export const authMiddleware: RequestHandler = async (req, res, next) => {

    if (devConfig.skipAuth) {
        req.userId = devConfig.userId;
        req.internalUserId = await resolveUserIdByClerkId(devConfig.userId);
        return next();
    }

    const { userId, isAuthenticated } = getAuth(req);

    if (!isAuthenticated || !userId) {
        res.status(401).json({ error: "Unauthorized" });
        return;
    }

    req.userId = userId;
    req.internalUserId = await resolveUserIdByClerkId(userId);
    next();
};