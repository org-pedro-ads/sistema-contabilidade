const db = require('../config/db');
const { inserirPlanoPadrao } = require('../services/planoContasPadrao');
const { normalizarCnpj, cnpjValido } = require('../utils/validacao');

// Lista apenas as empresas vinculadas ao usuário autenticado.
const listarEmpresas = async (req, res) => {
  try {
    const result = await db.query(
      `SELECT e.id, e.nome, e.cnpj, e.created_at, eu.papel
         FROM empresas e
         JOIN empresa_usuarios eu ON eu.empresa_id = e.id
        WHERE eu.usuario_id = $1 AND e.deleted_at IS NULL
        ORDER BY e.nome ASC, e.id ASC`,
      [req.usuario.id]
    );

    res.status(200).json(result.rows);
  } catch (error) {
    console.error('Erro ao listar empresas:', error);
    res.status(500).json({ error: 'Erro interno ao buscar empresas.' });
  }
};

// Cria uma nova empresa para o usuário autenticado, já com o plano padrão.
const criarEmpresa = async (req, res) => {
  const { nome, cnpj } = req.body;

  if (!nome || typeof nome !== 'string' || nome.trim() === '') {
    return res.status(400).json({ error: 'O campo "nome" da empresa é obrigatório e não pode estar vazio.' });
  }

  const nomeLimpo = nome.trim();
  const cnpjNormalizado = normalizarCnpj(cnpj);
  const cnpjParaSalvar = cnpj && String(cnpj).trim() !== '' ? String(cnpj).trim() : null;

  if (cnpjNormalizado && !cnpjValido(cnpjNormalizado)) {
    return res.status(400).json({ error: 'O CNPJ deve ter 14 dígitos.' });
  }

  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');

    if (cnpjNormalizado) {
      const checkResult = await client.query(
        `SELECT id FROM empresas
          WHERE deleted_at IS NULL
            AND REGEXP_REPLACE(COALESCE(cnpj, ''), '[^0-9]', '', 'g') = $1`,
        [cnpjNormalizado]
      );

      if (checkResult.rows.length > 0) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Este CNPJ já está cadastrado em outra empresa.' });
      }
    }

    const result = await client.query(
      'INSERT INTO empresas (nome, cnpj) VALUES ($1, $2) RETURNING id, nome, cnpj, created_at',
      [nomeLimpo, cnpjParaSalvar]
    );
    const empresa = result.rows[0];

    await client.query(
      `INSERT INTO empresa_usuarios (usuario_id, empresa_id, papel)
       VALUES ($1, $2, 'owner')`,
      [req.usuario.id, empresa.id]
    );

    await inserirPlanoPadrao(client, empresa.id);

    await client.query('COMMIT');

    res.status(201).json({ ...empresa, papel: 'owner' });
  } catch (error) {
    await client.query('ROLLBACK');

    if (error.code === '23505') {
      return res.status(409).json({ error: 'Este CNPJ já está cadastrado em outra empresa.' });
    }

    console.error('Erro ao criar empresa:', error);
    res.status(500).json({ error: 'Erro interno ao criar empresa.' });
  } finally {
    client.release();
  }
};

// Busca uma empresa do usuário autenticado.
const buscarEmpresaPorId = async (req, res) => {
  const { id } = req.params;

  try {
    const result = await db.query(
      `SELECT e.id, e.nome, e.cnpj, e.created_at, eu.papel
         FROM empresas e
         JOIN empresa_usuarios eu ON eu.empresa_id = e.id
        WHERE e.id = $1 AND eu.usuario_id = $2 AND e.deleted_at IS NULL`,
      [id, req.usuario.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Empresa não encontrada.' });
    }

    res.status(200).json(result.rows[0]);
  } catch (error) {
    console.error('Erro ao buscar empresa:', error);
    res.status(500).json({ error: 'Erro interno ao buscar empresa.' });
  }
};

module.exports = {
  listarEmpresas,
  criarEmpresa,
  buscarEmpresaPorId
};
