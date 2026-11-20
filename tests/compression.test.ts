import assert from "node:assert/strict";
import { request as httpRequest, createServer } from "node:http";
import { gunzipSync } from "node:zlib";
import compression from "compression";
import express from "express";
import { test } from "node:test";

test("compresses eligible responses when the client accepts gzip", async (t) => {
  const app = express();
  app.use(compression());
  app.get("/", (_req, res) => {
    res.json({ payload: "compressible response ".repeat(200) });
  });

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

  const response = await new Promise<{
    statusCode: number | undefined;
    encoding: string | undefined;
    body: Buffer;
  }>((resolve, reject) => {
    const request = httpRequest(
      `http://127.0.0.1:${address.port}/`,
      { headers: { "Accept-Encoding": "gzip" } },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            statusCode: res.statusCode,
            encoding: res.headers["content-encoding"],
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    request.on("error", reject);
    request.end();
  });

  assert.equal(response.statusCode, 200);
  assert.equal(response.encoding, "gzip");
  assert.deepEqual(JSON.parse(gunzipSync(response.body).toString()), {
    payload: "compressible response ".repeat(200),
  });
});
