import type { RequestHandler } from "express";

type StatusStyle = {
    icon: string;
    color: number;
};

function getStatusStyle(statusCode: number): StatusStyle {
    if (statusCode >= 500) return { icon: "❌", color: 31 };
    if (statusCode >= 400) return { icon: "⚠️", color: 33 };
    if (statusCode >= 300) return { icon: "↪️", color: 36 };
    return { icon: "✅", color: 32 };
}

export const requestLogger: RequestHandler = (req, res, next) => {
    const startedAt = process.hrtime.bigint();

    res.once("finish", () => {
        const durationMs = Number(process.hrtime.bigint() - startedAt) / 1_000_000;
        const { icon, color } = getStatusStyle(res.statusCode);
        const entry = `${icon} ${req.method} ${req.path} ${res.statusCode} ${durationMs.toFixed(1)}ms`;
        const colorSupported = Boolean(process.stdout.isTTY) && process.env.NO_COLOR === undefined;

        console.log(colorSupported ? `\u001b[${color}m${entry}\u001b[0m` : entry);
    });

    next();
};
