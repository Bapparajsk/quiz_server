import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import { io as createSocketClient } from "socket.io-client";
import { initializeWebSocket } from "../src/lib/websocket.js";

test("echoes events sent by clients", async (t) => {
  const httpServer = createServer();
  const socketServer = initializeWebSocket(httpServer);

  await new Promise<void>((resolve) => {
    httpServer.listen(0, "127.0.0.1", resolve);
  });

  const address = httpServer.address();
  assert.ok(address && typeof address !== "string");

  const client = createSocketClient(`http://127.0.0.1:${address.port}`, {
    path: "/ws",
    transports: ["websocket"],
    reconnection: false,
    timeout: 3000,
  });

  t.after(async () => {
    client.disconnect();
    await new Promise<void>((resolve) => {
      socketServer.close(() => resolve());
    });
  });

  await new Promise<void>((resolve, reject) => {
    client.on("connect", resolve);
    client.on("connect_error", reject);
  });

  const expected = { message: "hello" };
  const echo = new Promise<unknown>((resolve, reject) => {
    const timeout = setTimeout(() => {
      client.off("echo", onEcho);
      reject(new Error("Timed out waiting for echo event"));
    }, 3000);

    const onEcho = (data: unknown) => {
      clearTimeout(timeout);
      client.off("echo", onEcho);
      resolve(data);
    };

    client.on("echo", onEcho);
  });

  client.emit("echo", expected);

  assert.deepEqual(await echo, expected);
});
