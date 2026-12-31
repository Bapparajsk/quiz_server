import { redis } from "@/lib/redis";

export type AttemptQuestion = {
  id: string;
  correctOptionOrders: number[];
  options: Array<{ id: string; order: number }>;
};

export type AttemptAnswer = {
  questionId: string;
  selectedOptionIds: string[];
  isCorrect: boolean;
  pointsAwarded: number;
};

export type AttemptResult = {
  score: number;
  correct: number;
  incorrect: number;
  accuracy: number;
  answered: number;
  totalQuestions: number;
  notAttempted: number;
  isFirstAttempt?: boolean;
};

export type AttemptSession = {
  quizId: string;
  clerkUserId: string;
  internalUserId: string;
  timezone?: string;
  startedAt: string;
  expiresAt: string;
  showCorrectAnswers: boolean;
  quizPoint: number;
  totalQuestions: number;
  status: "ACTIVE" | "EXPIRED" | "FINISHING" | "COMPLETED";
  result?: AttemptResult;
};

export function isQuizAttemptExpired(
  expiresAt: string,
  expirationGraceMs: number,
  nowMs: number = Date.now(),
): boolean {
  return nowMs >= new Date(expiresAt).getTime() + expirationGraceMs;
}

function sessionKey(attemptId: string): string {
  return `quiz:attempt:${attemptId}:session`;
}

function questionsKey(attemptId: string): string {
  return `quiz:attempt:${attemptId}:questions`;
}

function answersKey(attemptId: string): string {
  return `quiz:attempt:${attemptId}:answers`;
}

export async function storeAttemptSession(
  attemptId: string,
  session: Omit<AttemptSession, "status" | "result">,
  questions: AttemptQuestion[],
  ttlSeconds: number,
): Promise<void> {
  const serializedQuestions = Object.fromEntries(
    questions.map((question) => [question.id, JSON.stringify(question)]),
  );
  const sessionValues = {
    quizId: session.quizId,
    clerkUserId: session.clerkUserId,
    internalUserId: session.internalUserId,
    ...(session.timezone ? { timezone: session.timezone } : {}),
    startedAt: session.startedAt,
    expiresAt: session.expiresAt,
    expiresAtEpochMs: String(new Date(session.expiresAt).getTime()),
    showCorrectAnswers: String(session.showCorrectAnswers),
    quizPoint: String(session.quizPoint),
    totalQuestions: String(session.totalQuestions),
    status: "ACTIVE",
  };

  await redis.multi()
    .hset(sessionKey(attemptId), sessionValues)
    .hset(questionsKey(attemptId), serializedQuestions)
    .expire(sessionKey(attemptId), ttlSeconds)
    .expire(questionsKey(attemptId), ttlSeconds)
    .expire(answersKey(attemptId), ttlSeconds)
    .exec();
}

export async function getAttemptSession(attemptId: string): Promise<AttemptSession | null> {
  const values = await redis.hgetall(sessionKey(attemptId));
  if (Object.keys(values).length === 0) {
    return null;
  }

  const status = values.status;
  const totalQuestions = Number(values.totalQuestions);
  const quizPoint = values.quizPoint === undefined
    ? 1
    : Number(values.quizPoint);
  if (
    typeof values.quizId !== "string"
    || typeof values.clerkUserId !== "string"
    || typeof values.internalUserId !== "string"
    || (values.timezone !== undefined && typeof values.timezone !== "string")
    || typeof values.startedAt !== "string"
    || typeof values.expiresAt !== "string"
    || (values.showCorrectAnswers !== "true" && values.showCorrectAnswers !== "false")
    || !Number.isInteger(quizPoint)
    || quizPoint < 1
    || !Number.isInteger(totalQuestions)
    || totalQuestions < 1
    || (
      status !== "ACTIVE"
      && status !== "EXPIRED"
      && status !== "FINISHING"
      && status !== "COMPLETED"
    )
  ) {
    throw new Error(`Invalid quiz attempt session stored for ${attemptId}`);
  }

  const result = values.result === undefined
    ? undefined
    : parseAttemptResult(values.result, attemptId, totalQuestions);

  return {
    quizId: values.quizId,
    clerkUserId: values.clerkUserId,
    internalUserId: values.internalUserId,
    ...(values.timezone ? { timezone: values.timezone } : {}),
    startedAt: values.startedAt,
    expiresAt: values.expiresAt,
    showCorrectAnswers: values.showCorrectAnswers === "true",
    quizPoint,
    totalQuestions,
    status,
    ...(result ? { result } : {}),
  };
}

