import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { devConfig } from "@/config/dev";

export const getMe: RequestHandler = async (_req, res) => {
    const user = await prisma.user.findUnique({
        where: { clerk_user_id: _req.userId }
    });

    await prisma.user.update({
        where: { clerk_user_id: devConfig.userId },
        data: {
            avatar: "rabbit"
        }
    })

    return res.json(user);
};
