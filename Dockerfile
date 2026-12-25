FROM node:22-alpine AS deps

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

FROM deps AS builder

ARG DATABASE_URL=postgresql://quizflow:quizflow_secret@postgres:5432/quizflow
ENV DATABASE_URL=$DATABASE_URL

COPY tsconfig.json prisma7.config.ts ./
COPY src ./src
COPY prisma ./prisma
COPY types ./types

RUN npm run db:generate && npm run build

FROM node:22-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production

COPY package.json package-lock.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/prisma/generated ./dist/prisma/generated
COPY prisma7.config.ts ./

EXPOSE 8000

CMD ["node_modules/.bin/tsx", "dist/src/server.js"]
