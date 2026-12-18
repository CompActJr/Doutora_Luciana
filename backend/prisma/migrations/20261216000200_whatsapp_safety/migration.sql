CREATE TABLE "whatsapp_preference" (
  "key" TEXT PRIMARY KEY,
  "blocked" BOOLEAN NOT NULL DEFAULT false,
  "noReminders" BOOLEAN NOT NULL DEFAULT true,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE "whatsapp_safety" (
  "id" TEXT PRIMARY KEY,
  "until" TIMESTAMP(3),
  "reason" TEXT,
  "failures" INTEGER NOT NULL DEFAULT 0,
  "lastFailureAt" TIMESTAMP(3),
  "connectionErrors" INTEGER NOT NULL DEFAULT 0,
  "notice" TEXT,
  "claimedAt" TIMESTAMP(3)
);
CREATE INDEX "automation_message_createdAt_idx" ON "automation_message"("createdAt");
