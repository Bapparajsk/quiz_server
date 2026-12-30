import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";

type CacheValue = unknown;

const listVersions = new Map<
  "public" | "mine",
  { value: number; expiresAt: number }
>();

const LIST_VERSION_CACHE_MS = 5_000;

async function getOrNull(key: string): Promise<CacheValue | null> {
  if (redis.status !== "ready") return null;

  try {
    const value = await redis.get(key);
    return value === null ? null : JSON.parse(value) as CacheValue;
  } catch (error) {
    console.error("Quiz cache read failed:", error);
    return null;
  }
}

async function set(key: string, value: CacheValue, EX?: number | undefined): Promise<void> {
  if (redis.status !== "ready") return;

  try {
    await redis.set(
      key,
      JSON.stringify(value),
      "EX",
      EX ?? redisConfig.QUIZ_CACHE_TTL_SECONDS,
    );
  } catch (error) {
    console.error("Quiz cache write failed:", error);
  }
}

async function getListVersion(namespace: "public" | "mine"): Promise<number> {
  if (redis.status !== "ready") return 1;

  const now = Date.now();
  const local = listVersions.get(namespace);
  if (local && local.expiresAt > now) return local.value;

  try {
    const version = await redis.get(`quiz:${namespace}:list:version`);
    const value = version ? Number(version) : 1;
    listVersions.set(namespace, {
      value,
      expiresAt: now + LIST_VERSION_CACHE_MS,
    });
    return value;
  } catch {
    return 1;
  }
}

export async function getPublicQuizList(
  ownerId: string,
  limit: number,
  cursor?: string,
  subjectId?: string,
  difficulty?: string,
  completion?: boolean,
): Promise<unknown | null> {
  const version = await getListVersion("public");
  const subjectKey = subjectId ?? "all";
  const difficultyKey = difficulty ?? "all";
  const completionKey = completion === undefined ? "all" : completion ? "completed" : "uncompleted";
  return getOrNull(`quiz:public:list:v${version}:${ownerId}:${subjectKey}:${difficultyKey}:${completionKey}:${limit}:${cursor ?? "first"}`);
}

export async function setPublicQuizList(
  ownerId: string,
  limit: number,
  cursor: string | undefined,
  value: unknown,
  subjectId?: string,
  difficulty?: string,
  completion?: boolean,
): Promise<void> {
  const version = await getListVersion("public");
  const subjectKey = subjectId ?? "all";
  const difficultyKey = difficulty ?? "all";
  const completionKey = completion === undefined ? "all" : completion ? "completed" : "uncompleted";
  await set(`quiz:public:list:v${version}:${ownerId}:${subjectKey}:${difficultyKey}:${completionKey}:${limit}:${cursor ?? "first"}`, value);
}

export async function getMineQuizList(
  ownerId: string,
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED" | undefined,
  limit: number,
  cursor?: string,
): Promise<unknown | null> {
  const version = await getListVersion("mine");
  const statusKey = status ?? "all";
  return getOrNull(`quiz:mine:list:v${version}:${ownerId}:${statusKey}:${limit}:${cursor ?? "first"}`);
}

export async function setMineQuizList(
  ownerId: string,
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED" | undefined,
  limit: number,
  cursor: string | undefined,
  value: unknown,
): Promise<void> {
  const version = await getListVersion("mine");
  const statusKey = status ?? "all";
  await set(`quiz:mine:list:v${version}:${ownerId}:${statusKey}:${limit}:${cursor ?? "first"}`, value);
}

export async function getPublicQuizDetail(id: string): Promise<unknown | null> {
  return getOrNull(`quiz:public:detail:${id}`);
}

export async function setPublicQuizDetail(id: string, value: unknown, EX?: number): Promise<void> {
  await set(`quiz:public:detail:${id}`, value, EX);
}

export async function getMineQuizDetail(ownerId: string, id: string): Promise<unknown | null> {
  return getOrNull(`quiz:mine:detail:${ownerId}:${id}`);
}

export async function setMineQuizDetail(ownerId: string, id: string, value: unknown): Promise<void> {
  await set(`quiz:mine:detail:${ownerId}:${id}`, value);
}

export async function invalidateQuizCache(id: string, ownerId?: string): Promise<void> {
  if (redis.status !== "ready") return;

  try {
    await redis.multi()
      .del(
        `quiz:public:detail:${id}`,
        ...(ownerId ? [`quiz:mine:detail:${ownerId}:${id}`] : []),
      )
      .incr("quiz:public:list:version")
      .incr("quiz:mine:list:version")
      .exec();
    listVersions.delete("public");
    listVersions.delete("mine");
  } catch (error) {
    console.error("Quiz cache invalidation failed:", error);
  }
}
