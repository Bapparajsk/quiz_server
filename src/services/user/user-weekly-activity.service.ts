import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";
import { getLocalDate } from "@/utils/date";

export type WeeklyQuizActivityDay = {
    date: string;
    count: number;
};

type QuizAttemptForActivity = {
    startedAt: Date;
};

function getWeeklyActivityCacheKey(
    internalUserId: string,
    timezone: string,
): string {
    return `user:v1:${internalUserId}:weekly-activity:${getLocalDate(timezone)}`;
}

async function getCachedWeeklyActivity(
    internalUserId: string,
    timezone: string,
): Promise<WeeklyQuizActivityDay[] | null> {
    if (redis.status !== "ready") return null;

    try {
        const cached = await redis.get(getWeeklyActivityCacheKey(internalUserId, timezone));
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
    timezone: string,
    weeklyActivity: WeeklyQuizActivityDay[],
): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.set(
            getWeeklyActivityCacheKey(internalUserId, timezone),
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
        const user = await prisma.user.findUnique({
            where: { id: internalUserId },
            select: { timezone: true },
        });
        if (!user) return;

        await redis.del(getWeeklyActivityCacheKey(internalUserId, user.timezone));
    } catch (error) {
        console.error("Weekly activity cache invalidation failed:", error);
    }
}

function getTimezoneOffset(timezone: string, date: Date): string {
    const offset = new Intl.DateTimeFormat("en-US", {
        timeZone: timezone,
        timeZoneName: "longOffset",
    }).formatToParts(date).find(part => part.type === "timeZoneName")?.value;

    return offset === "GMT" ? "Z" : offset?.replace("GMT", "") ?? "Z";
}

export function getWeeklyActivityRange(
    timezone: string,
    now: Date = new Date(),
) {
    const currentDay = getLocalDate(timezone, now);
    const offset = getTimezoneOffset(timezone, now);
    const start = new Date(`${currentDay}T00:00:00${offset}`);
    start.setUTCDate(start.getUTCDate() - 6);

    const end = new Date(`${currentDay}T00:00:00${offset}`);
    end.setUTCDate(end.getUTCDate() + 1);

    return { start, end };
}

export function buildWeeklyQuizActivity(
    attempts: QuizAttemptForActivity[],
    timezone: string,
    now: Date = new Date(),
): WeeklyQuizActivityDay[] {
    const currentDay = getLocalDate(timezone, now);
    const currentDayDate = new Date(`${currentDay}T00:00:00Z`);
    const counts = new Map<string, number>();

    for (const attempt of attempts) {
        const date = getLocalDate(timezone, attempt.startedAt);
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
    timezone: string,
    now?: Date,
): Promise<WeeklyQuizActivityDay[]> {
    // const cached = await getCachedWeeklyActivity(internalUserId, timezone);
    // if (cached !== null) return cached;

    const { start, end } = getWeeklyActivityRange(timezone, now);

    console.time(`Fetching quiz attempts for weekly activity`);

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

    console.timeEnd(`Fetching quiz attempts for weekly activity`);

    const weeklyActivity = buildWeeklyQuizActivity(attempts, timezone, now);

    console.time(`Caching weekly activity`);

    await setCachedWeeklyActivity(internalUserId, timezone, weeklyActivity);
    console.timeEnd(`Caching weekly activity`);
    return weeklyActivity;
}
