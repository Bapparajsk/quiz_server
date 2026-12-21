import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { getUserIdByClerkId } from "@/services/user";
import { AppError } from "@/utils/appError";

export const getAchievementStatsForMe: RequestHandler = async (req, res) => {
    const userId = await getUserIdByClerkId(req.userId);
    if (!userId) {
        throw new AppError("User profile not found", 404);
    }

    const achievementStats = await prisma.userAchievementStats.findUnique({
        where: { user_id: userId },
    });

    res.json({ achievementStats });
};
