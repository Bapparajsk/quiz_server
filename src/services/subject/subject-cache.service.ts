import { redis } from "@/lib/redis";
import { redisConfig } from "@/config/redis";

export type SubjectCacheItem = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  color: string | null;
};

export const SUBJECTS_CACHE_KEY = "subjects:list";

export async function getSubjectsCache(): Promise<SubjectCacheItem[] | null> {
  if (redis.status !== "ready") return null;

  try {
    const cached = await redis.get(SUBJECTS_CACHE_KEY);
    return cached === null
      ? null
      : JSON.parse(cached) as SubjectCacheItem[];
  } catch (error) {
    console.error("Subjects cache read failed:", error);
    return null;
  }
}

export async function setSubjectsCache(
  subjects: SubjectCacheItem[],
): Promise<void> {
  if (redis.status !== "ready") return;

  try {
    await redis.set(
      SUBJECTS_CACHE_KEY,
      JSON.stringify(subjects),
      "EX",
      redisConfig.SUBJECTS_CACHE_TTL_SECONDS,
    );
  } catch (error) {
    console.error("Subjects cache write failed:", error);
  }
}

export async function invalidateSubjectsCache(): Promise<void> {
  if (redis.status !== "ready") return;

  try {
    await redis.del(SUBJECTS_CACHE_KEY);
  } catch (error) {
    console.error("Subjects cache invalidation failed:", error);
  }
}
