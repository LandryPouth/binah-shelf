-- Story 12-05: the register of billed characters and the owner's switch of machine translation.
-- CreateTable
CREATE TABLE "TranslationUsage" (
    "day" DATE NOT NULL,
    "authorKey" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "billedCharacters" INTEGER NOT NULL DEFAULT 0,
    "calls" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "TranslationUsage_pkey" PRIMARY KEY ("day","authorKey","provider")
);

-- CreateTable
CREATE TABLE "TranslationSwitch" (
    "id" UUID NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "changedAt" TIMESTAMP(3),
    "changedById" UUID,

    CONSTRAINT "TranslationSwitch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TranslationUsage_day_idx" ON "TranslationUsage"("day");


-- Counts are never negative; an author key is a shop or `unknown`, never a text.
ALTER TABLE "TranslationUsage" ADD CONSTRAINT "TranslationUsage_counts_non_negative" CHECK ("billedCharacters" >= 0 AND "calls" >= 0 AND "failures" >= 0 AND "failures" <= "calls");
ALTER TABLE "TranslationUsage" ADD CONSTRAINT "TranslationUsage_author_key" CHECK ("authorKey" = 'unknown' OR "authorKey" ~ '^store:[0-9a-f-]{36}$');

-- One switch, off until the owner turns it on (owner, 2026-12-11).
ALTER TABLE "TranslationSwitch" ADD CONSTRAINT "TranslationSwitch_single_row" CHECK ("id" = 'c0ffee00-1205-4000-8000-000000000001');
INSERT INTO "TranslationSwitch" ("id", "enabled") VALUES ('c0ffee00-1205-4000-8000-000000000001', false);