export async function getAttemptQuestion(
  attemptId: string,
  questionId: string,
): Promise<AttemptQuestion | null> {
  const serialized = await redis.hget(questionsKey(attemptId), questionId);
  if (serialized === null || serialized === undefined) {
    return null;
  }

  const question: unknown = JSON.parse(serialized);
  if (!isAttemptQuestion(question)) {
    throw new Error(`Invalid question data stored for attempt ${attemptId}`);
  }
  return question;
}

export async function recordAttemptAnswer(
  attemptId: string,
  answer: AttemptAnswer,
  ttlSeconds: number,
  expirationGraceMs: number,
): Promise<"recorded" | "duplicate" | "inactive" | "expired"> {
  const result = await redis.eval(
    `
      if redis.call("HGET", KEYS[1], "status") ~= "ACTIVE" then
        return -1
      end
      local expiresAt = tonumber(redis.call("HGET", KEYS[1], "expiresAtEpochMs"))
      if expiresAt and tonumber(ARGV[4]) >= expiresAt + tonumber(ARGV[5]) then
        redis.call("HSET", KEYS[1], "status", "EXPIRED")
        return -2
      end
      local inserted = redis.call("HSETNX", KEYS[2], ARGV[1], ARGV[2])
      if inserted == 1 then
        redis.call("EXPIRE", KEYS[2], ARGV[3])
      end
      return inserted
    `,
    2,
    sessionKey(attemptId),
    answersKey(attemptId),
    answer.questionId,
    JSON.stringify(answer),
    String(ttlSeconds),
    String(Date.now()),
    String(expirationGraceMs),
  );

  if (result === 1) return "recorded";
  if (result === 0) return "duplicate";
  if (result === -2) return "expired";
  return "inactive";
}

export async function getAttemptAnswers(attemptId: string): Promise<AttemptAnswer[]> {
  const entries = await redis.hgetall(answersKey(attemptId));
  return Object.entries(entries).map(([questionId, serialized]) => {
    const answer: unknown = JSON.parse(serialized);
    if (!isAttemptAnswer(answer) || answer.questionId !== questionId) {
      throw new Error(`Invalid answer data stored for attempt ${attemptId}`);
    }
    return answer;
  });
}

export async function countAttemptAnswers(attemptId: string): Promise<number> {
  return redis.hlen(answersKey(attemptId));
}

export async function markAttemptExpired(attemptId: string): Promise<void> {
  await redis.eval(
    `
      if redis.call("HGET", KEYS[1], "status") == "ACTIVE" then
        redis.call("HSET", KEYS[1], "status", "EXPIRED")
      end
      return 1
    `,
    1,
    sessionKey(attemptId),
  );
}

export async function beginAttemptFinish(
  attemptId: string,
  expirationGraceMs: number = 0,
): Promise<"started" | "busy" | "completed" | "expired" | "inactive"> {
  const result = await redis.eval(
    `
      local status = redis.call("HGET", KEYS[1], "status")
      if status == "COMPLETED" then return 2 end
      if status == "EXPIRED" then return -2 end
      if status == "FINISHING" then
        local startedAt = tonumber(redis.call("HGET", KEYS[1], "finishStartedAt"))
        if startedAt and tonumber(ARGV[1]) - startedAt < 60000 then
          return 0
        end
        status = redis.call("HGET", KEYS[1], "finishPreviousStatus")
      end
      local expiresAt = tonumber(redis.call("HGET", KEYS[1], "expiresAtEpochMs"))
      if status == "ACTIVE" and expiresAt
        and tonumber(ARGV[1]) >= expiresAt + tonumber(ARGV[2]) then
        redis.call("HSET", KEYS[1], "status", "EXPIRED")
        return -2
      end
      if status ~= "ACTIVE" and status ~= "EXPIRED" then return -1 end
      redis.call(
        "HSET",
        KEYS[1],
        "status", "FINISHING",
        "finishStartedAt", ARGV[1],
        "finishPreviousStatus", status
      )
      return 1
    `,
    1,
    sessionKey(attemptId),
    String(Date.now()),
    String(expirationGraceMs),
  );

  if (result === 1) return "started";
  if (result === 0) return "busy";
  if (result === 2) return "completed";
  if (result === -2) return "expired";
  return "inactive";
}

