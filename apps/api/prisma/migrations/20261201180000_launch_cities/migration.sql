-- The launch cities (01/12/2026): Douala, Yaoundé, Kribi, Limbe, Buea, Bafang, Bafoussam.
-- Postgres appends each value after the existing ones; the order readers see comes from
-- SEARCH_FILTERS.cities (packages/shared), not from the type. ADD VALUE runs inside Prisma's
-- migration transaction on Postgres 12 and later (16 here); no row uses the new values in it.
ALTER TYPE "City" ADD VALUE 'KRIBI';
ALTER TYPE "City" ADD VALUE 'LIMBE';
ALTER TYPE "City" ADD VALUE 'BUEA';
ALTER TYPE "City" ADD VALUE 'BAFANG';
ALTER TYPE "City" ADD VALUE 'BAFOUSSAM';
