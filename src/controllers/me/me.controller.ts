import type { RequestHandler } from "express";
import { getUserByClerkId } from "@/services/user";
import { AppError } from "@/utils/appError";
import { redisConfig } from "@/config/redis";

export const getMe: RequestHandler = async (req, res) => {
    const user = await getUserByClerkId(req.userId);

    if (!user) {
        throw new AppError("User profile not found", 404);
    }

    res.send(JSON.stringify(user));
};