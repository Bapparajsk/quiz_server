import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { test } from "node:test";
import { errorMiddleware } from "../src/middleware/error.middleware.js";
import { routes } from "../src/routes/index.js";

test("keeps the legacy me route as an alias of the versioned route", async (t) => {
  const app = express();
  app.use(routes);
  app.use(errorMiddleware);

  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const versionedResponse = await fetch(`${baseUrl}/api/v1/me`);
  const legacyResponse = await fetch(`${baseUrl}/api/me`);

  assert.equal(versionedResponse.status, legacyResponse.status);
  assert.deepEqual(await versionedResponse.json(), await legacyResponse.json());
});
