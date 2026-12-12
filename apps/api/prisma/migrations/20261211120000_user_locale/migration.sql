-- Story 12-01: the reader's language, null until chosen or first signed in.
CREATE TYPE "Locale" AS ENUM ('fr', 'en');

ALTER TABLE "User" ADD COLUMN "locale" "Locale";
