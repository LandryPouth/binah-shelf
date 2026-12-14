-- Story 12-06: the language a shop's tagline and « À propos » and a book's summary are written in.
-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "textLang" "Locale";

-- AlterTable
ALTER TABLE "Book" ADD COLUMN     "summaryLang" "Locale";

-- A summary's language goes with a summary: none without one.
ALTER TABLE "Book" ADD CONSTRAINT "Book_summaryLang_with_summary" CHECK ("summaryLang" IS NULL OR "summary" IS NOT NULL);
