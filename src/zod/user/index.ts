import { z } from "zod";
import { ProfileAvatar } from "../../../prisma/generated/prisma/enums";

export const updateUserSchema = z.object({
  avatar: z.nativeEnum(ProfileAvatar).optional(),

  status: z
    .enum(["Excellent", "Good", "Average", "Poor", "Failing"])
    .optional(),

  engineering_roll: z.string().max(20).optional(),

  description: z.string().max(100).optional(),
});

export type UpdateUserInput = z.infer<typeof updateUserSchema>;