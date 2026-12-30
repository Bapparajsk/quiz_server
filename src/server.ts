import { createServer } from "node:http";
import { app } from "@/app.js";
import { env } from "@/config/env.js";
import { redis } from "@/lib/redis.js";
import { closeQueue, queueWorker } from "@/lib/queue.js";
import { initializeWebSocket } from "@/lib/websocket.js";
import { devConfig } from "@/config/dev.js";
import "@/services/quiz/quiz-attempt-job.service.js";
import { prisma } from "./lib/prisma";

async function start() {
  await prisma.$connect();
  await prisma.$queryRaw`SELECT 1`;

  await redis.connect();
  await queueWorker.waitUntilReady();

  const server = createServer(app);
  const io = initializeWebSocket(server);

  server.listen(env.PORT, () => {
    console.log(`🚀 API listening on http://localhost:${env.PORT}`);
    console.log(`🔌 Socket.IO listening on /ws`);
    console.log(`🟢 Redis connected`);
    console.log(`📬 BullMQ worker ready`);
    console.log(
      `Authentication : ${devConfig.skipAuth ? "SKIPPED (DEV)" : "ENABLED"}`,
    );
  });

  let isShuttingDown = false;

  const shutdown = async (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log(`\n⏳ Received ${signal}. Shutting down...`);

    try {
      // Close Socket.IO and its underlying HTTP server
      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });

      console.log("🔌 Socket.IO closed");

      // Close Redis safely
      if (redis.status === "ready") {
        await redis.quit();
      } else if (redis.status !== "end" && redis.status !== "close") {
        redis.disconnect();
      }

      console.log("🔴 Redis disconnected");

      await closeQueue();
      console.log("📬 BullMQ queue closed");

      const uptime = process.uptime();
      const cpu = process.cpuUsage();

      const systemInfo = [
        "========== PROCESS METRICS ==========",
        `Uptime      : ${(uptime / 60).toFixed(2)} minutes`,
        `CPU User    : ${(cpu.user / 1000).toFixed(2)} ms`,
        `CPU System  : ${(cpu.system / 1000).toFixed(2)} ms`,
        "=====================================",
      ];

      console.log(systemInfo.join("\n"));

      console.log("✅ Server shutdown complete");
    } catch (error) {
      console.error("❌ Shutdown error:", error);
      process.exitCode = 1;
    }
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

start().catch(async (error: unknown) => {
  console.error("Failed to start server:", error);

  await closeQueue();

  if (redis.status !== "end" && redis.status !== "close") {
    redis.disconnect();
  }

  process.exitCode = 1;
});
