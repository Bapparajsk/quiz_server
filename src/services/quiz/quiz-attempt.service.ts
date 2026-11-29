import { redis } from "@/lib/redis";

function getAnswerKey(attemptId: string): string {
  return `quiz:attempt:${attemptId}:answer-key`;
}

export async function storeAttemptAnswerKey(
  attemptId: string,
  questions: Array<{ id: string; correctOptionOrders: number[] }>,
  ttlSeconds: number,
): Promise<void> {
  const answerKey = Object.fromEntries(
    questions.map((question) => [question.id, JSON.stringify(question.correctOptionOrders)]),
  );

  await redis.multi()
    .hSet(getAnswerKey(attemptId), answerKey)
    .expire(getAnswerKey(attemptId), ttlSeconds)
    .exec();
}

export async function getAttemptCorrectOptionOrders(
  attemptId: string,
  questionId: string,
): Promise<number[] | null> {
  const serialized = await redis.hGet(getAnswerKey(attemptId), questionId);
  if (serialized === null || serialized === undefined) {
    return null;
  }

  const correctOptionOrders: unknown = JSON.parse(serialized);
  if (
    !Array.isArray(correctOptionOrders)
    || !correctOptionOrders.every((order: unknown): order is number => Number.isInteger(order))
  ) {
    throw new Error(`Invalid answer key stored for attempt ${attemptId}`);
  }

  return correctOptionOrders;
}

export function optionOrdersMatch(
  selectedOptionOrders: number[],
  correctOptionOrders: number[],
): boolean {
  if (selectedOptionOrders.length !== correctOptionOrders.length) {
    return false;
  }

  const selected = [...selectedOptionOrders].sort((a, b) => a - b);
  const correct = [...correctOptionOrders].sort((a, b) => a - b);
  return selected.every((order, index) => order === correct[index]);
}
