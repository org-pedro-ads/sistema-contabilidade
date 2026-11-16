-- Etapa 2 da v1 dos livros contábeis.
-- Aplicar sobre um banco existente SEM reexecutar database/schema.sql.
-- Idempotente: pode ser executado mais de uma vez com segurança.

-- 1. Número sequencial do lançamento por empresa (Livro Diário).
ALTER TABLE lancamentos ADD COLUMN IF NOT EXISTS numero INTEGER;

-- 2. Chave de idempotência para evitar duplicidade por reenvio/duplo clique.
ALTER TABLE lancamentos ADD COLUMN IF NOT EXISTS chave_idempotencia VARCHAR(100);

-- 3. Backfill da numeração dos lançamentos já existentes, por empresa e ordem cronológica.
WITH numerados AS (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY empresa_id ORDER BY data ASC, id ASC) AS n
  FROM lancamentos
  WHERE numero IS NULL
)
UPDATE lancamentos l
   SET numero = n.n
  FROM numerados n
 WHERE l.id = n.id;

ALTER TABLE lancamentos ALTER COLUMN numero SET NOT NULL;

-- 4. Unicidade da numeração e da chave de idempotência.
CREATE UNIQUE INDEX IF NOT EXISTS uq_lancamentos_empresa_numero
  ON lancamentos (empresa_id, numero);

CREATE UNIQUE INDEX IF NOT EXISTS uq_lancamentos_idempotencia
  ON lancamentos (empresa_id, chave_idempotencia)
  WHERE chave_idempotencia IS NOT NULL;

-- 5. Índices de consulta usados pelo Diário, Razão e Balancete.
CREATE INDEX IF NOT EXISTS idx_lancamentos_empresa_data
  ON lancamentos (empresa_id, data);

CREATE INDEX IF NOT EXISTS idx_lancamentos_empresa_data_numero
  ON lancamentos (empresa_id, data, numero);

CREATE INDEX IF NOT EXISTS idx_lancamento_linhas_conta
  ON lancamento_linhas (conta_id);

CREATE INDEX IF NOT EXISTS idx_lancamento_linhas_lancamento
  ON lancamento_linhas (lancamento_id);

-- 6. Garante que a numeração seja sempre positiva.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'chk_lancamentos_numero_positivo'
  ) THEN
    ALTER TABLE lancamentos
      ADD CONSTRAINT chk_lancamentos_numero_positivo CHECK (numero > 0);
  END IF;
END $$;
