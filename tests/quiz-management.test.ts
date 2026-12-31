import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createQuizSchema,
  publicQuizListQuerySchema,
  quizHistoryQuerySchema,
  submitQuizAnswerSchema,
  updateQuizSchema,
} from "@/zod/quiz";
import {
  decodeCursor,
  encodeCursor,
  validateQuizForPublishing,
} from "@/services/quiz";
import { AppError } from "@/utils/appError";
import {
  optionOrdersMatch,
  summarizeAttemptAnswers,
} from "@/services/quiz/quiz-attempt.service";
import {
  calculateQuizExplorerProgress,
  calculateQuizXP,
} from "@/services/user/user-quiz-explorer.service";
import {
  buildWeeklyQuizActivity,
  getWeeklyActivityRange,
} from "@/services/user/user-weekly-activity.service";
import {
  calculateCurrentStreak,
  calculateStreakUpdate,
} from "@/services/user/user-streak.service";
import {
  getSubjectProgressCacheKey,
  MAX_SUBJECT_PROGRESS,
} from "@/services/user/user-subject-progress.service";
import { buildUnattemptedQuizResult } from "@/services/quiz/quiz-attempt-finalizer.service";
import { isQuizAttemptExpired } from "@/services/quiz/quiz-attempt.service";

test("quiz attempt expires after duration plus configured grace period", () => {
  const expiresAt = "2026-12-30T20:00:00.000Z";

  assert.equal(
    isQuizAttemptExpired(expiresAt, 50_000, Date.parse("2026-12-30T20:00:49.999Z")),
    false,
  );
  assert.equal(
    isQuizAttemptExpired(expiresAt, 50_000, Date.parse("2026-12-30T20:00:50.000Z")),
    true,
  );
});

test("finishing a quiz without answers does not mark it as an attempt", () => {
  const result = summarizeAttemptAnswers([], 5, 3);

  assert.deepEqual(buildUnattemptedQuizResult(result), {
    score: 0,
    correct: 0,
    incorrect: 0,
    accuracy: 0,
    answered: 0,
    totalQuestions: 5,
    notAttempted: 5,
    isFirstAttempt: false,
  });
});
import { getLocalDate } from "@/utils/date";
import { updateUserSchema } from "@/zod/user";
import { createSubjectSchema } from "@/zod/subject";

test("answer selection matches correct option orders independent of selection order", () => {
  assert.equal(optionOrdersMatch([3, 1], [1, 3]), true);
  assert.equal(optionOrdersMatch([1], [1, 3]), false);
  assert.equal(optionOrdersMatch([1, 2], [1, 3]), false);
});

test("attempt summary totals answers when finishing a quiz", () => {
  assert.deepEqual(summarizeAttemptAnswers([
    {
      questionId: "question-1",
      selectedOptionIds: ["option-1"],
      isCorrect: true,
      pointsAwarded: 2,
    },
    {
      questionId: "question-2",
      selectedOptionIds: ["option-3"],
      isCorrect: false,
      pointsAwarded: 0,
    },
  ]), {
    score: 2,
    correct: 1,
    incorrect: 1,
    accuracy: 50,
    answered: 2,
    totalQuestions: 2,
    notAttempted: 0,
  });

  assert.deepEqual(summarizeAttemptAnswers([]), {
    score: 0,
    correct: 0,
    incorrect: 0,
    accuracy: 0,
    answered: 0,
    totalQuestions: 0,
    notAttempted: 0,
  });
  assert.deepEqual(summarizeAttemptAnswers([
    {
      questionId: "question-1",
      selectedOptionIds: ["option-1"],
      isCorrect: true,
      pointsAwarded: 2,
    },
  ], 3), {
    score: 2,
    correct: 1,
    incorrect: 0,
    accuracy: (1 / 3) * 100,
    answered: 1,
    totalQuestions: 3,
    notAttempted: 2,
  });
});

test("quiz score is proportional to accuracy", () => {
  assert.deepEqual(summarizeAttemptAnswers([
    {
      questionId: "question-1",
      selectedOptionIds: ["option-1"],
      isCorrect: true,
      pointsAwarded: 1,
    },
    {
      questionId: "question-2",
      selectedOptionIds: ["option-2"],
      isCorrect: false,
      pointsAwarded: 0,
    },
  ], 2, 10), {
    score: 5,
    correct: 1,
    incorrect: 1,
    accuracy: 50,
    answered: 2,
    totalQuestions: 2,
    notAttempted: 0,
  });
  assert.equal(summarizeAttemptAnswers([
    {
      questionId: "question-1",
      selectedOptionIds: ["option-1"],
      isCorrect: true,
      pointsAwarded: 1,
    },
  ], 3, 10).score, 3.33);

  assert.equal(createQuizSchema.safeParse({
    title: "Quiz",
    chapter: "Chapter",
    subject_id: "subject-1",
    duration: 10,
    point: 10,
  }).success, true);
  assert.equal(updateQuizSchema.safeParse({
    point: 10,
    show_correct_answers: false,
    randomize_quiz: true,
    randomize_quiz_question: true,
  }).success, true);
});

