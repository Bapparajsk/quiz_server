import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createQuizSchema,
  publicQuizListQuerySchema,
  updateQuizSchema,
} from "@/zod/quiz";
import {
  decodeCursor,
  encodeCursor,
  validateQuizForPublishing,
} from "@/services/quiz";
import { AppError } from "@/utils/appError";

test("accepts a valid nested quiz and rejects extra identity fields", () => {
  const valid = createQuizSchema.safeParse({
    title: "Data Structures",
    chapter: "Arrays",
    difficulty: "MEDIUM",
    duration: 30,
    questions: [{
      question: "What is an array?",
      type: "SINGLE_CHOICE",
      points: 1,
      order: 1,
      options: [
        { text: "Linear data structure", is_correct: true },
        { text: "Database", is_correct: false },
      ],
    }],
  });
  assert.equal(valid.success, true);

  const withClientOwner = createQuizSchema.safeParse({
    title: "Data Structures",
    chapter: "Arrays",
    duration: 30,
    created_by: "client-controlled-id",
  });
  assert.equal(withClientOwner.success, false);
});

test("rejects invalid answer configurations and duplicate question orders", () => {
  const duplicateOrder = createQuizSchema.safeParse({
    title: "Quiz",
    chapter: "Chapter",
    duration: 10,
    questions: [
      {
        question: "First",
        type: "TRUE_FALSE",
        order: 1,
        options: [
          { text: "True", is_correct: true },
          { text: "False", is_correct: false },
        ],
      },
      {
        question: "Second",
        type: "SINGLE_CHOICE",
        order: 1,
        options: [
          { text: "A", is_correct: true },
          { text: "B", is_correct: false },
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
      options: [
        { text: "True", is_correct: true },
        { text: "False", is_correct: true },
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
        points: 1,
        order: 1,
        options: [{ text: "Only", is_correct: true, order: 1 }],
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
