-- Aditiva: prazo de retomada passa a ser configurado em minutos. "hours" fica como
-- legado, ainda gravado (arredondado para cima) para permitir voltar a API anterior.
ALTER TABLE "handoff_settings" ADD COLUMN "minutes" INTEGER NOT NULL DEFAULT 1440;
UPDATE "handoff_settings" SET "minutes" = "hours" * 60;
