import {
    Queue,
    Worker,
    type Job,
    type JobsOptions,
} from "bullmq";
import { redisConfig } from "@/config/redis.js";
import { createRedisConnection } from "@/lib/redis.js";

type QueueHandler = (data: unknown) => Promise<void> | void;

const handlers = new Map<string, QueueHandler>();

function createQueueConnection() {
    return createRedisConnection({
        maxRetriesPerRequest: null,
    });
}

export const queue = new Queue(redisConfig.BULLMQ_QUEUE_NAME, {
    connection: createQueueConnection(),
});

export const queueWorker = new Worker(
    redisConfig.BULLMQ_QUEUE_NAME,
    async (job: Job) => {
        const handler = handlers.get(job.name);

        if (!handler) {
            throw new Error(`No handler registered for queue job "${job.name}"`);
        }

        await handler(job.data);
    },
    {
        connection: createQueueConnection(),
    },
);

queue.on("error", (error) => {
    console.error("🚫 BullMQ queue error:", error);
});

queueWorker.on("completed", (job) => {
    console.log(`✅ BullMQ job ${job?.name} completed`)
})

queueWorker.on("error", (error) => {
    console.error("🚫 BullMQ worker error:", error);
});

queueWorker.on("failed", (job, error) => {
    console.error(`🚫 BullMQ job "${job?.name ?? "unknown"}" failed:`, error);
});

export function registerQueueHandler<T>(
    name: string,
    handler: (data: T) => Promise<void> | void,
) {
    handlers.set(name, (data) => handler(data as T));
}

export function enqueueJob<T>(
    name: string,
    data: T,
    options?: JobsOptions,
) {
    return queue.add(name, data, options);
}

export function removeJob(jobId: string) {
    return queue.remove(jobId);
}

export async function closeQueue() {
    try {
        await queueWorker.close();
    } finally {
        await queue.close();
    }
}
