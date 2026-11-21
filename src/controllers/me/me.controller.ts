import type { RequestHandler } from "express";
import { getUserByClerkId } from "@/services/user/user-cache.service";

export const getMe: RequestHandler = async (_req, res) => {
    const user = await getUserByClerkId(_req.userId);
    return res.json(user);
};
