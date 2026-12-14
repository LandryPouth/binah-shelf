-- Story 10-01 (« Une idée ? »): an idea a signed-in account sends to the team, read by the owner
-- under « Idées » on the guichet. Owned by the `support` module. A new table: nothing to backfill.

CREATE TABLE "Idea" (
    "id" UUID NOT NULL,
    "authorId" UUID,
    "role" "Role" NOT NULL,
    "locale" "Locale",
    "text" TEXT NOT NULL,
    "page" TEXT,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Idea_pkey" PRIMARY KEY ("id"),
    -- The API trims the text and counts it the same way (code points, `char_length`).
    CONSTRAINT "Idea_text_length" CHECK (char_length("text") BETWEEN 10 AND 1000 AND "text" = btrim("text")),
    CONSTRAINT "Idea_page_length" CHECK ("page" IS NULL OR (char_length("page") BETWEEN 1 AND 200 AND left("page", 1) = '/'))
);

CREATE INDEX "Idea_readAt_createdAt_idx" ON "Idea"("readAt", "createdAt");
CREATE INDEX "Idea_authorId_createdAt_idx" ON "Idea"("authorId", "createdAt");

ALTER TABLE "Idea" ADD CONSTRAINT "Idea_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
