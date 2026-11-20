import type { RequestHandler } from "express";
import { AppError } from "../utils/appError.js";

export const getMe: RequestHandler = async (_req, _res) => {
    throw new AppError("your are right, but developer fail coding 🤪", 400);
};
