BEGIN;
-- Preserve a conta administrativa original e todos os dados/credenciais existentes.
CREATE TABLE "panelOwner" (
  "id" TEXT NOT NULL DEFAULT 'clinic',
  "userId" TEXT NOT NULL,
  CONSTRAINT "panelOwner_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "panelOwner_singleton" CHECK ("id" = 'clinic'),
  CONSTRAINT "panelOwner_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "panelOwner_userId_key" ON "panelOwner"("userId");
INSERT INTO "panelOwner" ("id", "userId")
SELECT 'clinic', "id" FROM "user" WHERE "role" = 'admin' AND "disabled" = false
ORDER BY "createdAt", "id" LIMIT 1;
-- Recusar conversão ambígua: conta única ainda pode ser criada em banco vazio.
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "user") AND NOT EXISTS (SELECT 1 FROM "panelOwner") THEN
    RAISE EXCEPTION 'Conta administrativa original não encontrada; migração interrompida sem alterar contas.';
  END IF;
END $$;
DELETE FROM "session" WHERE "userId" NOT IN (SELECT "userId" FROM "panelOwner");
ALTER TABLE "user" DROP COLUMN "role";
DROP TYPE "Role";
COMMIT;
