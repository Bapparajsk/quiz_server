
import { createServer } from "node:http";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { redis } from "./lib/redis.js";
import { initializeWebSocket } from "./lib/websocket.js";

async function start() {
  await redis.connect();

  const server = createServer(app);
  const webSocketServer = initializeWebSocket(server);

  server.listen(env.PORT, () => {
    console.log(`API listening on http://localhost:${env.PORT}`);
    console.log(`Socket.IO listening on http://localhost:${env.PORT}/ws`);
  });

  const shutdown = async () => {
    webSocketServer.close(async (error) => {
      if (error) {
        console.error("Failed to close Socket.IO server:", error);
      }

      try {
        await redis.quit();
      } catch (redisError) {
        console.error("Failed to close Redis connection:", redisError);
      }
    });
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

start().catch(async (error: unknown) => {
  console.error("Failed to start server:", error);

  if (redis.isOpen) await redis.disconnect();

  process.exit(1);
});
