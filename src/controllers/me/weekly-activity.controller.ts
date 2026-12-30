import type { RequestHandler } from "express";
import { getUserIdentityByClerkId } from "@/services/user";
import { getWeeklyQuizActivity } from "@/services/user/user-weekly-activity.service";
import { AppError } from "@/utils/appError";

export const getWeeklyActivity: RequestHandler = async (req, res) => {
    const start = performance.now();

    const user = await getUserIdentityByClerkId(req.userId);

    const identityEnd = performance.now();

    if (!user) {
        throw new AppError("User profile not found", 404);
    }

    const weeklyActivity = await getWeeklyQuizActivity(
        user.id,
        user.timezone
    );

    const activityEnd = performance.now();

    res.once("finish", () => {
        const end = performance.now();

        console.table({
            identity: identityEnd - start,
            activity: activityEnd - identityEnd,
            response: end - activityEnd,
            total: end - start
        });
    });

    return res.json({ weeklyActivity });
};
