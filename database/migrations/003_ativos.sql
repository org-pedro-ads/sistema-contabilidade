-- Módulo de Ativos Imobilizados.
-- Aplicar sobre um banco existente SEM reexecutar database/schema.sql.
-- Idempotente: pode ser executado mais de uma vez com segurança.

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
    status VARCHAR(20) NOT NULL DEFAULT 'EM_USO' CHECK (status IN ('EM_USO', 'BAIXADO')),
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    atualizado_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uk_ativo_codigo_empresa UNIQUE (empresa_id, codigo)
);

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

CREATE INDEX IF NOT EXISTS idx_ativos_empresa ON ativos(empresa_id);
CREATE INDEX IF NOT EXISTS idx_depreciacoes_ativos_empresa ON depreciacoes_ativos(empresa_id, ativo_id);
