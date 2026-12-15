CREATE TABLE "automation_settings" (
 "id" TEXT PRIMARY KEY DEFAULT 'clinic', "revision" INTEGER NOT NULL DEFAULT 1,
 "enabled" BOOLEAN NOT NULL DEFAULT false, "schedulingEnabled" BOOLEAN NOT NULL DEFAULT false,
 "identitySecret" TEXT NOT NULL, "policy" JSONB NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "automation_session" (
 "key" TEXT PRIMARY KEY, "history" JSONB NOT NULL DEFAULT '[]', "pending" JSONB,
 "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "automation_message" (
 "id" TEXT PRIMARY KEY, "sessionKey" TEXT NOT NULL, "payload" JSONB NOT NULL,
 "result" JSONB, "state" TEXT NOT NULL DEFAULT 'queued', "availableAt" TIMESTAMP(3) NOT NULL,
 "expiresAt" TIMESTAMP(3) NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "automation_message_sessionKey_state_availableAt_idx" ON "automation_message"("sessionKey","state","availableAt");
CREATE INDEX "automation_message_expiresAt_idx" ON "automation_message"("expiresAt");
