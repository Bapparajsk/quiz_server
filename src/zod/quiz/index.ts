import { z } from "zod";
import {
  Difficulty,
  QuestionType,
  QuizStatus,
} from "../../../prisma/generated/prisma/enums";

const createQuestionOptionSchema = z.object({
  text: z.string().trim().min(1).max(500),
  is_correct: z.boolean().optional().default(false),
});

const createQuestionSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  type: z.nativeEnum(QuestionType).optional().default("SINGLE_CHOICE"),
  explanation: z.string().trim().max(2000).nullable().optional(),
  points: z.coerce.number().int().positive().max(100).optional().default(1),
  order: z.coerce.number().int().positive().max(10000).optional(),
  options: z.array(createQuestionOptionSchema).min(2).max(20),
}).superRefine((question, context) => {
  const correctCount = question.options.filter((option) => option.is_correct).length;

  if (correctCount === 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      message: "At least one option must be correct",
      path: ["options"],
    });
  }

  if (question.type === "SINGLE_CHOICE" || question.type === "TRUE_FALSE") {
    if (correctCount !== 1) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${question.type} questions must have exactly one correct option`,
        path: ["options"],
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
  duration: z.coerce.number().int().positive().max(1440),
  questions: z.array(createQuestionSchema).max(100).optional().default([]),
});

export const updateQuizSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  chapter: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  difficulty: z.nativeEnum(Difficulty).optional(),
  icon: z.string().trim().max(100).nullable().optional(),
  duration: z.coerce.number().int().positive().max(1440).optional(),
}).refine((data) => Object.keys(data).length > 0, {
  message: "Provide at least one quiz field to update",
});

export const quizStatusSchema = z.object({
  status: z.nativeEnum(QuizStatus).optional(),
});

export type CreateQuizInput = z.infer<typeof createQuizSchema>;
export type UpdateQuizInput = z.infer<typeof updateQuizSchema>;
