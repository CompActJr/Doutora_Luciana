-- "O que ela sabe": Respostas e Conhecimento passam a ser uma lista só.
-- knowledge_entry é preservada como cópia histórica e não é mais lida.
ALTER TABLE "response_template" ADD COLUMN "kind" VARCHAR(16) NOT NULL DEFAULT 'response'
  CONSTRAINT "response_template_kind_check" CHECK ("kind" IN ('response', 'knowledge'));

-- "Usar no atendimento" (isActive) substitui ativo + Revisado. Só continua em uso
-- o que já era usado pela IA: itens ativos e revisados.
UPDATE "response_template" SET "isActive" = false WHERE "isActive" AND "reviewStatus" <> 'reviewed';

INSERT INTO "response_template" ("id", "title", "category", "kind", "questionExamples", "answer", "variations", "reviewStatus", "isActive", "revision", "createdAt", "updatedAt")
SELECT "id", "title", "category", 'knowledge', ARRAY[]::TEXT[], "content", ARRAY[]::TEXT[], "reviewStatus", ("isActive" AND "reviewStatus" = 'reviewed'), "revision", "createdAt", "updatedAt"
FROM "knowledge_entry";
