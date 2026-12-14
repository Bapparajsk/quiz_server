import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";

export type SubjectProgress = {
    subject_id: string;
    subject_name: string;
    icon: string | null;
    color: string | null;
    total_quizzes: number;
    completed_quizzes: number;
    progress: number;
};

type SubjectProgressRow = SubjectProgress;

export const MAX_SUBJECT_PROGRESS = 5;

export function getSubjectProgressCacheKey(internalUserId: string): string {
    return `user:${internalUserId}:subject-progress`;
}

async function getCachedSubjectProgress(
    internalUserId: string,
): Promise<SubjectProgress[] | null> {
    if (redis.status !== "ready") return null;

    try {
        const cached = await redis.get(getSubjectProgressCacheKey(internalUserId));
        return cached === null
            ? null
            : JSON.parse(cached) as SubjectProgress[];
    } catch (error) {
        console.error("Subject progress cache read failed:", error);
        return null;
    }
}

async function setCachedSubjectProgress(
    internalUserId: string,
    subjectProgress: SubjectProgress[],
): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.set(
            getSubjectProgressCacheKey(internalUserId),
            JSON.stringify(subjectProgress),
            "EX",
            redisConfig.SUBJECT_PROGRESS_CACHE_TTL_SECONDS,
        );
    } catch (error) {
        console.error("Subject progress cache write failed:", error);
    }
}

export async function invalidateSubjectProgressCache(
    internalUserId: string,
): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.del(getSubjectProgressCacheKey(internalUserId));
    } catch (error) {
        console.error("Subject progress cache invalidation failed:", error);
    }
}

export async function invalidateAllSubjectProgressCaches(): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        let cursor = "0";

        do {
            const [nextCursor, keys] = await redis.scan(
                cursor,
                "MATCH",
                "user:*:subject-progress",
                "COUNT",
                100,
            );
            cursor = nextCursor;

            if (keys.length > 0) {
                await redis.del(...keys);
            }
        } while (cursor !== "0");
    } catch (error) {
        console.error("Subject progress cache invalidation failed:", error);
    }
}

export async function getSubjectProgress(
    internalUserId: string,
): Promise<SubjectProgress[]> {
    const cached = await getCachedSubjectProgress(internalUserId);
    if (cached !== null) return cached;

    const subjectProgress = await prisma.$queryRaw<SubjectProgressRow[]>`
        WITH published_quizzes AS (
            SELECT
                subject.id AS subject_id,
                subject.name AS subject_name,
                subject.icon,
                subject.color,
                COUNT(quiz.id)::INT AS total_quizzes
            FROM "Subject" subject
            INNER JOIN "Quiz" quiz ON quiz.subject_id = subject.id
            WHERE quiz.status = 'PUBLISHED'::"QuizStatus"
            GROUP BY subject.id, subject.name, subject.icon, subject.color
        ),
        completed_quizzes AS (
            SELECT
                quiz.subject_id,
                COUNT(DISTINCT attempt.quiz_id)::INT AS completed_quizzes
            FROM "QuizAttempt" attempt
            INNER JOIN "Quiz" quiz ON quiz.id = attempt.quiz_id
            WHERE attempt.user_id = ${internalUserId}
                AND attempt.status = 'COMPLETED'::"AttemptStatus"
                AND quiz.status = 'PUBLISHED'::"QuizStatus"
            GROUP BY quiz.subject_id
        )
        SELECT
            published.subject_id,
            published.subject_name,
            published.icon,
            published.color,
            published.total_quizzes,
            completed.completed_quizzes,
            ROUND(
                completed.completed_quizzes::NUMERIC * 100.0
                    / published.total_quizzes,
                2
            )::DOUBLE PRECISION AS progress
        FROM published_quizzes published
        INNER JOIN completed_quizzes completed
            ON completed.subject_id = published.subject_id
        WHERE completed.completed_quizzes > 0
        ORDER BY completed.completed_quizzes DESC, published.subject_id ASC
        LIMIT ${MAX_SUBJECT_PROGRESS}
    `;

    await setCachedSubjectProgress(internalUserId, subjectProgress);
    return subjectProgress;
}
