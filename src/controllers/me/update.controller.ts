import type { RequestHandler } from "express";
import { prisma } from "@/lib/prisma";
import { filterObject, isEmptyObject } from "@/utils/filterObject";
import { AppError } from "@/utils/appError";

export const updateMe: RequestHandler = async (req, res) => {

    const data = filterObject(req.body);

    if(isEmptyObject(data) ) {
        throw new AppError("Can not Empty data set", 401);
    }

    await prisma.user.update({
        where: { clerk_user_id: req.userId },
        data
    })

    // todo update clerk user data

    return res.json({
        updated: true
    })
};
