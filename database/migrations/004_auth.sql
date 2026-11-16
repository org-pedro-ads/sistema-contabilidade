-- Autenticação de usuários e vínculo multiempresa.
-- Aplicar em bancos existentes: psql -U postgres -d contabilidade -f database/migrations/004_auth.sql

BEGIN;

-- 1. Credenciais e estado do usuário.
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS senha_hash VARCHAR(100);
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE usuarios ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMP;

-- E-mail é único sem diferenciar maiúsculas/minúsculas.
CREATE UNIQUE INDEX IF NOT EXISTS uq_usuarios_email_lower ON usuarios (LOWER(email));

-- 2. Vínculo entre usuários e empresas (um usuário pode operar várias empresas).
CREATE TABLE IF NOT EXISTS empresa_usuarios (
    usuario_id INT NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    empresa_id INT NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
    papel VARCHAR(20) NOT NULL DEFAULT 'owner'
        CHECK (papel IN ('owner', 'admin', 'colaborador')),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (usuario_id, empresa_id)
);

CREATE INDEX IF NOT EXISTS idx_empresa_usuarios_empresa ON empresa_usuarios (empresa_id);

COMMIT;
