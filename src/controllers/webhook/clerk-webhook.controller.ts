import { verifyWebhook } from "@clerk/express/webhooks";
import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma.js";
import { env } from "@/config/env.js";
import { AppError } from "@/utils/appError.js";
import { invalidateUserCache, initQuizExplorer } from "@/services/user";

export const handleClerkWebhook: RequestHandler = async (req, res) => {
    if (!env.CLERK_WEBHOOK_SIGNING_SECRET) {
        throw new AppError("Clerk webhook signing secret is not configured", 500);
    }

    let event: Awaited<ReturnType<typeof verifyWebhook>>;

    try {
        event = await verifyWebhook(req, {
            signingSecret: env.CLERK_WEBHOOK_SIGNING_SECRET,
        });
    } catch (error) {
        res.status(400).json({ error: "Invalid webhook signature" });
        return;
    }

    switch (event.type) {
        case "user.created":
        case "user.updated": {
            const user = event.data;
            const unsafeMetadata =
                typeof user.unsafe_metadata === "object" && user.unsafe_metadata !== null
                    ? user.unsafe_metadata
                    : {};
            const timezone =
                typeof unsafeMetadata.timezone === "string"
                    ? unsafeMetadata.timezone
                    : "UTC";
            const emailAddressId =
                typeof user.primary_email_address_id === "string"
                    ? user.primary_email_address_id
                    : null;
            const primaryEmail =
                emailAddressId
                    ? user.email_addresses?.find((item) => item.id === emailAddressId)
                    : user.email_addresses?.[0];
            const email =
                typeof primaryEmail?.email_address === "string"
                    ? primaryEmail.email_address.trim().toLowerCase()
                    : null;
            const name = [user.first_name, user.last_name]
                .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
                .join(" ")
                .trim() || null;

            const existingIdentity = await prisma.clerkIdentity.findUnique({
                where: { clerk_user_id: user.id },
                select: { user_id: true },
            });
            let userProfile = existingIdentity
                ? await prisma.user.findUnique({ where: { id: existingIdentity.user_id } })
                : await prisma.user.findUnique({
                    where: { clerk_user_id: user.id },
                });

            if (!userProfile && email) {
                userProfile = await prisma.user.findUnique({
                    where: { email },
                });
            }

            if (!userProfile) {
                userProfile = await prisma.user.create({
                    data: {
                        clerk_user_id: user.id,
                        email,
                        name,
                        timezone,
                    },
                });
            } else {
                userProfile = await prisma.user.update({
                    where: { id: userProfile.id },
                    data: {
                        email: userProfile.email ?? email,
                        name: userProfile.name ?? name,
                        timezone: userProfile.timezone === "UTC" ? timezone : userProfile.timezone,
                    },
                });
            }

            await prisma.clerkIdentity.upsert({
                where: { clerk_user_id: user.id },
                create: {
                    clerk_user_id: user.id,
                    user_id: userProfile.id,
                },
                update: {
                    user_id: userProfile.id,
                },
            });
            await initQuizExplorer(userProfile.id);
            await Promise.all([
                invalidateUserCache(user.id),
                invalidateUserCache(userProfile.clerk_user_id),
            ]);
            break;
        }
        case "user.deleted": {
            const clerkUserId = event.data.id;
            if (!clerkUserId) {
                res.status(200).json({ received: true, ignored: true });
                return;
            }

            const identity = await prisma.clerkIdentity.findUnique({
                where: { clerk_user_id: clerkUserId },
                select: { user_id: true },
            });
            await prisma.clerkIdentity.deleteMany({
                where: { clerk_user_id: clerkUserId },
            });

            if (identity) {
                const canonicalUser = await prisma.user.findUnique({
                    where: { id: identity.user_id },
                    select: { id: true, clerk_user_id: true },
                });
                if (canonicalUser?.clerk_user_id === clerkUserId) {
                    const remainingIdentity = await prisma.clerkIdentity.findFirst({
                        where: { user_id: canonicalUser.id },
                        select: { clerk_user_id: true },
                    });
                    if (!remainingIdentity) {
                        await prisma.user.delete({
                            where: { id: canonicalUser.id },
                        });
                    } else {
                        await prisma.user.update({
                            where: { id: canonicalUser.id },
                            data: { clerk_user_id: remainingIdentity.clerk_user_id },
                        });
                    }
                }
            } else {
                await prisma.user.deleteMany({
                    where: { clerk_user_id: clerkUserId },
                });
            }
            await invalidateUserCache(clerkUserId);
            break;
        }
        default:
            res.status(200).json({ received: true, ignored: true });
            return;
    }

    res.status(200).json({ received: true });
};
