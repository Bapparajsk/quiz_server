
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

        const entry = [
            icon,
            req.method,
            req.originalUrl,
            res.statusCode,
            `${durationMs.toFixed(2)}ms`,
        ].join(" ");

        const colorSupported = Boolean(process.stdout.isTTY) && process.env.NO_COLOR === undefined;

        console.log( colorSupported ? `\u001b[${color}m${entry}\u001b[0m` : entry );
    });

    res.once("close", () => {
        if (!res.writableFinished) {
            const durationMs =
                Number(process.hrtime.bigint() - startedAt) / 1_000_000;

            console.warn(
                `⚡ ${req.method} ${req.originalUrl} - Connection closed before response finished (${durationMs.toFixed(2)}ms)`
            );
        }
    });

    next();
};
