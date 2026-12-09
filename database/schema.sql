-- Garante a criação limpa das tabelas respeitando as dependências estrangeiras
DROP TABLE IF EXISTS empresa_usuarios CASCADE;
DROP TABLE IF EXISTS auditoria_logs CASCADE;
DROP TABLE IF EXISTS depreciacoes_ativos CASCADE;
DROP TABLE IF EXISTS ativos CASCADE;
DROP TABLE IF EXISTS itens_venda CASCADE;
DROP TABLE IF EXISTS vendas CASCADE;
DROP TABLE IF EXISTS itens_compra CASCADE;
DROP TABLE IF EXISTS compras CASCADE;
DROP TABLE IF EXISTS movimentacoes_estoque CASCADE;
DROP TABLE IF EXISTS produtos CASCADE;
DROP TABLE IF EXISTS fornecedores CASCADE;
DROP TABLE IF EXISTS clientes CASCADE;
DROP TABLE IF EXISTS lancamento_linhas CASCADE;
DROP TABLE IF EXISTS lancamentos CASCADE;
DROP TABLE IF EXISTS plano_contas CASCADE;
DROP TABLE IF EXISTS empresas CASCADE;
DROP TABLE IF EXISTS usuarios CASCADE;

-- 1. Tabela de Usuários
CREATE TABLE usuarios (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(100) NOT NULL,
    email VARCHAR(100) UNIQUE NOT NULL,
    senha_hash VARCHAR(100),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_usuarios_email_lower ON usuarios (LOWER(email));

-- 2. Tabela de Empresas (Isolamento Multi-tenant)
CREATE TABLE empresas (
    id SERIAL PRIMARY KEY,
    nome VARCHAR(150) NOT NULL,
    cnpj VARCHAR(18),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP
);

-- Vínculo entre usuários e empresas (um usuário pode operar várias empresas)
CREATE TABLE empresa_usuarios (
    usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    papel VARCHAR(20) NOT NULL DEFAULT 'owner'
        CHECK (papel IN ('owner', 'admin', 'colaborador')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (usuario_id, empresa_id)
);

CREATE INDEX IF NOT EXISTS idx_empresa_usuarios_empresa ON empresa_usuarios (empresa_id);

-- 3. Tabela do Plano de Contas
CREATE TABLE plano_contas (
    id SERIAL PRIMARY KEY,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    codigo VARCHAR(20) NOT NULL,
    nome VARCHAR(150) NOT NULL,
    tipo VARCHAR(50) NOT NULL,
    subtipo VARCHAR(50),
    natureza CHAR(1) NOT NULL CHECK (natureza IN ('D', 'C')),
    ativo BOOLEAN DEFAULT TRUE, -- <--- Ajustado de 'ativa' para 'ativo'
    deleted_at TIMESTAMP,
    CONSTRAINT uk_empresa_codigo UNIQUE (empresa_id, codigo)
);

-- 4. Tabela de Lançamentos Contábeis (Cabeçalho)
CREATE TABLE lancamentos (
    id SERIAL PRIMARY KEY,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    numero INT NOT NULL CHECK (numero > 0),
    data DATE NOT NULL,
    historico TEXT NOT NULL,
    tipo_origem VARCHAR(30) DEFAULT 'MANUAL',
    lancamento_origem_id INT REFERENCES lancamentos(id),
    chave_idempotencia VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMP,
    CONSTRAINT uk_empresa_numero UNIQUE (empresa_id, numero)
);

-- 5. Tabela de Linhas do Lançamento (Partidas Dobradas Compostas)
CREATE TABLE lancamento_linhas (
    id SERIAL PRIMARY KEY,
    lancamento_id INT NOT NULL REFERENCES lancamentos(id) ON DELETE CASCADE,
    conta_id INT NOT NULL REFERENCES plano_contas(id),
    tipo CHAR(1) NOT NULL CHECK (tipo IN ('D', 'C')),
    valor NUMERIC(15, 2) NOT NULL CHECK (valor > 0)
);

-- 6. Clientes e Fornecedores
CREATE TABLE clientes (
    id SERIAL PRIMARY KEY,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL,
    cpf_cnpj VARCHAR(18),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE fornecedores (
    id SERIAL PRIMARY KEY,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    nome VARCHAR(150) NOT NULL,
    cpf_cnpj VARCHAR(18),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 7. Auditoria
CREATE TABLE auditoria_logs (
    id SERIAL PRIMARY KEY,
    empresa_id INT REFERENCES empresas(id),
    usuario_id INT REFERENCES usuarios(id),
    tabela VARCHAR(50) NOT NULL,
    registro_id INT NOT NULL,
    operacao VARCHAR(20) NOT NULL,
    dados_anteriores JSONB,
    dados_novos JSONB,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_empresas_cnpj_normalizado 
ON empresas (REGEXP_REPLACE(COALESCE(cnpj, ''), '[^0-9]', '', 'g')) 
WHERE cnpj IS NOT NULL AND TRIM(cnpj) <> '' AND REGEXP_REPLACE(cnpj, '[^0-9]', '', 'g') <> '';

ALTER TABLE plano_contas DROP CONSTRAINT IF EXISTS chk_tipo_conta;
ALTER TABLE plano_contas ADD CONSTRAINT chk_tipo_conta CHECK (
    tipo IN ('Ativo', 'Passivo', 'Patrimônio Líquido', 'Despesa', 'Receita', 'Apuração do Resultado')
);

-- 8. Produtos e Estoque (Multi-tenant)
CREATE TABLE produtos (
    id SERIAL PRIMARY KEY,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    codigo VARCHAR(50) NOT NULL,
    nome VARCHAR(150) NOT NULL,
    descricao TEXT,
    unidade VARCHAR(20) NOT NULL DEFAULT 'unidade',
    categoria VARCHAR(100),
    custo_unitario NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    quantidade_disponivel NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_produto_codigo_empresa UNIQUE (empresa_id, codigo),
    CONSTRAINT chk_produtos_quantidade_nao_negativa CHECK (quantidade_disponivel >= 0)
);

-- Tabela de Histórico de Movimentações de Estoque
CREATE TABLE IF NOT EXISTS movimentacoes_estoque (
    id SERIAL PRIMARY KEY,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    produto_id INT NOT NULL REFERENCES produtos(id) ON DELETE CASCADE,
    tipo VARCHAR(20) NOT NULL CHECK (tipo IN ('ENTRADA', 'SAIDA', 'AJUSTE')),
    quantidade NUMERIC(15, 4) NOT NULL CHECK (quantidade > 0),
    custo_unitario NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    custo_medio_momento NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    valor_total NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    origem VARCHAR(50) NOT NULL DEFAULT 'MANUAL', -- MANUAL, COMPRA, VENDA
    referencia_origem_id INT, -- ID da compra/venda se houver
    justificativa TEXT,
    criado_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE produtos ADD COLUMN IF NOT EXISTS descricao TEXT;

-- Tabela de Ativos Imobilizados (bens registrados no Ativo)
CREATE TABLE IF NOT EXISTS ativos (
    id SERIAL PRIMARY KEY,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    codigo VARCHAR(50) NOT NULL,
    nome VARCHAR(150) NOT NULL,
    descricao TEXT,
    categoria VARCHAR(100),
    data_aquisicao DATE NOT NULL,
    valor_aquisicao NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (valor_aquisicao >= 0),
    valor_residual NUMERIC(15, 2) NOT NULL DEFAULT 0.00 CHECK (valor_residual >= 0),
    vida_util_meses INT NOT NULL DEFAULT 60 CHECK (vida_util_meses > 0),
    conta_ativo_id INT REFERENCES plano_contas(id),
    conta_depreciacao_id INT REFERENCES plano_contas(id),
    conta_despesa_id INT REFERENCES plano_contas(id),
    conta_contrapartida_id INT REFERENCES plano_contas(id),
    lancamento_aquisicao_id INT REFERENCES lancamentos(id),
    status VARCHAR(20) NOT NULL DEFAULT 'EM_USO' CHECK (status IN ('EM_USO', 'BAIXADO')),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    atualizado_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_ativo_codigo_empresa UNIQUE (empresa_id, codigo)
);

-- Histórico de depreciações contabilizadas por ativo
CREATE TABLE IF NOT EXISTS depreciacoes_ativos (
    id SERIAL PRIMARY KEY,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    ativo_id INT NOT NULL REFERENCES ativos(id) ON DELETE CASCADE,
    lancamento_id INT REFERENCES lancamentos(id),
    competencia DATE NOT NULL,
    valor_depreciacao NUMERIC(15, 2) NOT NULL CHECK (valor_depreciacao > 0),
    valor_acumulado NUMERIC(15, 2) NOT NULL DEFAULT 0.00,
    criado_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_depreciacao_ativo_competencia UNIQUE (ativo_id, competencia)
);

--Tabelas de Vendas
CREATE TABLE IF NOT EXISTS vendas (
    id SERIAL PRIMARY KEY,
    empresa_id INTEGER NOT NULL REFERENCES empresas(id),
    cliente_id INTEGER NOT NULL REFERENCES clientes(id),
    data_venda DATE NOT NULL DEFAULT CURRENT_DATE,
    numero_nf VARCHAR(100),
    condicao_pagamento VARCHAR(20) NOT NULL,
    conta_financeira_id INTEGER REFERENCES plano_contas(id),
    valor_total NUMERIC(15, 4) NOT NULL DEFAULT 0,
    valor_cmv NUMERIC(15, 4) NOT NULL DEFAULT 0,
    observacoes TEXT,
    lancamento_id INTEGER REFERENCES lancamentos(id),
    criado_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_vendas_condicao
        CHECK (condicao_pagamento IN ('AVISTA', 'APRAZO'))
);

CREATE TABLE IF NOT EXISTS itens_venda (
    id SERIAL PRIMARY KEY,
    venda_id INTEGER NOT NULL REFERENCES vendas(id) ON DELETE CASCADE,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    quantidade NUMERIC(15, 4) NOT NULL,
    preco_unitario NUMERIC(15, 4) NOT NULL,
    custo_unitario NUMERIC(15, 4) NOT NULL,
    valor_total NUMERIC(15, 4) NOT NULL,
    custo_total NUMERIC(15, 4) NOT NULL,

    CONSTRAINT chk_itens_venda_quantidade
        CHECK (quantidade > 0),

    CONSTRAINT chk_itens_venda_preco
        CHECK (preco_unitario >= 0),

    CONSTRAINT chk_itens_venda_custo
        CHECK (custo_unitario >= 0)
);

--Tabelas de Compras
-- O módulo de Compras (backend/src/routes/compras.js) depende destas duas
-- tabelas. Elas faltavam neste schema, então um banco criado só com este
-- arquivo subia sem o módulo de Compras funcionar.
CREATE TABLE IF NOT EXISTS compras (
    id SERIAL PRIMARY KEY,
    empresa_id INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    fornecedor_id INTEGER NOT NULL REFERENCES fornecedores(id),
    data_compra DATE NOT NULL DEFAULT CURRENT_DATE,
    numero_nf VARCHAR(50),
    condicao_pagamento VARCHAR(20) NOT NULL,
    -- Contrapartida: Caixa ou Bancos à vista, Fornecedores a prazo.
    conta_financeira_id INTEGER REFERENCES plano_contas(id),
    valor_total NUMERIC(15, 4) NOT NULL DEFAULT 0.0000,
    observacoes TEXT,
    lancamento_id INTEGER REFERENCES lancamentos(id),
    criado_at TIMESTAMP WITHOUT TIME ZONE DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_compras_condicao
        CHECK (condicao_pagamento IN ('AVISTA', 'APRAZO'))
);

CREATE TABLE IF NOT EXISTS itens_compra (
    id SERIAL PRIMARY KEY,
    compra_id INTEGER NOT NULL REFERENCES compras(id) ON DELETE CASCADE,
    produto_id INTEGER NOT NULL REFERENCES produtos(id),
    quantidade NUMERIC(15, 4) NOT NULL,
    custo_unitario NUMERIC(15, 4) NOT NULL,
    valor_total NUMERIC(15, 4) NOT NULL,

    CONSTRAINT chk_itens_compra_quantidade
        CHECK (quantidade > 0),

    CONSTRAINT chk_itens_compra_custo
        CHECK (custo_unitario >= 0)
);

-- Índices de performance e segurança
CREATE INDEX IF NOT EXISTS idx_produtos_empresa ON produtos(empresa_id);
CREATE INDEX IF NOT EXISTS idx_mov_estoque_empresa_produto ON movimentacoes_estoque(empresa_id, produto_id);
CREATE INDEX IF NOT EXISTS idx_ativos_empresa ON ativos(empresa_id);
CREATE INDEX IF NOT EXISTS idx_depreciacoes_ativos_empresa ON depreciacoes_ativos(empresa_id, ativo_id);
CREATE INDEX IF NOT EXISTS idx_lancamentos_empresa_data ON lancamentos (empresa_id, data);
CREATE INDEX IF NOT EXISTS idx_lancamentos_empresa_data_numero ON lancamentos (empresa_id, data, numero);
CREATE INDEX IF NOT EXISTS idx_lancamento_linhas_conta ON lancamento_linhas (conta_id);
CREATE INDEX IF NOT EXISTS idx_lancamento_linhas_lancamento ON lancamento_linhas (lancamento_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_lancamentos_idempotencia ON lancamentos (empresa_id, chave_idempotencia) WHERE chave_idempotencia IS NOT NULL;

--Index Vendas
CREATE INDEX IF NOT EXISTS idx_vendas_empresa_data
    ON vendas (empresa_id, data_venda DESC);

CREATE INDEX IF NOT EXISTS idx_vendas_cliente
    ON vendas (cliente_id);

CREATE INDEX IF NOT EXISTS idx_itens_venda_venda
    ON itens_venda (venda_id);

-- Uma única carga de saldos iniciais ativa por empresa.
CREATE UNIQUE INDEX IF NOT EXISTS uq_saldo_inicial_ativo ON lancamentos (empresa_id) WHERE tipo_origem = 'SALDO_INICIAL' AND deleted_at IS NULL;