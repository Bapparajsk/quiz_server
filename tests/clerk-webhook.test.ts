import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";
import { test } from "node:test";
import { errorMiddleware } from "../src/middleware/error.middleware.js";

test("rejects Clerk webhook requests without a valid signature", async (t) => {
  const originalSecret = process.env.CLERK_WEBHOOK_SIGNING_SECRET;
  const originalError = console.error;
  process.env.CLERK_WEBHOOK_SIGNING_SECRET =
    `whsec_${Buffer.from("test_webhook_signing_secret_32chars").toString("base64")}`;
  console.error = () => {};

  const { clerkWebhookRouter } = await import(
    "../src/routes/v1/webhook/clerk-webhook.routes.js"
  );
  const app = express();
  app.use("/api/v1/webhooks/clerk", clerkWebhookRouter);
  app.use(errorMiddleware);

  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", resolve);
  });

  t.after(async () => {
    console.error = originalError;
    if (originalSecret === undefined) {
      delete process.env.CLERK_WEBHOOK_SIGNING_SECRET;
    } else {
      process.env.CLERK_WEBHOOK_SIGNING_SECRET = originalSecret;
    }

    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const response = await fetch(
    `http://127.0.0.1:${address.port}/api/v1/webhooks/clerk`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "user.created", data: { id: "user_test" } }),
    },
  );

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), {
    error: "Invalid webhook signature",
  });
});
