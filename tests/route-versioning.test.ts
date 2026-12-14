import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { test } from "node:test";
import { errorMiddleware } from "@/middleware/error.middleware.js";
import { routes } from "@/routes/index.js";

test("exposes the me route under v1 only", async (t) => {
  const app = express();
  app.use(express.json());
  app.use(routes);
  app.use(errorMiddleware);

  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  test("exposes admin subject creation under v1 only", async (t) => {
    const app = express();
    app.use(express.json());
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

    const request = {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    };
    const versionedResponse = await fetch(`${baseUrl}/api/v1/admin/subjects`, request);
    const legacyResponse = await fetch(`${baseUrl}/api/admin/subjects`, request);
    const adminQuizResponse = await fetch(`${baseUrl}/api/v1/admin/quizzes`, request);
    const userQuizResponse = await fetch(`${baseUrl}/api/v1/quizzes`, request);

    assert.equal(versionedResponse.status, 401);
    assert.equal(legacyResponse.status, 404);
    assert.equal(adminQuizResponse.status, 401);
    assert.equal(userQuizResponse.status, 404);
  });

  t.after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}`;

  const request = {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({}),
  };
  const versionedResponse = await fetch(`${baseUrl}/api/v1/me/update`, request);
  const legacyResponse = await fetch(`${baseUrl}/api/me/update`, request);

  assert.equal(versionedResponse.status, 400);
  assert.equal(legacyResponse.status, 404);
});
