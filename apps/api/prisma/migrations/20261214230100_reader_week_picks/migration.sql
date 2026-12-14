-- Story 11-07, review round 2: « Pour vous, cette semaine » held for the Douala week. One row per
-- reader, owned by `home`, removed with the account (cascade on a hard delete; `home`'s deletion
-- hook on the anonymisation). `bookIds` and `matchPercents` go together (CHECK on their lengths).

-- CreateTable
CREATE TABLE "ReaderWeekPicks" (
    "userId" UUID NOT NULL,
    "week" TEXT NOT NULL,
    "bookIds" UUID[],
    "matchPercents" INTEGER[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReaderWeekPicks_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "ReaderWeekPicks_week_iso" CHECK ("week" ~ '^\d{4}-\d{2}-\d{2}$'),
    CONSTRAINT "ReaderWeekPicks_same_length" CHECK (cardinality("bookIds") = cardinality("matchPercents"))
);

-- AddForeignKey
ALTER TABLE "ReaderWeekPicks" ADD CONSTRAINT "ReaderWeekPicks_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
