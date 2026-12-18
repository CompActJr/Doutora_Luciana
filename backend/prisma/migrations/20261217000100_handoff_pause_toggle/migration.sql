-- Aditiva: permite desligar a pausa após o encaminhamento sem perder o prazo configurado.
ALTER TABLE "handoff_settings" ADD COLUMN "pauseEnabled" BOOLEAN NOT NULL DEFAULT true;
