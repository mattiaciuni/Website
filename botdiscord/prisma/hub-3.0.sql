CREATE TABLE IF NOT EXISTS "hub_panels" (
  "guildId" TEXT PRIMARY KEY, "channelId" TEXT NOT NULL, "messageId" TEXT,
  "templateId" TEXT NOT NULL DEFAULT 'riverside-hub', "template" JSONB,
  "version" INTEGER NOT NULL DEFAULT 1, "publishedVersion" INTEGER, "payloadHash" TEXT,
  "syncStatus" TEXT NOT NULL DEFAULT 'DRAFT', "syncError" TEXT, "updatedBy" TEXT,
  "publishedAt" TIMESTAMP(3), "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE IF NOT EXISTS "hub_notifications" (
  "id" TEXT PRIMARY KEY, "eventKey" TEXT NOT NULL UNIQUE, "discordId" TEXT NOT NULL,
  "title" TEXT NOT NULL, "body" TEXT NOT NULL, "ticketId" TEXT, "readAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "hub_notifications_discordId_readAt_createdAt_idx"
  ON "hub_notifications" ("discordId", "readAt", "createdAt");
ALTER TABLE "hub_notifications" ADD COLUMN IF NOT EXISTS "dmStatus" TEXT NOT NULL DEFAULT 'NOT_REQUESTED';
ALTER TABLE "hub_notifications" ADD COLUMN IF NOT EXISTS "dmSentAt" TIMESTAMP(3);
CREATE TABLE IF NOT EXISTS "hub_ticket_feedback" (
  "ticketId" TEXT PRIMARY KEY REFERENCES "tickets" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "discordId" TEXT NOT NULL, "operatorId" TEXT, "categoryId" TEXT NOT NULL,
  "rating" INTEGER NOT NULL CHECK ("rating" BETWEEN 1 AND 5), "comment" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "hub_ticket_feedback_categoryId_createdAt_idx"
  ON "hub_ticket_feedback" ("categoryId", "createdAt");
CREATE TABLE IF NOT EXISTS "hub_legacy_messages" (
  "messageId" TEXT PRIMARY KEY, "guildId" TEXT NOT NULL, "channelId" TEXT NOT NULL, "source" TEXT NOT NULL,
  "messageCreatedAt" TIMESTAMP(3) NOT NULL, "attachmentCount" INTEGER NOT NULL, "embedCount" INTEGER NOT NULL,
  "linkedModel" TEXT, "linkedId" TEXT, "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "hub_legacy_messages_guildId_channelId_messageCreatedAt_idx"
  ON "hub_legacy_messages" ("guildId", "channelId", "messageCreatedAt");
