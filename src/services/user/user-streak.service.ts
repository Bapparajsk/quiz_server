import type { Prisma } from "../../../prisma/generated/prisma/client";
import { getLocalDate } from "@/utils/date";

export type UserStreakState = {
  streak: number;
  longestStreak: number;
  lastActivityDate: Date | null;
};

export function calculateCurrentStreak(
  state: UserStreakState,
  currentDate: Date,
): UserStreakState {
  if (!state.lastActivityDate || state.streak === 0) {
    return state;
  }

  const lastActivityDateString = state.lastActivityDate.toISOString().slice(0, 10);
  const currentDateString = currentDate.toISOString().slice(0, 10);
  const elapsedDays =
    (Date.parse(`${currentDateString}T00:00:00Z`) -
      Date.parse(`${lastActivityDateString}T00:00:00Z`)) /
    86_400_000;

  if (elapsedDays >= 2) {
    return {
      ...state,
      streak: 0,
    };
  }

  return state;
}

export function calculateStreakUpdate(
  state: UserStreakState,
  activityDate: Date,
): UserStreakState {
  const activityDateString = activityDate.toISOString().slice(0, 10);
  const lastActivityDateString = state.lastActivityDate?.toISOString().slice(0, 10);

  if (lastActivityDateString === activityDateString) {
    return {
      ...state,
      lastActivityDate: activityDate,
    };
  }

  const previousActivityTime = lastActivityDateString
    ? Date.parse(`${lastActivityDateString}T00:00:00Z`)
    : NaN;
  const activityTime = Date.parse(`${activityDateString}T00:00:00Z`);
  const elapsedDays = (activityTime - previousActivityTime) / 86_400_000;
  const streak = elapsedDays === 1 ? state.streak + 1 : 1;

  return {
    streak,
    longestStreak: Math.max(state.longestStreak, streak),
    lastActivityDate: activityDate,
  };
}

export async function updateUserStreak(
  tx: Prisma.TransactionClient,
  userId: string,
  now: Date = new Date(),
): Promise<void> {
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { timezone: true },
  });
  if (!user) {
    throw new Error(`User ${userId} not found while updating streak`);
  }

  const activityDate = new Date(`${getLocalDate(user.timezone, now)}T00:00:00Z`);
  const stats = await tx.userAchievementStats.upsert({
    where: { user_id: userId },
    create: { user_id: userId },
    update: {},
    select: {
      streak: true,
      longestStreak: true,
      lastActivityDate: true,
    },
  });

  await tx.userAchievementStats.update({
    where: { user_id: userId },
    data: calculateStreakUpdate(stats, activityDate),
  });
}
