import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";
import { getLocalDate, PROJECT_TIME_ZONE } from "@/utils/date";

export type WeeklyQuizActivityDay = {
    date: string;
    count: number;
};

type QuizAttemptForActivity = {
    startedAt: Date;
};

function getWeeklyActivityCacheKey(internalUserId: string): string {
    return `user:v1:${internalUserId}:weekly-activity:${getLocalDate()}`;
}

async function getCachedWeeklyActivity(
    internalUserId: string,
): Promise<WeeklyQuizActivityDay[] | null> {
    if (redis.status !== "ready") return null;

    try {
        const cached = await redis.get(getWeeklyActivityCacheKey(internalUserId));
        return cached === null
            ? null
            : JSON.parse(cached) as WeeklyQuizActivityDay[];
    } catch (error) {
        console.error("Weekly activity cache read failed:", error);
        return null;
    }
}

async function setCachedWeeklyActivity(
    internalUserId: string,
    weeklyActivity: WeeklyQuizActivityDay[],
): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.set(
            getWeeklyActivityCacheKey(internalUserId),
            JSON.stringify(weeklyActivity),
            "EX",
            redisConfig.WEEKLY_ACTIVITY_CACHE_TTL_SECONDS,
        );
    } catch (error) {
        console.error("Weekly activity cache write failed:", error);
    }
}

export async function invalidateWeeklyActivityCache(internalUserId: string): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.del(getWeeklyActivityCacheKey(internalUserId));
    } catch (error) {
        console.error("Weekly activity cache invalidation failed:", error);
    }
}

export function getWeeklyActivityRange(now?: Date) {
    const currentDay = getLocalDate(now, PROJECT_TIME_ZONE);
    const start = new Date(`${currentDay}T00:00:00+05:30`);
    start.setUTCDate(start.getUTCDate() - 6);

    const end = new Date(`${currentDay}T00:00:00+05:30`);
    end.setUTCDate(end.getUTCDate() + 1);

    return { start, end };
}

export function buildWeeklyQuizActivity(
    attempts: QuizAttemptForActivity[],
    now?: Date,
): WeeklyQuizActivityDay[] {
    const currentDay = getLocalDate(now, PROJECT_TIME_ZONE);
    const currentDayDate = new Date(`${currentDay}T00:00:00Z`);
    const counts = new Map<string, number>();

    for (const attempt of attempts) {
        const date = getLocalDate(attempt.startedAt, PROJECT_TIME_ZONE);
        counts.set(date, (counts.get(date) ?? 0) + 1);
    }

    return Array.from({ length: 7 }, (_, index) => {
        const day = new Date(currentDayDate);
        day.setUTCDate(day.getUTCDate() - index);
        const date = day.toISOString().slice(0, 10);

        return {
            date,
            count: counts.get(date) ?? 0,
        };
    });
}

export async function getWeeklyQuizActivity(
    internalUserId: string,
    now?: Date,
): Promise<WeeklyQuizActivityDay[]> {
    const cached = await getCachedWeeklyActivity(internalUserId);
    if (cached !== null) return cached;

    const { start, end } = getWeeklyActivityRange(now);

    const attempts = await prisma.quizAttempt.findMany({
        where: {
            user_id: internalUserId,
            status: "COMPLETED",
            startedAt: {
                gte: start,
                lt: end,
            },
        },
        select: {
            startedAt: true,
        },
    });

    const weeklyActivity = buildWeeklyQuizActivity(attempts, now);
    await setCachedWeeklyActivity(internalUserId, weeklyActivity);
    return weeklyActivity;
}
