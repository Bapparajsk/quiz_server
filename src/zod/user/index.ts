import { z } from "zod";
import { ProfileAvatar } from "../../../prisma/generated/prisma/enums";
import { isValidTimezone } from "@/utils/date";

export const academicInformationSchema = z.object({
  degree: z.string().min(1),
  department: z.string().min(1),
  current_semester: z.number().int().positive(),
  engineering_roll: z.string().max(20).nullable(),
});

export const collegeInformationSchema = z.object({
  college_name: z.string().min(1),
  principal_name: z.string().nullable(),
  location: z.string().min(1),
  logo_url: z.string().url().nullable(),
  website: z.string().url().nullable(),
});

export const achievementStatsSchema = z.object({
  streak: z.number().int().nonnegative(),
  rank: z.string().nullable(),
  achievements: z.number().int().nonnegative(),
});

export const quizExplorerSchema = z.object({
  level: z.number().int().positive(),
  solved: z.number().int().nonnegative(),
  accuracy: z.number().nonnegative(),
  currentXP: z.number().int().nonnegative(),
  nextLevelXP: z.number().int().nonnegative(),
});

export const userRelationsSchema = z.object({
  academic_information: academicInformationSchema.nullable(),
  college_information: collegeInformationSchema.nullable(),
  achievement_stats: achievementStatsSchema.nullable(),
  quiz_explorer: quizExplorerSchema.nullable(),
});

export type UserRelations = z.infer<typeof userRelationsSchema>;

export const updateUserSchema = z.object({
  avatar: z.nativeEnum(ProfileAvatar).optional(),

  description: z.string().max(1000).optional(),

  timezone: z.string()
    .refine(isValidTimezone, "Invalid timezone")
    .optional(),

  academic_information: academicInformationSchema
    .partial()
    .refine((value) => Object.keys(value).length > 0, "Provide at least one field")
    .optional(),
  college_information: collegeInformationSchema
    .partial()
    .refine((value) => Object.keys(value).length > 0, "Provide at least one field")
    .optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;
