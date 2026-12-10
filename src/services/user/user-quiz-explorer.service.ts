import { prisma } from "@/lib/prisma";

export type QuizExplorerProgress = {
    level: number;
    solved: number;
    accuracy: number;
    currentXP: number;
    nextLevelXP: number;
};

type QuizExplorerProgressUpdate = {
    correctAnswersThisAttempt: number;
    totalCorrectAnswers: number;
    totalAnsweredQuestions: number;
    xpAwarded: number;
};

export function calculateQuizXP(
    baseXP: number,
    correctAnswers: number,
    answeredQuestions: number,
): number {
    const isPerfectAttempt = answeredQuestions > 0
        && correctAnswers === answeredQuestions;

    return isPerfectAttempt
        ? baseXP + Math.round(baseXP * 0.2)
        : baseXP;
}

export function calculateQuizExplorerProgress(
    explorer: QuizExplorerProgress,
    update: QuizExplorerProgressUpdate,
): QuizExplorerProgress {
    let level = explorer.level;
    let currentXP = explorer.currentXP + update.xpAwarded;
    let nextLevelXP = explorer.nextLevelXP;

    while (nextLevelXP > 0 && currentXP >= nextLevelXP) {
        level += 1;
        nextLevelXP *= 2;
    }

    return {
        level,
        solved: explorer.solved + update.correctAnswersThisAttempt,
        accuracy: update.totalAnsweredQuestions === 0
            ? explorer.accuracy
            : (update.totalCorrectAnswers / update.totalAnsweredQuestions) * 100,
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