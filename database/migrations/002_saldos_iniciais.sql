-- Garante, no banco, a regra de uma única carga de saldos iniciais ativa por empresa.
-- Aplicar sobre um banco existente SEM reexecutar database/schema.sql.
-- Idempotente: pode ser executado mais de uma vez com segurança.

CREATE UNIQUE INDEX IF NOT EXISTS uq_saldo_inicial_ativo
  ON lancamentos (empresa_id)
  WHERE tipo_origem = 'SALDO_INICIAL' AND deleted_at IS NULL;
