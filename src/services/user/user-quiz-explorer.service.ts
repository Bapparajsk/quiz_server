import { prisma } from "@/lib/prisma";

export async function initQuizExplorer(userId: string) {
    if (!userId) {
        throw new Error("User ID is required");
    }

    return prisma.quizExplorer.upsert({
        where: { user_id: userId },
        create: { user_id: userId },
        update: {},
    });
}