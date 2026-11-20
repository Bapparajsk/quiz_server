import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/utils/appError";
import type { UpdateUserInput } from "@/zod/user";

export const updateMe: RequestHandler = async (req, res) => {
    const data: UpdateUserInput = req.body;

    if (Object.keys(data).length === 0) {
        throw new AppError("Provide at least one field to update", 400);
    }

    const { count } = await prisma.user.updateMany({
        where: { clerk_user_id: req.userId },
        data,
    });

    if (count === 0) {
        throw new AppError("User profile not found", 404);
    }

    // TODO: Decide whether profile changes should also update Clerk.
    return res.json({ updated: true });
};
