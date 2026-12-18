CREATE TABLE "automation_command" (
  "runId" TEXT PRIMARY KEY REFERENCES "automation_message"("id") ON DELETE CASCADE,
  "commandId" TEXT NOT NULL UNIQUE,
  "operation" TEXT NOT NULL, "phase" TEXT NOT NULL,
  "parentId" TEXT NOT NULL, "childId" TEXT,
  "revision" INTEGER NOT NULL DEFAULT 1, "leaseUntil" TIMESTAMP(3),
  "context" JSONB NOT NULL, "outcome" TEXT, "expiresAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "automation_message_active_run" ON "automation_message" ("sessionKey")
  WHERE "state" IN ('planned','executed');
