-- CreateTable
CREATE TABLE "Subject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "icon" TEXT,
    "color" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Subject_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "Quiz" ADD COLUMN "subject_id" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Subject_name_key" ON "Subject"("name");
CREATE UNIQUE INDEX "Subject_slug_key" ON "Subject"("slug");
CREATE INDEX "Quiz_subject_id_status_idx" ON "Quiz"("subject_id", "status");

-- AddForeignKey
ALTER TABLE "Quiz" ADD CONSTRAINT "Quiz_subject_id_fkey"
FOREIGN KEY ("subject_id") REFERENCES "Subject"("id")
ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill subjects from the existing quiz subject array.
WITH distinct_subjects AS (
    SELECT DISTINCT btrim(subject_name) AS name
    FROM "Quiz"
    CROSS JOIN LATERAL unnest(COALESCE("subjects", ARRAY[]::TEXT[]))
        AS subject(subject_name)
    WHERE btrim(subject_name) <> ''
)
INSERT INTO "Subject" ("id", "name", "slug", "createdAt", "updatedAt")
SELECT
    'subject_' || substr(md5(name), 1, 24),
    name,
    lower(regexp_replace(name, '[^a-zA-Z0-9]+', '-', 'g'))
        || '-' || substr(md5(name), 1, 8),
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
FROM distinct_subjects
ON CONFLICT ("name") DO NOTHING;

-- Keep existing quizzes safe when they had no subject.
INSERT INTO "Subject" ("id", "name", "slug", "createdAt", "updatedAt")
VALUES (
    'subject_uncategorized',
    'Uncategorized',
    'uncategorized',
    CURRENT_TIMESTAMP,
    CURRENT_TIMESTAMP
)
ON CONFLICT ("name") DO NOTHING;

-- Assign the first non-empty existing subject to each quiz.
WITH first_subject AS (
    SELECT DISTINCT ON (quiz.id)
        quiz.id AS quiz_id,
        btrim(subject_name) AS name
    FROM "Quiz" quiz
    CROSS JOIN LATERAL unnest(COALESCE(quiz."subjects", ARRAY[]::TEXT[]))
        WITH ORDINALITY AS subject(subject_name, ordinality)
    WHERE btrim(subject_name) <> ''
    ORDER BY quiz.id, ordinality
)
UPDATE "Quiz" quiz
SET "subject_id" = subject.id
FROM first_subject
JOIN "Subject" subject ON subject.name = first_subject.name
WHERE quiz.id = first_subject.quiz_id;

-- Assign the fallback subject to quizzes that had no subject.
UPDATE "Quiz"
SET "subject_id" = (
    SELECT "id" FROM "Subject" WHERE "name" = 'Uncategorized'
)
WHERE "subject_id" IS NULL;

-- Remove the legacy array now that every quiz has been assigned a Subject.
ALTER TABLE "Quiz" DROP COLUMN "subjects";
