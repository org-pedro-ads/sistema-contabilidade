-- Migração: Módulo de Compras (LL Finance)
-- Compatível com o padrão PostgreSQL / Supabase do projeto
--
-- Corrigida para refletir o que o código realmente usa
-- (backend/src/routes/compras.js). A versão anterior criava `compras_itens`
-- com `empresa_id UUID` e guardava fornecedor e conta financeira como texto,
-- o que não corresponde a nada no código: a aplicação consulta `itens_compra`
-- e faz JOIN em `fornecedores` e `plano_contas` por id, além de gravar o
-- `lancamento_id` da escrituração. Em banco novo, a versão antiga quebrava
-- todo o módulo de Compras.

-- Ordem de remoção respeita a dependência estrangeira.
DROP TABLE IF EXISTS itens_compra CASCADE;
DROP TABLE IF EXISTS compras CASCADE;

CREATE TABLE IF NOT EXISTS compras (
    id SERIAL PRIMARY KEY,
    empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    fornecedor_id INTEGER NOT NULL REFERENCES fornecedores(id),
    data_compra DATE NOT NULL DEFAULT CURRENT_DATE,
    numero_nf VARCHAR(50),
    condicao_pagamento VARCHAR(20) NOT NULL
        CHECK (condicao_pagamento IN ('AVISTA', 'APRAZO')),
    -- Conta de contrapartida: Caixa ou Bancos na compra à vista,
    -- Fornecedores na compra a prazo.
    conta_financeira_id INTEGER REFERENCES plano_contas(id),
    valor_total NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    observacoes TEXT,
    -- Lançamento contábil gerado pela compra.
    lancamento_id INTEGER REFERENCES lancamentos(id),
    criado_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS itens_compra (
    id SERIAL PRIMARY KEY,
    compra_id INTEGER NOT NULL REFERENCES compras(id) ON DELETE CASCADE,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    quantidade NUMERIC(15, 4) NOT NULL CHECK (quantidade > 0),
    custo_unitario NUMERIC(15, 4) NOT NULL CHECK (custo_unitario >= 0),
    valor_total NUMERIC(15, 4) NOT NULL
);

-- Índices de consulta por empresa e por compra.
CREATE INDEX IF NOT EXISTS idx_compras_empresa_data ON compras (empresa_id, data_compra);
CREATE INDEX IF NOT EXISTS idx_itens_compra_compra ON itens_compra (compra_id);
