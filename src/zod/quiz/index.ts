import { z } from "zod";
import {
  Difficulty,
  QuestionType,
  QuizStatus,
} from "../../../prisma/generated/prisma/enums";

const createQuestionOptionSchema = z.object({
  text: z.string().trim().min(1).max(500),
  order: z.number().int().min(1).max(4),
}).strict();

const createQuestionSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  type: z.nativeEnum(QuestionType).optional().default("SINGLE_CHOICE"),
  explanation: z.string().trim().max(2000).nullable().optional(),
  order: z.coerce.number().int().positive().max(10000).optional(),
  correctOptionOrders: z.array(z.number()),
  options: z.array(createQuestionOptionSchema).min(2).max(20),
}).strict().superRefine((question, context) => {

  const correctCount = question.correctOptionOrders.length;

  if (correctCount === 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "At least one option must be correct",
      path: ["correctOptionOrders"],
    });
  }

  const optionOrders = question.options.map((option) => option.order);
  if (new Set(optionOrders).size !== optionOrders.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Option order values must be unique",
      path: ["options"],
    });
  }

  if (
    new Set(question.correctOptionOrders).size !== correctCount
    || question.correctOptionOrders.some((order) => !optionOrders.includes(order))
  ) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Correct option orders must match unique option orders",
      path: ["correctOptionOrders"],
    });
  }

  if (question.type === "SINGLE_CHOICE" || question.type === "TRUE_FALSE") {
    if (correctCount !== 1) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${question.type} questions must have exactly one correct option`,
        path: ["correctOptionOrders"],
      });
    }
  }

  if (question.type === "TRUE_FALSE" && question.options.length !== 2) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "TRUE_FALSE questions must have exactly two options",
      path: ["options"],
    });
  }
});

export const createQuizSchema = z.object({
  title: z.string().trim().min(1).max(200),
  chapter: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  icon: z.string().trim().max(100).optional(),
  subject_id: z.string().trim().min(1),
  duration: z.coerce.number().int().positive().max(1440),
  point: z.coerce.number().int().positive().max(100).optional().default(1),
  show_correct_answers: z.boolean().default(true),
  randomize_quiz: z.boolean().default(false),
  randomize_quiz_question: z.boolean().default(false),
  questions: z.array(createQuestionSchema).max(100).optional().default([]),
}).strict().superRefine((quiz, context) => {
  const orders = quiz.questions
    .map((question, index) => question.order ?? index + 1)
    .filter((order): order is number => typeof order === "number");

  if (new Set(orders).size !== orders.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Question ordering must be unique",
      path: ["questions"],
    });
  }
});

export const updateQuizSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  chapter: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  subject_id: z.string().trim().min(1).optional(),
  icon: z.string().trim().max(100).nullable().optional(),
  duration: z.coerce.number().int().positive().max(1440).optional(),
  point: z.coerce.number().int().positive().max(100).optional(),
  show_correct_answers: z.boolean().optional(),
  randomize_quiz: z.boolean().optional(),
  randomize_quiz_question: z.boolean().optional(),
}).strict().refine((data) => Object.keys(data).length > 0, {
  message: "Provide at least one quiz field to update",
});

export const quizStatusSchema = z.object({
  status: z.nativeEnum(QuizStatus).optional(),
});

export type CreateQuizInput = z.infer<typeof createQuizSchema>;
export type UpdateQuizInput = z.infer<typeof updateQuizSchema>;

export const quizListQuerySchema = z.object({
  status: z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  cursor: z.string().base64url().optional(),
}).strict();

export type QuizListQuery = z.infer<typeof quizListQuerySchema>;

export const publicQuizListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  cursor: z.string().base64url().optional(),
  subject_id: z.string().trim().min(1).optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  completion_status: z.enum(["COMPLETED", "UNCOMPLETED"]).optional(),
  completed: z.enum(["true", "false"]).optional().transform((value) =>
    value === undefined ? undefined : value === "true"
  ),
}).strict();

export type PublicQuizListQuery = z.infer<typeof publicQuizListQuerySchema>;

export const quizHistoryQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  cursor: z.string().base64url().optional(),
}).strict();

export type QuizHistoryQuery = z.infer<typeof quizHistoryQuerySchema>;

export const submitQuizAnswerSchema = z.object({
  questionId: z.string().min(1),
  selectedOptionIds: z.array(z.string().min(1)).min(1).max(20).refine(
    (optionIds) => new Set(optionIds).size === optionIds.length,
    "Selected option IDs must be unique",
  ),
}).strict();

export type SubmitQuizAnswerInput = z.infer<typeof submitQuizAnswerSchema>;
