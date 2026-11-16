-- Alinha a tabela `produtos` ao contrato usado pelo módulo de estoque.
-- Aplicar em bancos existentes SEM reexecutar database/schema.sql.
-- Idempotente: pode ser executado mais de uma vez com segurança.

BEGIN;

ALTER TABLE produtos ADD COLUMN IF NOT EXISTS descricao TEXT;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS unidade VARCHAR(20) NOT NULL DEFAULT 'unidade';
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS categoria VARCHAR(100);
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS custo_unitario NUMERIC(15, 4) NOT NULL DEFAULT 0.0000;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS quantidade_disponivel NUMERIC(15, 4) NOT NULL DEFAULT 0.0000;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE produtos ADD COLUMN IF NOT EXISTS criado_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;

-- Migra os nomes antigos (quantidade_estoque/custo_medio) quando existirem.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'produtos' AND column_name = 'quantidade_estoque'
  ) THEN
    UPDATE produtos
       SET quantidade_disponivel = quantidade_estoque
     WHERE quantidade_disponivel = 0 AND quantidade_estoque <> 0;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'produtos' AND column_name = 'custo_medio'
  ) THEN
    UPDATE produtos
       SET custo_unitario = custo_medio
     WHERE custo_unitario = 0 AND custo_medio <> 0;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS movimentacoes_estoque (
    id SERIAL PRIMARY KEY,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    produto_id INT NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ENTRADA', 'SAIDA', 'AJUSTE')),
    quantidade NUMERIC(15, 4) NOT NULL CHECK (quantidade > 0),
    custo_unitario NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    custo_medio_momento NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    valor_total NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    origem VARCHAR(50) NOT NULL DEFAULT 'MANUAL',
    referencia_origem_id INT,
    justificativa TEXT,
    criado_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_produtos_empresa ON produtos(empresa_id);
CREATE INDEX IF NOT EXISTS idx_mov_estoque_empresa_produto ON movimentacoes_estoque(empresa_id, produto_id);

-- Garante unicidade do código do produto por empresa em bancos antigos.
CREATE UNIQUE INDEX IF NOT EXISTS uq_produtos_empresa_codigo ON produtos(empresa_id, codigo);

COMMIT;
