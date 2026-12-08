CREATE TABLE IF NOT EXISTS "managed_nicknames" (
  "discordId" TEXT PRIMARY KEY,
  "originalNickname" TEXT,
  "appliedNickname" TEXT NOT NULL,
  "restoreOnRemoval" BOOLEAN NOT NULL DEFAULT true
);
