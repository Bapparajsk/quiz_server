import type { RequestHandler } from "express";
import { getUserByClerkId, getSubjectProgress } from "@/services/user";
import { AppError } from "@/utils/appError";

export const getSubjectProgressForMe: RequestHandler = async (req, res) => {
    const user = await getUserByClerkId(req.userId);
    if (!user) {
        throw new AppError("User profile not found", 404);
    }

    const data = await getSubjectProgress(user.id);
    res.json({ data });
};