export async function restoreAttemptFinish(
  attemptId: string,
  status: "ACTIVE" | "EXPIRED",
): Promise<void> {
  await redis.eval(
    `
      if redis.call("HGET", KEYS[1], "status") == "FINISHING" then
        redis.call("HSET", KEYS[1], "status", ARGV[1])
        redis.call("HDEL", KEYS[1], "finishStartedAt")
        redis.call("HDEL", KEYS[1], "finishPreviousStatus")
      end
      return 1
    `,
    1,
    sessionKey(attemptId),
    status,
  );
}

export async function markAttemptCompleted(
  attemptId: string,
  result: AttemptResult,
): Promise<void> {
  await redis.multi()
    .hset(sessionKey(attemptId), {
      status: "COMPLETED",
      result: JSON.stringify(result),
    })
    .hdel(sessionKey(attemptId), "finishStartedAt", "finishPreviousStatus")
    .del(questionsKey(attemptId), answersKey(attemptId))
    .exec();
}

export function summarizeAttemptAnswers(
  answers: AttemptAnswer[],
  totalQuestions?: number,
  quizPoint?: number,
): AttemptResult {
  const correct = answers.filter((answer) => answer.isCorrect).length;
  const questionCount = totalQuestions ?? answers.length;
  const incorrect = answers.filter((answer) => !answer.isCorrect).length;
  const answered = answers.length;
  const notAttempted = Math.max(questionCount - answered, 0);
  const accuracy = questionCount === 0 ? 0 : (correct / questionCount) * 100;
  const score = answered === 0
    ? 0
    : quizPoint === undefined
    ? answers.reduce((total, answer) => total + answer.pointsAwarded, 0)
    : Math.round((quizPoint * accuracy / 100) * 100) / 100;

  return {
    score,
    correct,
    incorrect,
    accuracy,
    answered,
    totalQuestions: questionCount,
    notAttempted,
  };
}

function parseAttemptResult(
  serialized: string,
  attemptId: string,
  totalQuestions: number,
): AttemptResult {
  const result: unknown = JSON.parse(serialized);
  if (!isStoredAttemptResult(result)) {
    throw new Error(`Invalid result stored for attempt ${attemptId}`);
  }

  if (isAttemptResult(result)) {
    return result;
  }

  return {
    score: result.score,
    correct: result.correct,
    incorrect: Math.max(result.answered - result.correct, 0),
    accuracy: result.accuracy,
    answered: result.answered,
    totalQuestions,
    notAttempted: Math.max(totalQuestions - result.answered, 0),
  };
}

function isAttemptResult(value: unknown): value is AttemptResult {
  return isStoredAttemptResult(value)
    && "totalQuestions" in value
    && Number.isInteger(value.totalQuestions)
    && "notAttempted" in value
    && Number.isInteger(value.notAttempted);
}

function isStoredAttemptResult(value: unknown): value is {
  score: number;
  correct: number;
  incorrect: number;
  accuracy: number;
  answered: number;
  totalQuestions?: unknown;
  notAttempted?: unknown;
} {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return "score" in value && typeof value.score === "number"
    && "correct" in value && Number.isInteger(value.correct)
    && "incorrect" in value && Number.isInteger(value.incorrect)
    && "accuracy" in value && typeof value.accuracy === "number"
    && "answered" in value && Number.isInteger(value.answered);
}

function isAttemptQuestion(value: unknown): value is AttemptQuestion {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return "id" in value && typeof value.id === "string"
    && "correctOptionOrders" in value
    && Array.isArray(value.correctOptionOrders)
    && value.correctOptionOrders.every((order: unknown) => Number.isInteger(order))
    && "options" in value
    && Array.isArray(value.options)
    && value.options.every((option: unknown) =>
      typeof option === "object"
      && option !== null
      && "id" in option
      && typeof option.id === "string"
      && "order" in option
      && typeof option.order === "number",
    );
}

function isAttemptAnswer(value: unknown): value is AttemptAnswer {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  return "questionId" in value && typeof value.questionId === "string"
    && "selectedOptionIds" in value
    && Array.isArray(value.selectedOptionIds)
    && value.selectedOptionIds.every((id: unknown) => typeof id === "string")
    && "isCorrect" in value && typeof value.isCorrect === "boolean"
    && "pointsAwarded" in value && typeof value.pointsAwarded === "number";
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
