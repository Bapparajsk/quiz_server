import { redisConfig } from "@/config/redis";
import { enqueueJob, registerQueueHandler, removeJob } from "@/lib/queue";
import { finalizeQuizAttempt } from "@/services/quiz/quiz-attempt-finalizer.service";

const AUTO_FINISH_JOB_NAME = "quiz-attempt:auto-finish";

type AutoFinishJobData = { attemptId: string };

registerQueueHandler<AutoFinishJobData>(
  AUTO_FINISH_JOB_NAME,
  async ({ attemptId }) => {
    const result = await finalizeQuizAttempt(attemptId);
    if (result.status === "BUSY") {
      throw new Error(`Quiz attempt ${attemptId} is still being finalized`);
    }
    if (result.status === "INACTIVE") {
      throw new Error(`Quiz attempt ${attemptId} is not active`);
    }
  },
);

export function enqueueAutoFinishQuizAttempt(
  attemptId: string,
  expiresAt: Date,
): Promise<unknown> {
  return enqueueJob<AutoFinishJobData>(
    AUTO_FINISH_JOB_NAME,
    { attemptId },
    {
      jobId: attemptId,
      delay: Math.max(0, expiresAt.getTime() + redisConfig.QUIZ_EXPIRATION_GRACE_SECONDS * 1000 - Date.now()),
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: true,
      removeOnFail: false,
    },
  );
}

export function cancelAutoFinishQuizAttempt(attemptId: string): Promise<number> {
  return removeJob(attemptId);
}