test("streak updates only for consecutive local activity days", () => {
  const initial = {
    streak: 4,
    longestStreak: 4,
    lastActivityDate: new Date("2026-12-12T00:00:00Z"),
  };

  assert.deepEqual(
    calculateStreakUpdate(initial, new Date("2026-12-12T00:00:00Z")),
    initial,
  );
  assert.deepEqual(
    calculateStreakUpdate(initial, new Date("2026-12-13T00:00:00Z")),
    {
      streak: 5,
      longestStreak: 5,
      lastActivityDate: new Date("2026-12-13T00:00:00Z"),
    },
  );
  assert.deepEqual(
    calculateStreakUpdate(initial, new Date("2026-12-14T00:00:00Z")),
    {
      streak: 1,
      longestStreak: 4,
      lastActivityDate: new Date("2026-12-14T00:00:00Z"),
    },
  );
});

test("streak resets after a missed local activity day", () => {
  const stale = {
    streak: 4,
    longestStreak: 4,
    lastActivityDate: new Date("2026-12-12T00:00:00Z"),
  };

  assert.deepEqual(
    calculateCurrentStreak(stale, new Date("2026-12-14T00:00:00Z")),
    {
      streak: 0,
      longestStreak: 4,
      lastActivityDate: new Date("2026-12-12T00:00:00Z"),
    },
  );

  assert.equal(
    calculateStreakUpdate(
      stale,
      new Date("2026-12-14T00:00:00Z"),
    ).streak,
    1,
  );
});

test("quiz explorer progress tracks weighted accuracy, XP, and level thresholds", () => {
  assert.equal(calculateQuizXP(10, 3, 3), 12);
  assert.equal(calculateQuizXP(5, 2, 3), 5);
  assert.equal(calculateQuizXP(10, 5, 10), 10);
  assert.equal(calculateQuizXP(0, 0, 0), 0);

  assert.deepEqual(calculateQuizExplorerProgress({
    level: 1,
    solved: 2,
    accuracy: 50,
    currentXP: 90,
    nextLevelXP: 100,
  }, {
    correctAnswersThisAttempt: 2,
    totalCorrectAnswers: 7,
    totalAnsweredQuestions: 10,
    xpAwarded: 30,
  }), {
    level: 2,
    solved: 4,
    accuracy: 70,
    currentXP: 120,
    nextLevelXP: 200,
  });

  assert.deepEqual(calculateQuizExplorerProgress({
    level: 1,
    solved: 2,
    accuracy: 50,
    currentXP: 20,
    nextLevelXP: 100,
  }, {
    correctAnswersThisAttempt: 0,
    totalCorrectAnswers: 7,
    totalAnsweredQuestions: 10,
    xpAwarded: 0,
  }), {
    level: 1,
    solved: 2,
    accuracy: 70,
    currentXP: 20,
    nextLevelXP: 100,
  });

  assert.deepEqual(calculateQuizExplorerProgress({
    level: 1,
    solved: 0,
    accuracy: 0,
    currentXP: 0,
    nextLevelXP: 100,
  }, {
    correctAnswersThisAttempt: 0,
    totalCorrectAnswers: 0,
    totalAnsweredQuestions: 0,
    xpAwarded: 700,
  }), {
    level: 4,
    solved: 0,
    accuracy: 0,
    currentXP: 700,
    nextLevelXP: 800,
  });
});

test("weekly activity includes the current local day and six prior days", () => {
  const now = new Date("2026-12-10T20:00:00.000Z");
  const timezone = "Asia/Kolkata";
  const range = getWeeklyActivityRange(timezone, now);

  assert.equal(getLocalDate(timezone, now), "2026-12-11");
  assert.equal(range.start.toISOString(), "2026-12-04T18:30:00.000Z");
  assert.equal(range.end.toISOString(), "2026-12-11T18:30:00.000Z");
  assert.deepEqual(buildWeeklyQuizActivity([
    { startedAt: new Date("2026-12-05T02:00:00.000Z") },
    { startedAt: new Date("2026-12-05T08:00:00.000Z") },
  ], timezone, now), [
    { date: "2026-12-11", count: 0 },
    { date: "2026-12-10", count: 0 },
    { date: "2026-12-09", count: 0 },
    { date: "2026-12-08", count: 0 },
    { date: "2026-12-07", count: 0 },
    { date: "2026-12-06", count: 0 },
    { date: "2026-12-05", count: 2 },
  ]);
});

