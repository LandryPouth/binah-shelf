-- Story 12-08 (epic 12, bilingual): an order keeps its handover's facts as data next to the French
-- labels frozen by 07-04, so /en and /fr read the zone, the delay and the pickup slot in their own
-- language. The labels are never changed: a row the backfill cannot read keeps showing its label.
-- Its reverse is prisma/rollbacks/20261212210000_order_handover_facts.down.sql.

-- AlterTable: nullable columns, no rewrite of "Order".
ALTER TABLE "Order" ADD COLUMN "delay" "DeliveryDelay",
ADD COLUMN "restOfCity" "City",
ADD COLUMN "pickupDay" TEXT,
ADD COLUMN "pickupFrom" INTEGER,
ADD COLUMN "pickupTo" INTEGER;

-- backfill:begin — reads the labels 07-04 wrote (handover-choice.ts: DELAY_LABELS, zoneLabel,
-- slotLabel). Anything else stays null. Tested by test/migrations/order-handover-facts.e2e-spec.ts.
UPDATE "Order" SET "delay" = CASE "delayLabel"
    WHEN 'Aujourd’hui' THEN 'SAME_DAY'::"DeliveryDelay"
    WHEN 'Demain' THEN 'NEXT_DAY'::"DeliveryDelay"
    WHEN 'Sous 48 h' THEN 'WITHIN_48H'::"DeliveryDelay"
    WHEN '3 à 4 jours' THEN 'THREE_TO_FOUR_DAYS'::"DeliveryDelay"
  END
WHERE "delayLabel" IS NOT NULL AND "delay" IS NULL;

UPDATE "Order" SET "restOfCity" = CASE "zoneLabel"
    WHEN 'Reste de Yaoundé' THEN 'YAOUNDE'::"City"
    WHEN 'Reste de Douala' THEN 'DOUALA'::"City"
    WHEN 'Reste de Kribi' THEN 'KRIBI'::"City"
    WHEN 'Reste de Limbé' THEN 'LIMBE'::"City"
    WHEN 'Reste de Buea' THEN 'BUEA'::"City"
    WHEN 'Reste de Bafang' THEN 'BAFANG'::"City"
    WHEN 'Reste de Bafoussam' THEN 'BAFOUSSAM'::"City"
  END
WHERE "zoneLabel" LIKE 'Reste de %' AND "restOfCity" IS NULL;

-- « Samedi 12 déc. · 9 h – 12 h », « Aujourd’hui 12 déc. · 14 h 15 – 19 h ». The label has no
-- year: the order's year in Douala, or the next one for a January slot of a December order.
WITH matched AS (
  SELECT "id",
         regexp_match("pickupSlot", '^\S+ (\d{1,2}) (janv\.|févr\.|mars|avr\.|mai|juin|juil\.|août|sept\.|oct\.|nov\.|déc\.) · (\d{1,2}) h(?: (\d{2}))? – (\d{1,2}) h(?: (\d{2}))?$') AS m,
         (("createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Douala') AS placed
  FROM "Order"
  WHERE "pickupSlot" IS NOT NULL AND "pickupDay" IS NULL
), read AS (
  SELECT "id",
         m[1]::int AS day,
         array_position(ARRAY['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'], m[2]) AS month,
         extract(year FROM placed)::int AS placed_year,
         extract(month FROM placed)::int AS placed_month,
         m[3]::int * 60 + coalesce(m[4]::int, 0) AS "from",
         m[5]::int * 60 + coalesce(m[6]::int, 0) AS "to"
  FROM matched
  WHERE m IS NOT NULL
), dated AS (
  SELECT *, placed_year + CASE WHEN month < placed_month THEN 1 ELSE 0 END AS year FROM read
)
UPDATE "Order" o
SET "pickupDay" = lpad(d.year::text, 4, '0') || '-' || lpad(d.month::text, 2, '0') || '-' || lpad(d.day::text, 2, '0'),
    "pickupFrom" = d."from",
    "pickupTo" = d."to"
FROM dated d
WHERE o."id" = d."id"
  AND d.day BETWEEN 1 AND extract(day FROM make_date(d.year, d.month, 1) + interval '1 month - 1 day')::int
  AND 0 <= d."from" AND d."from" < d."to" AND d."to" <= 1440;
-- backfill:end

ALTER TABLE "Order" ADD CONSTRAINT "Order_pickup_window"
  CHECK (("pickupDay" IS NULL AND "pickupFrom" IS NULL AND "pickupTo" IS NULL) OR (
    "pickupDay" ~ '^\d{4}-\d{2}-\d{2}$' AND "pickupFrom" IS NOT NULL AND "pickupTo" IS NOT NULL AND
    0 <= "pickupFrom" AND "pickupFrom" < "pickupTo" AND "pickupTo" <= 1440)) NOT VALID;
ALTER TABLE "Order" VALIDATE CONSTRAINT "Order_pickup_window";
