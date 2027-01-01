import type { RequestHandler } from "express";
import { getTopUsersByXP as getTopUsers } from "@/services/user";

export const getTopUsersByXP: RequestHandler = async (_req, res) => {
    const users = await getTopUsers();
    res.json({ users });
};
