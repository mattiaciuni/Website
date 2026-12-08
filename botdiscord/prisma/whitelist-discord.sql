ALTER TABLE "whitelist_applications" ADD COLUMN IF NOT EXISTS "discordThreadId" TEXT;
ALTER TABLE "whitelist_applications" ADD COLUMN IF NOT EXISTS "cmdMessageId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "whitelist_applications_discordThreadId_key"
  ON "whitelist_applications" ("discordThreadId");
