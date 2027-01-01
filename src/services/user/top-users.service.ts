import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";

export type TopUser = {
    clerk_user_id: string;
    name: string;
    avatar: string;
    currentXP: number;
};

export const TOP_USERS_CACHE_KEY = "users:top:3";

export async function getTopUsersCache(): Promise<TopUser[] | null> {
    if (redis.status !== "ready") return null;

    try {
        const cached = await redis.get(TOP_USERS_CACHE_KEY);
        return cached === null
            ? null
            : JSON.parse(cached) as TopUser[];
    } catch (error) {
        console.error("Top users cache read failed:", error);
        return null;
    }
}

export async function setTopUsersCache(users: TopUser[]): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.set(
            TOP_USERS_CACHE_KEY,
            JSON.stringify(users),
            "EX",
            redisConfig.TOP_USERS_CACHE_TTL_SECONDS,
        );
    } catch (error) {
        console.error("Top users cache write failed:", error);
    }
}

export async function invalidateTopUsersCache(): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.del(TOP_USERS_CACHE_KEY);
    } catch (error) {
        console.error("Top users cache invalidation failed:", error);
    }
}

export async function getTopUsersByXP(): Promise<TopUser[]> {
    const cached = await getTopUsersCache();
    if (cached !== null) return cached;

    const explorers = await prisma.quizExplorer.findMany({
        take: 3,
        orderBy: [
            { currentXP: "desc" },
            { user_id: "asc" },
        ],
        select: {
            currentXP: true,
            user: {
                select: {
                    clerk_user_id: true,
                    name: true,
                    email: true,
                    avatar: true,
                },
            },
        },
    });

    const users = explorers.map((explorer): TopUser => ({
        clerk_user_id: explorer.user.clerk_user_id,
        name: explorer.user.name
            ?? explorer.user.email?.split("@")[0]
            ?? "User",
        avatar: explorer.user.avatar,
        currentXP: explorer.currentXP,
    }));

    await setTopUsersCache(users);
    return users;
}
