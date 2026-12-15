CREATE TABLE "simulation_adjustment" (
  "id" TEXT NOT NULL,
  "requestId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "simulationId" TEXT,
  "messageIndex" INTEGER NOT NULL CHECK ("messageIndex" >= 0 AND "messageIndex" < 40),
  "target" TEXT NOT NULL CHECK ("target" IN ('response', 'assistant')),
  "responseId" TEXT,
  "baseRevision" INTEGER NOT NULL CHECK ("baseRevision" > 0),
  "baseText" TEXT NOT NULL,
  "instruction" TEXT NOT NULL,
  "context" JSONB NOT NULL,
  "proposedText" TEXT,
  "status" TEXT NOT NULL DEFAULT 'generating' CHECK ("status" IN ('generating', 'ready', 'failed', 'applied')),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "appliedAt" TIMESTAMP(3),
  CONSTRAINT "simulation_adjustment_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "simulation_adjustment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "simulation_adjustment_simulationId_fkey" FOREIGN KEY ("simulationId") REFERENCES "simulation"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "simulation_adjustment_requestId_key" ON "simulation_adjustment"("requestId");
CREATE INDEX "simulation_adjustment_userId_simulationId_createdAt_idx" ON "simulation_adjustment"("userId", "simulationId", "createdAt");
