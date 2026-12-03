import { prisma } from "@/lib/prisma";

export type QuizExplorerProgress = {
    level: number;
    solved: number;
    accuracy: number;
    currentXP: number;
    nextLevelXP: number;
};

export function calculateQuizXP(correctAnswers: number, answeredQuestions: number): number {
    return (correctAnswers * 10)
        + (answeredQuestions > 0 && correctAnswers === answeredQuestions ? 10 : 0);
}

export function calculateQuizExplorerProgress(
    explorer: QuizExplorerProgress,
    totalCorrectAnswers: number,
    totalAnsweredQuestions: number,
    xpAwarded: number,
): QuizExplorerProgress {
    let level = explorer.level;
    let currentXP = explorer.currentXP + xpAwarded;
    let nextLevelXP = explorer.nextLevelXP;

    while (nextLevelXP > 0 && currentXP >= nextLevelXP) {
        currentXP -= nextLevelXP;
        level += 1;
        nextLevelXP += 100;
    }

    return {
        level,
        solved: totalCorrectAnswers + explorer.solved,
        accuracy: totalAnsweredQuestions === 0
            ? explorer.accuracy
            : (totalCorrectAnswers / totalAnsweredQuestions) * 100,
        currentXP,
        nextLevelXP,
    };
}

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