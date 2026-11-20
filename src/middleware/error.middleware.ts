import type { ErrorRequestHandler } from "express";
import { AppError } from "../utils/appError.js";

export const errorMiddleware: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) {
        next(error);
        return;
    }

    const statusCode = error instanceof AppError ? error.statusCode : 500;
    const message =
        error instanceof AppError && statusCode < 500
            ? error.message
            : "Internal server error";

    if (statusCode >= 500) {
        console.error("Request failed:", error);
    }

    res.status(statusCode).json({ error: message });
};
