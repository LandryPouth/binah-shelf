-- Story 12-04: the language a copy's description is written in, and the memory of machine translations.
-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "descriptionLang" "Locale";

-- CreateTable
CREATE TABLE "TranslationMemory" (
    "key" TEXT NOT NULL,
    "targetLang" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "detectedSourceLang" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "billedCharacters" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TranslationMemory_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "TranslationMemory_lastUsedAt_idx" ON "TranslationMemory"("lastUsedAt");


-- A description's language goes with a description: none without one.
ALTER TABLE "Listing" ADD CONSTRAINT "Listing_descriptionLang_with_description" CHECK ("descriptionLang" IS NULL OR "description" IS NOT NULL);

-- The key is a sha256 in hex; languages are base subtags; billing is never negative.
ALTER TABLE "TranslationMemory" ADD CONSTRAINT "TranslationMemory_key_sha256" CHECK ("key" ~ '^[0-9a-f]{64}$');
ALTER TABLE "TranslationMemory" ADD CONSTRAINT "TranslationMemory_langs_base" CHECK ("targetLang" ~ '^[a-z]{2,3}$' AND "detectedSourceLang" ~ '^[a-z]{2,3}$');
ALTER TABLE "TranslationMemory" ADD CONSTRAINT "TranslationMemory_billed_non_negative" CHECK ("billedCharacters" >= 0);
