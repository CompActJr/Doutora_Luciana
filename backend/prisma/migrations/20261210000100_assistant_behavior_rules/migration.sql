-- Aditiva: não modifica configurações, versões, conversas ou contas existentes.
CREATE TABLE "assistant_behavior_rule" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "text" VARCHAR(1000) NOT NULL CHECK (char_length(btrim("text")) BETWEEN 3 AND 1000),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" > 0),
  "origin" TEXT NOT NULL CHECK ("origin" IN ('manual', 'simulator')),
  "sourceSimulationId" TEXT,
  "sourceMessageIndex" INTEGER,
  "createdBy" TEXT NOT NULL REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "requestId" TEXT NOT NULL,
  "requestHash" VARCHAR(64) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CHECK (("origin" = 'manual' AND "sourceSimulationId" IS NULL AND "sourceMessageIndex" IS NULL)
    OR ("origin" = 'simulator' AND "sourceSimulationId" IS NOT NULL AND "sourceMessageIndex" IS NOT NULL AND "sourceMessageIndex" BETWEEN 0 AND 39))
);
CREATE UNIQUE INDEX "assistant_behavior_rule_requestId_key" ON "assistant_behavior_rule"("requestId");
