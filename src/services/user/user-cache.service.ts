import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis.js";
import { UserModel } from "@/types/models"; 

type CachedUser = Omit<UserModel, "createdAt" | "updatedAt"> & {
    createdAt: string;
    updatedAt: string;
};

function getUserCacheKey(clerkUserId: string): string {
    return `user:v1:${clerkUserId}`;
}

export async function getUserByClerkId(clerkUserId: string): Promise<CachedUser | null> {
    const cacheKey = getUserCacheKey(clerkUserId);
    const cachedUser = await redis.get(cacheKey);

    if (cachedUser !== null) {
        return JSON.parse(cachedUser) as CachedUser;
    }

    const user = await prisma.user.findUnique({
        where: { clerk_user_id: clerkUserId },
    });

    if (!user) {
        return null;
    }

    const userForCache: CachedUser = {
        ...user,
        createdAt: user.createdAt.toISOString(),
        updatedAt: user.updatedAt.toISOString(),
    };

    await redis.set(cacheKey, JSON.stringify(userForCache), {
        EX: redisConfig.USER_CACHE_TTL_SECONDS,
    });

    return userForCache;
}

export async function invalidateUserCache(clerkUserId: string): Promise<void> {
    await redis.del(getUserCacheKey(clerkUserId));
}
