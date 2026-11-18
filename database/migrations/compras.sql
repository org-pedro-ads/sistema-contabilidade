-- Migração: Módulo de Compras (LL Finance)
-- Compatível com o padrão PostgreSQL / Supabase do projeto

CREATE TABLE IF NOT EXISTS compras (
    id SERIAL PRIMARY KEY,
    empresa_id UUID NOT NULL, -- Adaptar para INT se o projeto utilizar IDs numéricos em empresas
    fornecedor_nome VARCHAR(255) NOT NULL,
    data_compra DATE NOT NULL,
    numero_nota_fiscal VARCHAR(100) NOT NULL,
    condicao_pagamento VARCHAR(20) NOT NULL CHECK (condicao_pagamento IN ('AVISTA', 'APRAZO')),
    conta_financeira VARCHAR(50) NULL, -- 'CAIXA', 'BANCO' ou NULL (se a prazo)
    valor_total NUMERIC(15,2) NOT NULL,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS compras_itens (
    id SERIAL PRIMARY KEY,
    compra_id INT NOT NULL REFERENCES compras(id) ON DELETE CASCADE,
    produto_id INT NOT NULL, -- Referência à tabela produtos
    quantidade NUMERIC(15,4) NOT NULL CHECK (quantidade > 0),
    custo_unitario NUMERIC(15,4) NOT NULL CHECK (custo_unitario >= 0),
    valor_total NUMERIC(15,2) NOT NULL
);

-- Índices para otimização de consultas e relatórios por empresa
CREATE INDEX IF NOT EXISTS idx_compras_empresa ON compras(empresa_id);
CREATE INDEX IF NOT EXISTS idx_compras_fornecedor ON compras(empresa_id, fornecedor_nome);
CREATE INDEX IF NOT EXISTS idx_compras_data ON compras(empresa_id, data_compra);