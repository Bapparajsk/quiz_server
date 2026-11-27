import type { RequestHandler } from "express";
import { getUserByClerkId } from "@/services/user";
import { AppError } from "@/utils/appError";

export const getMe: RequestHandler = async (_req, res) => {
    const user = await getUserByClerkId(_req.userId);
    if (!user) {
        throw new AppError("User profile not found", 404);
    }
    return res.json(user);
};
