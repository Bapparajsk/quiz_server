import type { RequestHandler } from "express";
import { getUserIdByClerkId, getSubjectProgress } from "@/services/user";
import { AppError } from "@/utils/appError";

export const getSubjectProgressForMe: RequestHandler = async (req, res) => {
    const userId = req.internalUserId ?? await getUserIdByClerkId(req.userId);
    if (!userId) {
        throw new AppError("User profile not found", 404);
    }

    const data = await getSubjectProgress(userId);
    res.json({ data });
};
