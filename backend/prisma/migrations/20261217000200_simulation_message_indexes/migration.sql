-- Ajustes e regras também podem ter origem depois da vigésima resposta.
ALTER TABLE "simulation_adjustment"
  DROP CONSTRAINT "simulation_adjustment_messageIndex_check",
  ADD CONSTRAINT "simulation_adjustment_messageIndex_check" CHECK ("messageIndex" >= 0);

ALTER TABLE "assistant_behavior_rule"
  DROP CONSTRAINT "assistant_behavior_rule_check",
  ADD CONSTRAINT "assistant_behavior_rule_check" CHECK (
    ("origin" = 'manual' AND "sourceSimulationId" IS NULL AND "sourceMessageIndex" IS NULL)
    OR ("origin" = 'simulator' AND "sourceSimulationId" IS NOT NULL AND "sourceMessageIndex" IS NOT NULL AND "sourceMessageIndex" >= 0)
  );
