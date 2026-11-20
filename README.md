# Quiz Server

TypeScript Express REST API and WebSocket server with Clerk authentication, PostgreSQL, Redis, and Zod.

## Requirements

- Node.js 20+
- PostgreSQL and Redis (start with `docker compose up -d`)
- A Clerk application with its publishable and secret keys

## Get started

```sh
cp .env.example .env
npm install
npm run dev
```

Set `DATABASE_URL`, `REDIS_URL`, `CLERK_PUBLISHABLE_KEY`, and `CLERK_SECRET_KEY` in `.env` before starting the server. The server validates its environment at startup.

## Endpoints

- `GET /` — API status (requires a Clerk session token as a bearer token)
- `GET /health` — checks PostgreSQL and Redis (requires a Clerk session token as a bearer token)
- `GET /api/me` — returns the authenticated Clerk user ID
- Socket.IO — connect to `http://localhost:3000` with `path: "/ws"`; clients can emit `echo` and listen for the echoed `echo` event

Clerk middleware is registered in `src/app.ts`, and `src/middleware/auth.middleware.ts` rejects unauthenticated REST requests with `401 Unauthorized` before they reach route handlers. The authenticated Clerk ID is available as `req.userId`. Use `validateBody(schema)` from `src/middleware/validate.ts` to validate JSON request bodies with Zod.

Wrap asynchronous route handlers with `asyncHandler` from `src/utils/asyncHandler.ts` to forward rejected promises to Express error handling.

Throw `AppError` from `src/utils/appError.ts` to return a specific 4xx response. Unexpected errors are logged and return `500 Internal server error` without exposing internal details.

Run the WebSocket integration test with `npm test`.

```ts
import { io } from "socket.io-client";

const socket = io("http://localhost:3000", { path: "/ws" });
socket.on("echo", (data) => console.log(data));
socket.emit("echo", { message: "hello" });
```

## Useful commands

```sh
npm run dev          # development server with reload
npm run build        # compile to dist/
npm start            # run compiled server
npm run typecheck    # check TypeScript types
npm test             # run tests
```
