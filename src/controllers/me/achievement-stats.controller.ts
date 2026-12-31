import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { getUserIdByClerkId } from "@/services/user";
import { calculateCurrentStreak } from "@/services/user/user-streak.service";
import { AppError } from "@/utils/appError";
import { getLocalDate } from "@/utils/date";

export const getAchievementStatsForMe: RequestHandler = async (req, res) => {
    const userId = req.internalUserId ?? await getUserIdByClerkId(req.userId);
    if (!userId) {
        throw new AppError("User profile not found", 404);
    }

    const user = await prisma.user.findUnique({
        where: { id: userId },
        select: {
            timezone: true,
            achievement_stats: true,
        },
    });

    let achievementStats = user?.achievement_stats ?? null;
    if (user && achievementStats) {
        const currentDate = new Date(`${getLocalDate(user.timezone)}T00:00:00Z`);
        const currentStreak = calculateCurrentStreak(achievementStats, currentDate);

        if (currentStreak.streak !== achievementStats.streak) {
            achievementStats = await prisma.userAchievementStats.update({
                where: { user_id: userId },
                data: { streak: currentStreak.streak },
            });
        }
    }

    res.json({ achievementStats });
};
