import { z } from "zod";

export const createSubjectSchema = z.object({
  name: z.string().trim().min(1).max(100),
  slug: z.string().trim().min(1).max(100).regex(
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
    "Slug must contain lowercase letters, numbers, and hyphens",
  ),
  icon: z.string().trim().max(100).nullable().optional(),
  color: z.string().trim().max(100).nullable().optional(),
}).strict();

export type CreateSubjectInput = z.infer<typeof createSubjectSchema>;
