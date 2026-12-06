-- A book's genre (rayon) and language become optional (story 04-07, decided by the owner on
-- 05/12/2026): a shop puts a book on sale with its title and author only, and an unknown genre
-- must never show « Romans » (vault rule ui-no-fake-data). No default any more: a book written
-- without them has none. The CHECK Book_language_iso still holds when the value is set (a NULL
-- passes a CHECK). Its reverse is prisma/rollbacks/20261206100700_optional_genre_language.down.sql.

ALTER TABLE "Book"
  ALTER COLUMN "rayon" DROP DEFAULT,
  ALTER COLUMN "rayon" DROP NOT NULL,
  ALTER COLUMN "language" DROP DEFAULT,
  ALTER COLUMN "language" DROP NOT NULL;
