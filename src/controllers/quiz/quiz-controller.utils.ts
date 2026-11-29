import { AppError } from "@/utils/appError";
import { getUserByClerkId } from "@/services/user/user-cache.service";

export async function getInternalUserId(clerkUserId: string): Promise<string> {
  const user = await getUserByClerkId(clerkUserId);

  if (!user) {
    throw new AppError("User profile not found", 404);
  }

  return user.id;
}

export function getParam(value: string | string[] | undefined): string {
  if (typeof value !== "string" || !value) {
    throw new AppError("Invalid resource ID", 400);
  }
  return value;
}
