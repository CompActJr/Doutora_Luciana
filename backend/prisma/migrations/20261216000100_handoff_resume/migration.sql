BEGIN;
CREATE TABLE "handoff_settings" (
  "id" TEXT PRIMARY KEY DEFAULT 'clinic' CHECK ("id" = 'clinic'),
  "hours" INTEGER NOT NULL DEFAULT 24 CHECK ("hours" BETWEEN 1 AND 720)
);
INSERT INTO "handoff_settings" DEFAULT VALUES;
ALTER TABLE "whatsapp_handoff" ADD COLUMN "resumeAt" TIMESTAMP(3) NOT NULL DEFAULT (CURRENT_TIMESTAMP + INTERVAL '24 hours');
UPDATE "whatsapp_handoff" SET "resumeAt" = COALESCE("lastMessageAt", "createdAt") + INTERVAL '24 hours';
COMMIT;
