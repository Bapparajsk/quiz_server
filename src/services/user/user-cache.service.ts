import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis.js";
import { UserModel } from "@/types/models";
import { initQuizExplorer } from "@/services/user/user-quiz-explorer.service.js";
import { invalidateUserIdentityCache } from "@/services/user/user-identity.service";
import { invalidateTopUsersCache } from "@/services/user/top-users.service";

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
    if (redis.status !== "ready") return;

    try {
        await redis.set(
            cacheKey,
            userForCache,
            "EX",
            redisConfig.USER_CACHE_TTL_SECONDS,
        );
    } catch (error) {
        console.error("User cache write failed:", error);
    }
};

export async function getUserByClerkId(
    clerkUserId: string,
): Promise<CachedUser | null> {
    const cacheKey = getUserCacheKey(clerkUserId);

    if (redis.status === "ready") {
        try {
            const cachedUser = await redis.get(cacheKey);
            if (cachedUser !== null) {
                return JSON.parse(cachedUser) as CachedUser;
            }
        } catch (error) {
            console.error("User cache read failed:", error);
        }
    }

    const identity = await prisma.clerkIdentity.findUnique({
        where: { clerk_user_id: clerkUserId },
        select: { user_id: true },
    });
    const canonicalUserId = identity?.user_id;
    const canonicalUser = canonicalUserId
        ? await prisma.user.findUnique({
            where: { id: canonicalUserId },
            select: { id: true },
        })
        : await prisma.user.findUnique({
            where: { clerk_user_id: clerkUserId },
            select: { id: true },
        });

    if (!canonicalUser) {
        return null;
    }

    const user = await prisma.user.findUnique({
        relationLoadStrategy: "join",
        where: { id: canonicalUser.id },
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
        user.quiz_explorer = await initQuizExplorer(user.id);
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
        await Promise.all([
            redis.del(getUserCacheKey(clerkUserId)),
            invalidateUserIdentityCache(clerkUserId),
            invalidateTopUsersCache(),
        ]);
    } catch (error) {
        console.error("User cache invalidation failed:", error);
    }
}
