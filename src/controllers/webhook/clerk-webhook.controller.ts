import { verifyWebhook } from "@clerk/express/webhooks";
import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma.js";
import { env } from "@/config/env.js";
import { AppError } from "@/utils/appError.js";
import { invalidateUserCache } from "@/services/user-cache.service.js";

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
        console.error("Clerk webhook verification failed:", error);
        res.status(400).json({ error: "Invalid webhook signature" });
        return;
    }

    console.log(event)

    switch (event.type) {
        case "user.created":
        case "user.updated": {
            const user = event.data;
            const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.id;

            await prisma.user.upsert({
                where: { clerk_user_id: user.id },
                create: {
                    clerk_user_id: user.id,
                    name,
                },
                update: {
                    name,
                },
            });
            await invalidateUserCache(user.id);
            break;
        }
        case "user.deleted": {
            const clerkUserId = event.data.id;
            if (!clerkUserId) {
                res.status(200).json({ received: true, ignored: true });
                return;
            }

            await prisma.user.deleteMany({
                where: { clerk_user_id: clerkUserId },
            });
            await invalidateUserCache(clerkUserId);
            break;
        }
        default:
            res.status(200).json({ received: true, ignored: true });
            return;
    }

    res.status(200).json({ received: true });
};
