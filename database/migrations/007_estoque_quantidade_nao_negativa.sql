-- Impede que o saldo do produto fique negativo, inclusive em bancos já existentes.
-- Aplicar em bancos existentes SEM reexecutar database/schema.sql.
-- Idempotente: pode ser executado mais de uma vez com segurança.

BEGIN;

-- Normaliza eventuais saldos negativos antes de criar a restrição.
UPDATE produtos SET quantidade_disponivel = 0 WHERE quantidade_disponivel < 0;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_produtos_quantidade_nao_negativa'
  ) THEN
    ALTER TABLE produtos
      ADD CONSTRAINT chk_produtos_quantidade_nao_negativa
      CHECK (quantidade_disponivel >= 0);
  END IF;
END $$;

COMMIT;