test("subject progress uses the expected cache key and five-item limit", () => {
  assert.equal(
    getSubjectProgressCacheKey("user-123"),
    "user:user-123:subject-progress",
  );
  assert.equal(MAX_SUBJECT_PROGRESS, 5);
});

test("profile updates accept only valid IANA timezones", () => {
  assert.deepEqual(
    updateUserSchema.parse({ timezone: "Asia/Kolkata" }),
    { timezone: "Asia/Kolkata" },
  );
  assert.equal(
    updateUserSchema.safeParse({ timezone: "Invalid/Timezone" }).success,
    false,
  );
});

test("answer submissions require unique selected option IDs", () => {
  assert.equal(submitQuizAnswerSchema.safeParse({
    questionId: "question-1",
    selectedOptionIds: ["option-1", "option-1"],
  }).success, false);
  assert.equal(submitQuizAnswerSchema.safeParse({
    questionId: "question-1",
    selectedOptionIds: ["option-1", "option-2"],
  }).success, true);
});

test("subject creation accepts valid metadata and rejects invalid slugs", () => {
  assert.deepEqual(createSubjectSchema.parse({
    name: "Mathematics",
    slug: "mathematics",
    icon: "calculator",
    color: "#2563eb",
  }), {
    name: "Mathematics",
    slug: "mathematics",
    icon: "calculator",
    color: "#2563eb",
  });
  assert.equal(createSubjectSchema.safeParse({
    name: "Mathematics",
    slug: "Mathematics",
  }).success, false);
});

test("accepts a valid nested quiz and rejects extra identity fields", () => {
  const valid = createQuizSchema.safeParse({
    title: "Data Structures",
    chapter: "Arrays",
    subject_id: "subject-1",
    difficulty: "MEDIUM",
    duration: 30,
    randomize_quiz: true,
    randomize_quiz_question: true,
    questions: [{
      question: "What is an array?",
      type: "SINGLE_CHOICE",
      order: 1,
      correctOptionOrders: [1],
      options: [
        { text: "Linear data structure", order: 1 },
        { text: "Database", order: 2 },
      ],
    }],
  });
  assert.equal(valid.success, true);

  assert.equal(createQuizSchema.safeParse({
    title: "Data Structures",
    chapter: "Arrays",
    duration: 30,
  }).success, false);

  const withClientOwner = createQuizSchema.safeParse({
    title: "Data Structures",
    chapter: "Arrays",
    subject_id: "subject-1",
    duration: 30,
    created_by: "client-controlled-id",
  });
  assert.equal(withClientOwner.success, false);
});

test("validates quiz randomization fields and rejects removed fields", () => {
  const baseQuiz = {
    title: "Quiz",
    chapter: "Chapter",
    subject_id: "subject-1",
    duration: 10,
  };

  assert.equal(createQuizSchema.safeParse({
    ...baseQuiz,
    randomize_quiz: true,
    randomize_quiz_question: false,
  }).success, true);
  assert.equal(createQuizSchema.safeParse({
    ...baseQuiz,
    randomize_quiz: "true",
  }).success, false);
  assert.equal(createQuizSchema.safeParse({
    ...baseQuiz,
    randomize_quiz_question: null,
  }).success, false);
  assert.equal(createQuizSchema.safeParse({
    ...baseQuiz,
    randomize: true,
  }).success, false);
  assert.equal(updateQuizSchema.safeParse({
    randomize_quiz: true,
    randomize_quiz_question: false,
  }).success, true);
  assert.equal(updateQuizSchema.safeParse({
    randomize_quiz: "false",
  }).success, false);
  assert.equal(createQuizSchema.safeParse({
    ...baseQuiz,
    questions: [{
      question: "Question",
      order: 1,
      points: 1,
      correctOptionOrders: [1],
      options: [
        { text: "A", order: 1 },
        { text: "B", order: 2 },
      ],
    }],
  }).success, false);
  assert.equal(createQuizSchema.safeParse({
    ...baseQuiz,
    questions: [{
      question: "Question",
      order: 1,
      randomize: true,
      correctOptionOrders: [1],
      options: [
        { text: "A", order: 1 },
        { text: "B", order: 2 },
      ],
    }],
  }).success, false);
});

