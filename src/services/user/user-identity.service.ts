import { prisma } from "@/lib/prisma";

export async function getUserIdByClerkId(clerkUserId: string): Promise<string | null> {
    const user = await prisma.user.findUnique({
        where: { clerk_user_id: clerkUserId },
        select: { id: true },
    });

    return user?.id ?? null;
}

export async function getUserIdentityByClerkId(
    clerkUserId: string,
): Promise<{ id: string; timezone: string } | null> {
    return prisma.user.findUnique({
        where: { clerk_user_id: clerkUserId },
        select: { id: true, timezone: true },
    });
}

export async function userExistsByClerkId(clerkUserId: string): Promise<boolean> {
    const user = await prisma.user.findUnique({
        where: { clerk_user_id: clerkUserId },
        select: { id: true },
    });

    return user !== null;
}
