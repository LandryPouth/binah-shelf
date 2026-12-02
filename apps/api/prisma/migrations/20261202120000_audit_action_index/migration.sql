-- Story 03-04: the guichet reads the journal by action (the open callback requests, across
-- every account), which the index on (subjectType, subjectId, createdAt) does not serve.
CREATE INDEX "AuditEntry_action_subjectType_createdAt_idx" ON "AuditEntry"("action", "subjectType", "createdAt");
