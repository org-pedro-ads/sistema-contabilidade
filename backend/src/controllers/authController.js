const db = require('../config/db');
const { hashSenha, verificarSenha, gerarToken } = require('../services/auth');
const { inserirPlanoPadrao } = require('../services/planoContasPadrao');
const {
  TAMANHO_MINIMO_SENHA,
  normalizarEmail,
  emailValido,
  senhaValida,
  normalizarCnpj,
  cnpjValido
} = require('../utils/validacao');

const SQL_EMPRESAS = `
  SELECT e.id, e.nome, e.cnpj, eu.papel
    FROM empresas e
    JOIN empresa_usuarios eu ON eu.empresa_id = e.id
   WHERE eu.usuario_id = $1 AND e.deleted_at IS NULL
   ORDER BY e.nome ASC, e.id ASC`;

const dadosUsuario = (usuario) => ({
  id: usuario.id,
  nome: usuario.nome,
  email: usuario.email,
  created_at: usuario.created_at
});

async function empresasDoUsuario(usuarioId, clientOrDb = db) {
  const result = await clientOrDb.query(SQL_EMPRESAS, [usuarioId]);
  return result.rows;
}

function montarSessao(usuario, empresas) {
  return {
    token: gerarToken(usuario.id),
    usuario: dadosUsuario(usuario),
    empresas
  };
}

// POST /api/v1/auth/registro
const registrar = async (req, res) => {
  const nome = typeof req.body.nome === 'string' ? req.body.nome.trim() : '';
  const email = normalizarEmail(req.body.email);
  const senha = req.body.senha;
  const empresa = req.body.empresa || {};
  const nomeEmpresa = typeof empresa.nome === 'string' ? empresa.nome.trim() : '';
  const cnpj = typeof empresa.cnpj === 'string' ? empresa.cnpj.trim() : '';
  const cnpjNormalizado = normalizarCnpj(cnpj);

  if (!nome) {
    return res.status(400).json({ error: 'Informe seu nome.' });
  }
  if (!emailValido(email)) {
    return res.status(400).json({ error: 'Informe um e-mail válido.' });
  }
  if (!senhaValida(senha)) {
    return res.status(400).json({ error: `A senha deve ter pelo menos ${TAMANHO_MINIMO_SENHA} caracteres.` });
  }
  if (!nomeEmpresa) {
    return res.status(400).json({ error: 'Informe o nome da empresa.' });
  }
  if (cnpjNormalizado && !cnpjValido(cnpjNormalizado)) {
    return res.status(400).json({ error: 'O CNPJ deve ter 14 dígitos.' });
  }

  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');

    const emailExistente = await client.query(
      'SELECT id FROM usuarios WHERE LOWER(email) = $1 AND deleted_at IS NULL',
      [email]
    );
    if (emailExistente.rows.length > 0) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Já existe uma conta com este e-mail.' });
    }

    if (cnpjNormalizado) {
      const cnpjExistente = await client.query(
        `SELECT id FROM empresas
          WHERE deleted_at IS NULL
            AND REGEXP_REPLACE(COALESCE(cnpj, ''), '[^0-9]', '', 'g') = $1`,
        [cnpjNormalizado]
      );
      if (cnpjExistente.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Este CNPJ já está cadastrado em outra empresa.' });
      }
    }

    const senhaHash = await hashSenha(senha);

    const usuarioResult = await client.query(
      `INSERT INTO usuarios (nome, email, senha_hash)
       VALUES ($1, $2, $3)
       RETURNING id, nome, email, created_at`,
      [nome, email, senhaHash]
    );
    const usuario = usuarioResult.rows[0];

    const empresaResult = await client.query(
      `INSERT INTO empresas (nome, cnpj) VALUES ($1, $2)
       RETURNING id, nome, cnpj`,
      [nomeEmpresa, cnpj || null]
    );
    const novaEmpresa = empresaResult.rows[0];

    await client.query(
      `INSERT INTO empresa_usuarios (usuario_id, empresa_id, papel)
       VALUES ($1, $2, 'owner')`,
      [usuario.id, novaEmpresa.id]
    );

    await inserirPlanoPadrao(client, novaEmpresa.id);

    await client.query('COMMIT');

    const empresas = await empresasDoUsuario(usuario.id);
    return res.status(201).json(montarSessao(usuario, empresas));
  } catch (error) {
    await client.query('ROLLBACK');

    if (error.code === '23505') {
      return res.status(409).json({ error: 'E-mail ou CNPJ já cadastrado.' });
    }

    console.error('Erro ao registrar usuário:', error);
    return res.status(500).json({ error: 'Erro interno ao criar a conta.' });
  } finally {
    client.release();
  }
};

// POST /api/v1/auth/login
const login = async (req, res) => {
  const email = normalizarEmail(req.body.email);
  const senha = req.body.senha;

  if (!emailValido(email) || typeof senha !== 'string' || senha.length === 0) {
    return res.status(400).json({ error: 'Informe e-mail e senha.' });
  }

  try {
    const result = await db.query(
      `SELECT id, nome, email, senha_hash, created_at
         FROM usuarios
        WHERE LOWER(email) = $1 AND ativo = TRUE AND deleted_at IS NULL
        LIMIT 1`,
      [email]
    );

    const usuario = result.rows[0];
    const senhaConfere = usuario ? await verificarSenha(senha, usuario.senha_hash) : false;

    if (!usuario || !senhaConfere) {
      return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    }

    const empresas = await empresasDoUsuario(usuario.id);
    return res.status(200).json(montarSessao(usuario, empresas));
  } catch (error) {
    console.error('Erro ao autenticar usuário:', error);
    return res.status(500).json({ error: 'Erro interno ao entrar.' });
  }
};

// GET /api/v1/auth/me (requer autenticação)
const me = async (req, res) => {
  try {
    const empresas = await empresasDoUsuario(req.usuario.id);
    return res.status(200).json({ usuario: dadosUsuario(req.usuario), empresas });
  } catch (error) {
    console.error('Erro ao carregar sessão:', error);
    return res.status(500).json({ error: 'Erro interno ao carregar a sessão.' });
  }
};

// POST /api/v1/auth/logout — o token é descartado pelo cliente.
const logout = async (req, res) => {
  res.status(204).end();
};

module.exports = {
  registrar,
  login,
  me,
  logout
};
