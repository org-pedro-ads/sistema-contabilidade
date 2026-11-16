-- Contabilização da aquisição de ativos imobilizados.
-- Aplicar em bancos existentes SEM reexecutar database/schema.sql.
-- Idempotente: pode ser executado mais de uma vez com segurança.

BEGIN;

-- Conta de contrapartida do lançamento de aquisição
-- (Caixa/Bancos, Fornecedores ou Capital Social, conforme a compra).
ALTER TABLE ativos ADD COLUMN IF NOT EXISTS conta_contrapartida_id INT REFERENCES plano_contas(id);

-- Lançamento gerado no ato do cadastro do ativo (rastreabilidade).
ALTER TABLE ativos ADD COLUMN IF NOT EXISTS lancamento_aquisicao_id INT REFERENCES lancamentos(id);

COMMIT;
