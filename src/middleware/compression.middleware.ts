
import compression from "compression";

export const compressionMiddleware = compression({
    level: 6,
    threshold: 1024,
    memLevel: 8,
    chunkSize: 16 * 1024,

    filter: (req, res) => {
        // Allow manual opt-out
        if (req.headers["x-no-compression"]) {
            return false;
        }

        // Skip Server-Sent Events
        if (req.headers.accept?.includes("text/event-stream")) {
            return false;
        }

        return compression.filter(req, res);
    },
});
