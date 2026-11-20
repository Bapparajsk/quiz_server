import type { RequestHandler } from "express";
import { AppError } from "../utils/appError.js";

export const getMe: RequestHandler = async (_req, _res) => {
    return _res.json({
        body: {
            name: "Bappa"
        }
    })
};
