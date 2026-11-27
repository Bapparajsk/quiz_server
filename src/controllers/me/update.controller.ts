import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/utils/appError";
import type { UpdateUserInput } from "@/zod/user";
import { invalidateUserCache, } from "@/services/user";

export const updateMe: RequestHandler = async (req, res) => {
    const data: UpdateUserInput = req.body;

    if (Object.keys(data).length === 0) {
        throw new AppError("Provide at least one field to update", 400);
    }

    await prisma.$transaction(async (tx) => {
        const user = await tx.user.findUnique({
            where: { clerk_user_id: req.userId },
            select: { id: true },
        });

        if (!user) {
            throw new AppError("User profile not found", 404);
        }

        const {
            academic_information,
            college_information,
            ...userFields
        } = data;

        if (Object.keys(userFields).length > 0) {
            await tx.user.update({
                where: { clerk_user_id: req.userId },
                data: userFields,
            });
        }

        if (academic_information) {
            await tx.academicInformation.upsert({
                where: {
                    user_id: user.id,
                },
                update: academic_information,
                create: {
                    user_id: user.id,
                    ...academic_information,
                },
            });
        }

        if (college_information) {
            const { college_name, location } = college_information;

            await tx.collegeInformation.upsert({
                where: { user_id: user.id },
                update: college_information,
                create: {
                    user_id: user.id,
                    college_name: college_name!,
                    location: location!,
                    principal_name: college_information.principal_name,
                    logo_url: college_information.logo_url,
                    website: college_information.website,
                },
            });
        }

    });

    await invalidateUserCache(req.userId)

    return res.json({updated: true});
};
