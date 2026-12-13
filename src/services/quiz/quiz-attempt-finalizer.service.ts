import { prisma } from "@/lib/prisma";
import { redisConfig } from "@/config/redis";
import {
  beginAttemptFinish,
  getAttemptAnswers,
  getAttemptSession,
  markAttemptCompleted,
  restoreAttemptFinish,
  summarizeAttemptAnswers,
  type AttemptResult,
  type AttemptSession,
} from "@/services/quiz/quiz-attempt.service";
import {
  invalidateUserCache,
  invalidateWeeklyActivityCache,
} from "@/services/user";
import {
  calculateQuizExplorerProgress,
  calculateQuizXP,
} from "@/services/user/user-quiz-explorer.service";
import { updateUserStreak } from "@/services/user/user-streak.service";

export type FinalizeAttemptResult =
  | { status: "NOT_FOUND" }
  | { status: "BUSY" }
  | { status: "INACTIVE" }
  | { status: "COMPLETED"; result: AttemptResult };

function isSerializationConflict(error: unknown): boolean {
  return typeof error === "object"
    && error !== null
    && "code" in error
    && error.code === "P2034";
}

function isAttemptExpired(session: AttemptSession): boolean {
  const expirationGraceMs = redisConfig.QUIZ_EXPIRATION_GRACE_SECONDS * 1000;
  return session.status === "EXPIRED"
    || Date.now() >= new Date(session.expiresAt).getTime() + expirationGraceMs;
}

export async function finalizeQuizAttempt(
  attemptId: string,
  options: { updateStreak?: boolean } = {},
): Promise<FinalizeAttemptResult> {
  const session = await getAttemptSession(attemptId);
  if (!session) {
    return { status: "NOT_FOUND" };
  }
  if (session.status === "COMPLETED") {
    return session.result
      ? { status: "COMPLETED", result: session.result }
      : { status: "INACTIVE" };
  }
  if (session.status === "FINISHING") {
    return { status: "BUSY" };
  }

  const originalStatus = session.status;
  const finishState = await beginAttemptFinish(attemptId);
  if (finishState === "busy") {
    return { status: "BUSY" };
  }
  if (finishState === "inactive") {
    return { status: "INACTIVE" };
  }
  if (finishState === "completed") {
    const finishedSession = await getAttemptSession(attemptId);
    return finishedSession?.result
      ? { status: "COMPLETED", result: finishedSession.result }
      : { status: "INACTIVE" };
  }

  try {
    const answers = await getAttemptAnswers(attemptId);
    const result = summarizeAttemptAnswers(
      answers,
      isAttemptExpired(session) ? session.totalQuestions : undefined,
    );
    const createAttemptData = {
      id: attemptId,
      quiz_id: session.quizId,
      user_id: session.internalUserId,
      status: "COMPLETED" as const,
      score: result.score,
      correct: result.correct,
      incorrect: result.incorrect,
      accuracy: result.accuracy,
      startedAt: new Date(session.startedAt),
      completedAt: new Date(),
      ...(answers.length > 0
        ? {
          answers: {
            create: answers.map((answer) => ({
              question_id: answer.questionId,
              is_correct: answer.isCorrect,
              points_awarded: answer.pointsAwarded,
              selected_options: {
                create: answer.selectedOptionIds.map((optionId) => ({ option_id: optionId })),
              },
            })),
          },
        }
        : {}),
    };

    let persistedAttempt;
    for (let retry = 0; ; retry += 1) {
      try {
        persistedAttempt = await prisma.$transaction(async (tx) => {
          const existingAttempt = await tx.quizAttempt.findUnique({
            where: { id: attemptId },
            select: {
              status: true,
              score: true,
              correct: true,
              incorrect: true,
              accuracy: true,
            },
          });

          if (existingAttempt) {
            if (options.updateStreak) {
              await updateUserStreak(tx, session.internalUserId);
            }
            return {
              attempt: existingAttempt,
              answered: await tx.quizAnswer.count({ where: { attempt_id: attemptId } }),
            };
          }

          const attempt = await tx.quizAttempt.create({
            data: createAttemptData,
            select: {
              status: true,
              score: true,
              correct: true,
              incorrect: true,
              accuracy: true,
            },
          });

          const explorer = await tx.quizExplorer.upsert({
            where: { user_id: session.internalUserId },
            create: { user_id: session.internalUserId },
            update: {},
            select: {
              level: true,
              solved: true,
              accuracy: true,
              currentXP: true,
              nextLevelXP: true,
            },
          });
          const totalAnsweredQuestions = await tx.quizAnswer.count({
            where: { attempt: { user_id: session.internalUserId } },
          });
          const totalCorrectAnswers = await tx.quizAnswer.count({
            where: {
              attempt: { user_id: session.internalUserId },
              is_correct: true,
            },
          });

          const xpAwarded = calculateQuizXP(
            result.score,
            result.correct,
            session.totalQuestions,
          );
          const progress = calculateQuizExplorerProgress(
            explorer,
            {
              correctAnswersThisAttempt: result.correct,
              totalCorrectAnswers,
              totalAnsweredQuestions,
              xpAwarded,
            },
          );

          await tx.quizExplorer.update({
            where: { user_id: session.internalUserId },
            data: progress,
          });

          if (options.updateStreak) {
            await updateUserStreak(tx, session.internalUserId);
          }

          return { attempt, answered: result.answered };
        }, { isolationLevel: "Serializable" });
        break;
      } catch (error) {
        if (!isSerializationConflict(error) || retry >= 2) {
          throw error;
        }
      }
    }

    const finalResult = {
      score: persistedAttempt.attempt.score,
      correct: persistedAttempt.attempt.correct,
      incorrect: persistedAttempt.attempt.incorrect,
      accuracy: persistedAttempt.attempt.accuracy,
      answered: persistedAttempt.answered,
    };
    await invalidateUserCache(session.clerkUserId);
    await invalidateWeeklyActivityCache(session.internalUserId);
    await markAttemptCompleted(attemptId, finalResult);
    return { status: "COMPLETED", result: finalResult };
  } catch (error) {
    try {
      await restoreAttemptFinish(attemptId, originalStatus);
    } catch (restoreError) {
      console.error("Failed to restore quiz attempt after finalization error:", restoreError);
    }
    throw error;
  }
}
