-- AlterTable
ALTER TABLE "UserAchievementStats" ADD COLUMN     "lastActivityDate" DATE,
ADD COLUMN     "longestStreak" INTEGER NOT NULL DEFAULT 0;
