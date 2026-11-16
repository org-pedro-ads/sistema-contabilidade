const db = require('../config/db');
const { verificarToken } = require('../services/auth');

// Exige um Bearer token válido e carrega o usuário em req.usuario.
async function autenticar(req, res, next) {
  const header = req.headers.authorization || '';
  const [tipo, token] = header.split(' ');

  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Autenticação necessária.' });
  }

  const payload = verificarToken(token);
  if (!payload) {
    return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
  }

  try {
    const result = await db.query(
      'SELECT id, nome, email, created_at FROM usuarios WHERE id = $1 AND ativo = TRUE AND deleted_at IS NULL',
      [payload.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Sessão inválida ou expirada.' });
    }

    req.usuario = result.rows[0];
    return next();
  } catch (error) {
    console.error('Erro ao validar sessão:', error);
    return res.status(500).json({ error: 'Erro interno ao validar a sessão.' });
  }
}

// Garante que o usuário autenticado tem vínculo com a empresa da rota.
// Funciona tanto para :id quanto para :empresa_id.
async function exigirEmpresa(req, res, next) {
  if (req.empresa) return next();

  const empresaId = Number(req.params.id || req.params.empresa_id);

  if (!Number.isInteger(empresaId) || empresaId <= 0) {
    return res.status(400).json({ error: 'Identificador de empresa inválido.' });
  }

  try {
    const result = await db.query(
      `SELECT e.id, e.nome, e.cnpj, eu.papel
         FROM empresas e
         JOIN empresa_usuarios eu ON eu.empresa_id = e.id
        WHERE e.id = $1 AND eu.usuario_id = $2 AND e.deleted_at IS NULL`,
      [empresaId, req.usuario.id]
    );

    if (result.rows.length === 0) {
      return res.status(403).json({ error: 'Você não tem acesso a esta empresa.' });
    }

    req.empresa = result.rows[0];
    return next();
  } catch (error) {
    console.error('Erro ao validar acesso à empresa:', error);
    return res.status(500).json({ error: 'Erro interno ao validar o acesso à empresa.' });
  }
}

module.exports = { autenticar, exigirEmpresa };
