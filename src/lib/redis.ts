import Redis, { type RedisOptions } from "ioredis";
import { env } from "@/config/env.js";

export function createRedisConnection(options: RedisOptions = {}): Redis {
    return new Redis(env.REDIS_URL, options);
}

export const redis = createRedisConnection({ lazyConnect: true });

redis.on("error", (error) => console.error("🚫 Redis client error:", error));
