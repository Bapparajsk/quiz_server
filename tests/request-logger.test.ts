import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { test } from "node:test";
import { requestLogger } from "../src/middleware/request-logger.middleware.js";

test("logs request status with an icon without exposing query strings", async (t) => {
  const app = express();
  const entries: string[] = [];
  const originalLog = console.log;

  console.log = (...args: unknown[]) => {
    entries.push(args.map(String).join(" "));
  };

  app.use(requestLogger);
  app.get("/ok", (_req, res) => res.status(201).end());
  app.get("/missing", (_req, res) => res.status(404).end());

  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(async () => {
    console.log = originalLog;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  await fetch(`${baseUrl}/ok?token=secret`);
  await fetch(`${baseUrl}/missing`);

  assert.equal(entries.length, 2);
  assert.ok(entries[0]);
  assert.match(entries[0], /✅ GET \/ok 201 \d+\.\d+ms/);
  assert.doesNotMatch(entries[0], /secret/);
  assert.ok(entries[1]);
  assert.match(entries[1], /⚠️ GET \/missing 404 \d+\.\d+ms/);
});
