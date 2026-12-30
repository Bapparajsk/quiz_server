import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis.js";
import { UserModel } from "@/types/models";
import { initQuizExplorer } from "@/services/user/user-quiz-explorer.service.js";
import { invalidateUserIdentityCache } from "@/services/user/user-identity.service";

type CachedUser = Omit<UserModel, "createdAt" | "updatedAt"> & {
    createdAt: string;
    updatedAt: string;
};

export function getUserCacheKey(clerkUserId: string): string {
    return `user:v1:${clerkUserId}`;
}

export const setUserInCache = async (
    cacheKey: string,
    userForCache: string,
) => {
    return redis.set(
        cacheKey,
        userForCache,
        "EX",
        redisConfig.USER_CACHE_TTL_SECONDS,
    );
};

export async function getUserByClerkId(
    clerkUserId: string,
): Promise<CachedUser | null> {
    const cacheKey = getUserCacheKey(clerkUserId);

    const cachedUser = await redis.get(cacheKey);

    if (cachedUser !== null) {
        return JSON.parse(cachedUser) as CachedUser;
    }

    const user = await prisma.user.findUnique({
        relationLoadStrategy: "join",
        where: { clerk_user_id: clerkUserId },
        include: {
            quiz_explorer: true,
            academic_information: true,

            college_information: true,
        },
    });
    
    if (!user) {
        return null;
    }

    if ("quiz_explorer" in user && user.quiz_explorer === null) {
        await initQuizExplorer(user.id);
        user.quiz_explorer = await prisma.quizExplorer.findUnique({
            where: { user_id: user.id },
        });
    }

    const userForCache: CachedUser = {
        ...user,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
    };

    await setUserInCache(cacheKey, JSON.stringify(userForCache));

    return userForCache;
}

export async function invalidateUserCache(clerkUserId: string): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.del(getUserCacheKey(clerkUserId));
        await invalidateUserIdentityCache(clerkUserId);
    } catch (error) {
        console.error("User cache invalidation failed:", error);
    }
}
