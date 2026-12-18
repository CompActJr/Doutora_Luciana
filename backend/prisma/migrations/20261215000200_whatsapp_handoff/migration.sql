-- Aditiva. Conversa passada para a doutora: enquanto o registro existir, a
-- assistente não responde esse paciente. Devolver apaga o registro. Nenhum texto
-- de mensagem é guardado.
CREATE TABLE "whatsapp_handoff" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "phoneKey" VARCHAR(15) NOT NULL,
  "phone" VARCHAR(15) NOT NULL CHECK ("phone" ~ '^[0-9]{10,15}$'),
  "name" VARCHAR(80),
  "reason" VARCHAR(300) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lastMessageAt" TIMESTAMP(3),
  "alertRequestedAt" TIMESTAMP(3),
  "alertSentAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "whatsapp_handoff_phoneKey_key" ON "whatsapp_handoff"("phoneKey");

-- Número pessoal da doutora para receber o aviso. Sem registro: aviso só no painel.
CREATE TABLE "handoff_alert" (
  "id" VARCHAR(16) NOT NULL PRIMARY KEY DEFAULT 'clinic' CHECK ("id" = 'clinic'),
  "phone" VARCHAR(15) NOT NULL CHECK ("phone" ~ '^[0-9]{10,15}$'),
  "updatedAt" TIMESTAMP(3) NOT NULL
);
