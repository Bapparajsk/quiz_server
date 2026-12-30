import type { RequestHandler } from "express";
import { getUserIdentityByClerkId } from "@/services/user";
import { getWeeklyQuizActivity } from "@/services/user/user-weekly-activity.service";
import { AppError } from "@/utils/appError";

export const getWeeklyActivity: RequestHandler = async (req, res) => {
    const user = await getUserIdentityByClerkId(req.userId);

    if (!user) {
        throw new AppError("User profile not found", 404);
    }

    const weeklyActivity = await getWeeklyQuizActivity(
        user.id,
        user.timezone
    );

    return res.json({ weeklyActivity });
};
