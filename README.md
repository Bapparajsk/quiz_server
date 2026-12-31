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

Set `DATABASE_URL`, `REDIS_URL`, `CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY`, and `CLERK_WEBHOOK_SIGNING_SECRET` in `.env` before starting the server. The server validates its environment at startup.

BullMQ uses `REDIS_URL` for a separate queue connection. Register a job handler with `registerQueueHandler` and enqueue work with `enqueueJob` from `src/lib/queue.ts`. The worker automatically processes registered jobs and closes during server shutdown.

## Endpoints

- `GET /` — API status (requires a Clerk session token as a bearer token)
- `GET /health` — checks PostgreSQL and Redis (requires a Clerk session token as a bearer token)
- `GET /api/v1/me` — returns the authenticated Clerk user ID
- `GET /api/v1/me/weekly-activity` — returns completed quiz plays for the current UTC day and the six preceding days
- `GET /api/v1/me/subject-progress` — returns up to five subjects with subject metadata, completed quiz counts, and progress percentages
- `GET /api/v1/me/achievement-stats` — returns the authenticated user's achievement, streak, rank, and activity stats
- `GET /api/v1/me/quiz-history` — returns completed quiz attempts using cursor-based pagination; each attempt includes `isFirstAttempt`
- `GET /api/v1/me/subjects` — returns all subjects ordered by name
- `POST /api/v1/admin/subjects` — creates a subject from a name, slug, and optional icon/color metadata
- `DELETE /api/v1/admin/subjects/:id` — deletes a subject that has no associated quizzes
- `POST /api/v1/admin/quizzes` — creates an admin-owned quiz
- `PATCH /api/v1/admin/quizzes/:id` — updates an admin-owned quiz
- `POST /api/v1/admin/quizzes/:id/publish` — publishes an admin-owned quiz
- `POST /api/v1/admin/quizzes/:id/archive` — archives an admin-owned quiz
- `DELETE /api/v1/admin/quizzes/:id` — deletes an admin-owned draft quiz
- `GET /api/me` — backward-compatible alias for `/api/v1/me`
- `POST /api/v1/webhooks/clerk` — syncs Clerk user create, update, and delete events
- Socket.IO — connect to `http://localhost:3000` with `path: "/ws"`; clients can emit `echo` and listen for the echoed `echo` event

Clerk middleware is registered in `src/app.ts`, and `src/middleware/auth.middleware.ts` rejects unauthenticated REST requests with `401 Unauthorized` before they reach route handlers. The authenticated Clerk ID is available as `req.userId`. Use `validateBody(schema)` from `src/middleware/validate.ts` to validate JSON request bodies with Zod.

Admin routes also use `src/middleware/admin.middleware.ts`, which reads the Clerk user's private metadata and returns `403 Forbidden` unless `privateMetadata.admin` is `"superadmin"`.

REST paths are registered in `src/routes/index.ts`; versioned endpoints live under `src/routes/v1/`, and route modules connect paths to endpoint logic in `src/controllers/`. New API endpoints should be added under `/api/v1`. Define Zod schemas for routes that accept input, then validate them with `validateBody(schema)` from `src/middleware/validate.ts`. Current REST endpoints are GET-only and do not need input schemas.

`GET /api/v1/me` caches the local user profile in Redis for five minutes. Profile updates and Clerk user webhooks invalidate that cache.

Express compresses eligible responses when the client supports compression (for example, by sending `Accept-Encoding: gzip`).

Wrap asynchronous controller handlers with `asyncHandler` from `src/utils/asyncHandler.ts` to forward rejected promises to Express error handling.

Throw `AppError` from `src/utils/appError.ts` to return a specific 4xx response. Unexpected errors are logged and return `500 Internal server error` without exposing internal details.

Configure the Clerk webhook endpoint with the URL `/api/v1/webhooks/clerk` and subscribe only to `user.created`, `user.updated`, and `user.deleted`. Copy that endpoint's signing secret into `CLERK_WEBHOOK_SIGNING_SECRET`. The webhook route verifies Clerk's signature and is mounted before JSON parsing and user-session authentication.

When a password account and a social provider use the same verified email, the webhook stores both Clerk IDs as identities of one local user profile. This prevents separate quiz data and profile records when switching between sign-in methods. Enable account linking in Clerk for a fully unified Clerk login experience; the server alias handles Clerk accounts that may already exist separately.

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
