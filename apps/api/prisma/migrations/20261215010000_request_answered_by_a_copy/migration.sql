-- Story 11-09 (owner, 14/12/2026): a request has no budget any more, and a shop answers it with a
-- copy on sale. Rollback: prisma/rollbacks/20261215010000_request_answered_by_a_copy.down.sql.

-- « Budget max FCFA » goes, with its CHECK (dev data only: no request in production yet).
ALTER TABLE "BookRequest" DROP CONSTRAINT "BookRequest_budget_range";
ALTER TABLE "BookRequest" DROP COLUMN "budgetXaf";

-- « Je l'ai » = the copy the shop published: the answer points to it; a copy deleted leaves the answer.
ALTER TABLE "RequestAnswer" ADD COLUMN "copyId" UUID;
ALTER TABLE "RequestAnswer" ADD CONSTRAINT "RequestAnswer_copyId_fkey" FOREIGN KEY ("copyId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "RequestAnswer_copyId_idx" ON "RequestAnswer"("copyId");

-- The studio's draft opened by « Je l'ai » remembers the request (a hint, no foreign key, as "fromEditionId").
ALTER TABLE "ListingDraft" ADD COLUMN "requestId" UUID;
