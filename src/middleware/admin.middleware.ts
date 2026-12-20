import { devConfig } from "@/config/dev";
import { clerkClient } from "@clerk/express";
import type { RequestHandler } from "express";

export const adminMiddleware: RequestHandler = async (req, res, next) => {
    if (!req.userId) {
        res.status(401).json({ error: "Unauthorized" });
        return;
    }

    if (devConfig.skipAuth) {
        return next();
    }

    const user = await clerkClient.users.getUser(req.userId);

    if (user.privateMetadata.admin !== "superadmin") {
        res.status(403).json({ error: "Forbidden" });
        return;
    }

    next();
};
