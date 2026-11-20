import { z } from "zod";

export const updateUserSchema = z.object({
  name: z.string().min(2).max(50).optional(),

  avatar: z.string().url().optional(),

  status: z
    .enum(["Excellent", "Good", "Average", "Poor", "Failing"])
    .optional(),

  engineering_roll: z.string().max(20).optional(),

  description: z.string().max(100).optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;