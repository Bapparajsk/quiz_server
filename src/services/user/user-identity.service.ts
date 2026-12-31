import { prisma } from "@/lib/prisma";
import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";

type CachedUserIdentity = {
    id: string;
    timezone: string;
};

const identityLookups = new Map<string, Promise<CachedUserIdentity | null>>();

export function getUserIdentityCacheKey(clerkUserId: string): string {
    return `user:identity:v1:${clerkUserId}`;
}

async function getCachedUserIdentity(
    clerkUserId: string,
): Promise<CachedUserIdentity | null | undefined> {
    if (redis.status !== "ready") return undefined;

    try {
        const cached = await redis.get(getUserIdentityCacheKey(clerkUserId));
        if (cached === null) return undefined;
        return JSON.parse(cached) as CachedUserIdentity | null;
    } catch (error) {
        console.error("User identity cache read failed:", error);
        return undefined;
    }
}

async function setCachedUserIdentity(
    clerkUserId: string,
    identity: CachedUserIdentity | null,
): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.set(
            getUserIdentityCacheKey(clerkUserId),
            JSON.stringify(identity),
            "EX",
            redisConfig.USER_CACHE_TTL_SECONDS,
        );
    } catch (error) {
        console.error("User identity cache write failed:", error);
    }
}

export async function invalidateUserIdentityCache(
    clerkUserId: string,
): Promise<void> {
    if (redis.status !== "ready") return;

    try {
        await redis.del(getUserIdentityCacheKey(clerkUserId));
    } catch (error) {
        console.error("User identity cache invalidation failed:", error);
    }
}

export async function getUserIdByClerkId(clerkUserId: string): Promise<string | null> {
    const identity = await getUserIdentityByClerkId(clerkUserId);
    return identity?.id ?? null;
}

export async function getUserIdentityByClerkId(
    clerkUserId: string,
): Promise<CachedUserIdentity | null> {
    const cached = await getCachedUserIdentity(clerkUserId);
    if (cached !== undefined) return cached;

    const inFlight = identityLookups.get(clerkUserId);
    if (inFlight) return inFlight;

    const lookup = resolveUserIdentityByClerkId(clerkUserId).then(async (identity) => {
        await setCachedUserIdentity(clerkUserId, identity);
        return identity;
    }).finally(() => {
        identityLookups.delete(clerkUserId);
    });

    identityLookups.set(clerkUserId, lookup);
    return lookup;
}

export async function userExistsByClerkId(clerkUserId: string): Promise<boolean> {
    const identity = await getUserIdentityByClerkId(clerkUserId);
    return identity !== null;
}

export async function resolveUserIdByClerkId(
    clerkUserId: string,
): Promise<string | null> {
    const identity = await getUserIdentityByClerkId(clerkUserId);
    return identity?.id ?? null;
}

async function resolveUserIdentityByClerkId(
    clerkUserId: string,
): Promise<CachedUserIdentity | null> {
    const identity = await prisma.clerkIdentity.findUnique({
        where: { clerk_user_id: clerkUserId },
        select: {
            user: {
                select: { id: true, timezone: true },
            },
        },
    });

    if (identity) {
        return { id: identity.user.id, timezone: identity.user.timezone };
    }

    return prisma.user.findUnique({
        where: { clerk_user_id: clerkUserId },
        select: { id: true, timezone: true },
    });
}