test("rejects invalid answer configurations and duplicate question orders", () => {
  const invalidCorrectOrders = createQuizSchema.safeParse({
    title: "Quiz",
    chapter: "Chapter",
    duration: 10,
    questions: [{
      question: "Pick the first option",
      correctOptionOrders: [3],
      options: [
        { text: "A", order: 1 },
        { text: "B", order: 2 },
      ],
    }],
  });
  assert.equal(invalidCorrectOrders.success, false);

  const duplicateOrder = createQuizSchema.safeParse({
    title: "Quiz",
    chapter: "Chapter",
    duration: 10,
    questions: [
      {
        question: "First",
        type: "TRUE_FALSE",
        order: 1,
        correctOptionOrders: [1],
        options: [
          { text: "True", order: 1 },
          { text: "False", order: 2 },
        ],
      },
      {
        question: "Second",
        type: "SINGLE_CHOICE",
        order: 1,
        correctOptionOrders: [1],
        options: [
          { text: "A", order: 1 },
          { text: "B", order: 2 },
        ],
      },
    ],
  });
  assert.equal(duplicateOrder.success, false);

  const invalidTrueFalse = createQuizSchema.safeParse({
    title: "Quiz",
    chapter: "Chapter",
    duration: 10,
    questions: [{
      question: "True or false?",
      type: "TRUE_FALSE",
      correctOptionOrders: [1, 2],
      options: [
        { text: "True", order: 1 },
        { text: "False", order: 2 },
      ],
    }],
  });
  assert.equal(invalidTrueFalse.success, false);
});

test("rejects published quiz fields and protected identity fields in updates", () => {
  assert.equal(updateQuizSchema.safeParse({
    title: "Updated",
  }).success, true);
  assert.equal(updateQuizSchema.safeParse({
    subject_id: "subject-1",
  }).success, true);
  assert.equal(updateQuizSchema.safeParse({
    status: "PUBLISHED",
  }).success, false);
  assert.equal(updateQuizSchema.safeParse({
    created_by: "another-user",
  }).success, false);
  assert.equal(updateQuizSchema.safeParse({
    id: "quiz-id",
  }).success, false);
});

test("rejects empty quizzes and invalid publishing content", () => {
  const empty = {
    id: "quiz-1",
    created_by: "user-1",
    status: "DRAFT" as const,
    questions: [],
  };

  assert.throws(
    () => validateQuizForPublishing(empty),
    (error) => error instanceof AppError && error.statusCode === 400,
  );

  assert.throws(
    () => validateQuizForPublishing({
      ...empty,
      questions: [{
        question: "Invalid",
        type: "SINGLE_CHOICE",
        order: 1,
        correctOptionOrders: [1],
        options: [{ text: "Only", order: 1 }],
      }],
    }),
    (error) => error instanceof AppError && error.statusCode === 400,
  );
});

test("validates pagination limits and cursor structure", () => {
  assert.equal(publicQuizListQuerySchema.safeParse({ limit: "1" }).success, true);
  assert.equal(publicQuizListQuerySchema.safeParse({ limit: 101 }).success, false);
  assert.equal(publicQuizListQuerySchema.safeParse({ limit: 0 }).success, false);
  assert.equal(publicQuizListQuerySchema.safeParse({ status: "DRAFT" }).success, false);
  assert.equal(publicQuizListQuerySchema.safeParse({
    subject_id: "subject-1",
    difficulty: "HARD",
    completed: "false",
  }).success, true);
  assert.equal(publicQuizListQuerySchema.safeParse({
    completion_status: "UNCOMPLETED",
  }).success, true);
  assert.equal(publicQuizListQuerySchema.safeParse({
    difficulty: "IMPOSSIBLE",
  }).success, false);
  assert.equal(publicQuizListQuerySchema.safeParse({
    completed: "yes",
  }).success, false);
  assert.equal(quizHistoryQuerySchema.safeParse({ limit: "20" }).success, true);
  assert.equal(quizHistoryQuerySchema.safeParse({ limit: 101 }).success, false);

  const cursor = encodeCursor(new Date("2026-11-21T00:00:00.000Z"), "quiz-1");
  assert.deepEqual(decodeCursor(cursor), {
    createdAt: new Date("2026-11-21T00:00:00.000Z"),
    id: "quiz-1",
  });
  assert.throws(
    () => decodeCursor(Buffer.from(JSON.stringify({ createdAt: "bad", id: "" })).toString("base64url")),
    (error) => error instanceof AppError && error.statusCode === 400,
  );
});
