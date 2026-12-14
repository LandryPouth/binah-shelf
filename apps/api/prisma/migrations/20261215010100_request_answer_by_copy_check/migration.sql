-- Story 11-09: an answer by a copy has the copy's condition and no « En rayon / sur commande » (a
-- copy on sale is in the shop); 11-05's answers keep both, 11-01's neither; a copy deleted later
-- leaves its condition. So an availability needs a condition, never the other way round.
-- Rollback: prisma/rollbacks/20261215010100_request_answer_by_copy_check.down.sql.
ALTER TABLE "RequestAnswer" DROP CONSTRAINT "RequestAnswer_offer_both";
ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_availability_needs_condition" CHECK ("availability" IS NULL OR "condition" IS NOT NULL);
