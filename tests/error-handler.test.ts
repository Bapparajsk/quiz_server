import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { test } from "node:test";
import { errorMiddleware } from "../src/middleware/error.middleware.js";
import { AppError } from "../src/utils/appError.js";
import { asyncHandler } from "../src/utils/asyncHandler.js";

test("returns custom errors and hides unexpected error details", async (t) => {
  const app = express();
  app.get(
    "/custom",
    asyncHandler(async () => {
      throw new AppError("Invalid request", 400);
    }),
  );
  app.get(
    "/unexpected",
    asyncHandler(async () => {
      throw new Error("sensitive internal detail");
    }),
  );
  app.get(
    "/synchronous",
    asyncHandler(() => {
      throw new AppError("Invalid input", 422);
    }),
  );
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

  const customResponse = await fetch(`${baseUrl}/custom`);
  assert.equal(customResponse.status, 400);
  assert.deepEqual(await customResponse.json(), { error: "Invalid request" });

  const synchronousResponse = await fetch(`${baseUrl}/synchronous`);
  assert.equal(synchronousResponse.status, 422);
  assert.deepEqual(await synchronousResponse.json(), { error: "Invalid input" });

  const unexpectedResponse = await fetch(`${baseUrl}/unexpected`);
  assert.equal(unexpectedResponse.status, 500);
  assert.deepEqual(await unexpectedResponse.json(), {
    error: "Internal server error",
  });
});
