import { Router } from "express";
import { validateBody } from "@/middleware";
import { createSubject, deleteSubject } from "@/controllers/admin";
import { createSubjectSchema } from "@/zod/subject";
import { asyncHandler } from "@/utils/asyncHandler";

export const adminRouter = Router();

adminRouter.post(
  "/subjects",
  validateBody(createSubjectSchema),
  asyncHandler(createSubject),
);
adminRouter.delete("/subjects/:id", asyncHandler(deleteSubject));
