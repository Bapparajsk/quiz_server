import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { test } from "node:test";

test("auth bypass continues once", async (t) => {
  const originalArgv = process.argv;
  process.argv = [process.argv[0] ?? "node", process.argv[1] ?? "test", "--skip-auth"];
  const { authMiddleware } = await import("@/middleware/auth.middleware.js");

  const app = express();
  app.use(authMiddleware);
  app.get("/", (_req, res) => res.json({ status: "ready" }));

  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(async () => {
    process.argv = originalArgv;
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const rootResponse = await fetch(`${baseUrl}/`);
  assert.equal(rootResponse.status, 200);
  assert.deepEqual(await rootResponse.json(), { status: "ready" });
});
