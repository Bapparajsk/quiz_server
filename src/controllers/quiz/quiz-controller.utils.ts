import { AppError } from "@/utils/appError";
import { getUserIdByClerkId } from "@/services/user/user-identity.service";

export async function getInternalUserId(clerkUserId: string): Promise<string> {
  const userId = await getUserIdByClerkId(clerkUserId);

  if (!userId) {
    throw new AppError("User profile not found", 404);
  }

  return userId;
}

export function getParam(value: string | string[] | undefined): string {
  if (typeof value !== "string" || !value) {
    throw new AppError("Invalid resource ID", 400);
  }
  return value;
}
