import { prisma } from "@/lib/prisma";
import { getLocalDate, PROJECT_TIME_ZONE } from "@/utils/date";

export type WeeklyQuizActivityDay = {
    date: string;
    count: number;
};

type QuizAttemptForActivity = {
    startedAt: Date;
};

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

    return buildWeeklyQuizActivity(attempts, now);
}
