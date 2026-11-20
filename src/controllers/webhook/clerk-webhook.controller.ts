import { verifyWebhook } from "@clerk/express/webhooks";
import type { RequestHandler } from "express";
import { prisma } from "../../lib/prisma.js";
import { env } from "../../config/env.js";
import { AppError } from "../../utils/appError.js";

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
            break;
        }
        case "user.deleted":
            await prisma.user.deleteMany({
                where: { clerk_user_id: event.data.id },
            });
            break;
        default:
            res.status(200).json({ received: true, ignored: true });
            return;
    }

    res.status(200).json({ received: true });
};
