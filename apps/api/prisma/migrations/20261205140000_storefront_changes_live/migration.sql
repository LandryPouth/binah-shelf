-- Story 04-11: storefront changes go online at once (décidé par le propriétaire le 05/12/2026).
-- It reverses story 03-07's review of changes: the change requests and their table go. Its
-- reverse is prisma/rollbacks/20261205140000_storefront_changes_live.down.sql. Prisma runs this
-- file in one transaction.

-- 1. Every pending request is journaled, then applied: the shop asked for it, its values passed
--    03-03's rules when sent, and the Store CHECKs hold them again. The owner is the actor (the
--    system, SYSTEM_ACTOR_ID, for a shop with no owner); `after` says it was applied by this migration. Refused and cancelled requests changed nothing and are
--    dropped; approved ones are already in the journal.
INSERT INTO "AuditEntry" ("id", "actorId", "action", "subjectType", "subjectId", "reason", "before", "after")
SELECT gen_random_uuid(), COALESCE(s."ownerId", '00000000-0000-0000-0000-000000000000'::uuid), 'SHOP_PROFILE_CHANGED', 'Store', s."id", r."reason",
       (SELECT jsonb_object_agg(field, to_jsonb(s) -> field) FROM jsonb_object_keys(r."proposed") AS field),
       r."proposed" || jsonb_build_object('appliedBy', 'migration', 'requestId', r."id")
FROM "StoreChangeRequest" r
JOIN "Store" s ON s."id" = r."storeId"
WHERE r."status" = 'PENDING';

UPDATE "Store" s SET
  "name"         = CASE WHEN r."proposed" ? 'name'         THEN r."proposed" ->> 'name'         ELSE s."name" END,
  "tagline"      = CASE WHEN r."proposed" ? 'tagline'      THEN r."proposed" ->> 'tagline'      ELSE s."tagline" END,
  "about"        = CASE WHEN r."proposed" ? 'about'        THEN r."proposed" ->> 'about'        ELSE s."about" END,
  "city"         = CASE WHEN r."proposed" ? 'city'         THEN (r."proposed" ->> 'city')::"City" ELSE s."city" END,
  "district"     = CASE WHEN r."proposed" ? 'district'     THEN r."proposed" ->> 'district'     ELSE s."district" END,
  "address"      = CASE WHEN r."proposed" ? 'address'      THEN r."proposed" ->> 'address'      ELSE s."address" END,
  "hours"        = CASE WHEN r."proposed" ? 'hours'        THEN r."proposed" ->> 'hours'        ELSE s."hours" END,
  "specialities" = CASE WHEN r."proposed" ? 'specialities'
                        THEN ARRAY(SELECT jsonb_array_elements_text(r."proposed" -> 'specialities'))::"StoreSpeciality"[]
                        ELSE s."specialities" END,
  "activityType" = CASE WHEN r."proposed" ? 'activityType' THEN (r."proposed" ->> 'activityType')::"StoreActivityType" ELSE s."activityType" END,
  "updatedAt"    = CURRENT_TIMESTAMP
FROM "StoreChangeRequest" r
WHERE r."storeId" = s."id" AND r."status" = 'PENDING';

-- 2. The requests go, with their enum (its indexes and foreign keys with the table).
DROP TABLE "StoreChangeRequest";
DROP TYPE "StoreChangeRequestStatus";
