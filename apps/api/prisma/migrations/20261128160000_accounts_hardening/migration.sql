-- Sign-in prunes sessions past their absolute end: an index keeps that cheap.
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- Emails are stored lower-cased by every write path, enforced here, not only by the API's DTOs.
ALTER TABLE "User" ADD CONSTRAINT "User_email_lower_check" CHECK ("email" = lower("email"));
