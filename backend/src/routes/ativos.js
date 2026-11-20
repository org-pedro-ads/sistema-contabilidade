
const express = require('express');
const router = express.Router({ mergeParams: true });
const { pool } = require('../config/db');
const { processarLancamento } = require('../controllers/lancamentoController');

const STATUS_VALIDOS = ['EM_USO', 'BAIXADO'];

function arredondarMoeda(valor) {
  return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
}

function depreciacaoMensal(valorAquisicao, valorResidual, vidaUtilMeses) {
  const base = Number(valorAquisicao) - Number(valorResidual);
  if (base <= 0 || Number(vidaUtilMeses) <= 0) return 0;
  return arredondarMoeda(base / Number(vidaUtilMeses));
}

function competenciaValida(competencia) {
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(String(competencia || ''));
}

function ultimoDiaDaCompetencia(competencia) {
  const [ano, mes] = competencia.split('-').map(Number);
  return new Date(Date.UTC(ano, mes, 0)).toISOString().slice(0, 10);
}

function competenciaAtual() {
  const agora = new Date();
  return `${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}`;
}

function adicionarMes(competencia, quantidade = 1) {
  const [ano, mes] = competencia.split('-').map(Number);
  const data = new Date(Date.UTC(ano, mes - 1 + quantidade, 1));
  return `${data.getUTCFullYear()}-${String(data.getUTCMonth() + 1).padStart(2, '0')}`;
}

function dataParaISO(valor) {
  if (valor instanceof Date) {
    const dois = (numero) => String(numero).padStart(2, '0');
    return `${valor.getFullYear()}-${dois(valor.getMonth() + 1)}-${dois(valor.getDate())}`;
  }
  return String(valor || '').slice(0, 10);
}

async function verificarEmpresa(clientOrDb, empresaId) {
  const { rows } = await clientOrDb.query(
    'SELECT id FROM empresas WHERE id = $1 AND deleted_at IS NULL',
    [empresaId]
  );
  return rows.length > 0;
}

async function validarContasDaEmpresa(clientOrDb, empresaId, contas) {
  const ids = [...new Set(contas.filter((id) => id !== null && id !== undefined && id !== '').map(Number))];
  if (ids.length === 0) return;

  const { rows } = await clientOrDb.query(
    `SELECT id, tipo, ativo FROM plano_contas
      WHERE empresa_id = $1 AND id = ANY($2::int[]) AND deleted_at IS NULL`,
    [empresaId, ids]
  );

  if (rows.length !== ids.length) throw new Error('Uma das contas contábeis informadas não pertence a esta empresa.');
  const inativa = rows.find((conta) => !conta.ativo);
  if (inativa) throw new Error('Não é permitido vincular uma conta contábil inativa ao ativo.');

  const porId = new Map(rows.map((conta) => [Number(conta.id), conta]));
  const contaAtivo = contas[0] ? porId.get(Number(contas[0])) : null;
  if (contaAtivo && contaAtivo.tipo !== 'Ativo') throw new Error('A conta do bem deve ser uma conta do tipo Ativo.');
  const contaDepreciacao = contas[1] ? porId.get(Number(contas[1])) : null;
  if (contaDepreciacao && contaDepreciacao.tipo !== 'Ativo') throw new Error('A conta de depreciação acumulada deve ser uma conta do tipo Ativo.');
  const contaDespesa = contas[2] ? porId.get(Number(contas[2])) : null;
  if (contaDespesa && contaDespesa.tipo !== 'Despesa') throw new Error('A conta de despesa com depreciação deve ser uma conta do tipo Despesa.');
  const contaContrapartida = contas[3] ? porId.get(Number(contas[3])) : null;
  if (contaContrapartida && !['Ativo', 'Passivo', 'Patrimônio Líquido'].includes(contaContrapartida.tipo)) {
    throw new Error('A conta de contrapartida da aquisição deve ser de Ativo, Passivo ou Patrimônio Líquido.');
  }
}

function validarDadosAtivo({ codigo, nome, data_aquisicao, valor_aquisicao, valor_residual, vida_util_meses, status }) {
  if (!codigo || !String(codigo).trim()) return 'O código do ativo é obrigatório.';
  if (!nome || !String(nome).trim()) return 'O nome do ativo é obrigatório.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data_aquisicao || '')) || Number.isNaN(new Date(`${data_aquisicao}T00:00:00Z`).getTime())) {
    return 'Informe uma data de aquisição válida.';
  }
  if (valor_aquisicao === undefined || Number.isNaN(Number(valor_aquisicao)) || Number(valor_aquisicao) <= 0) return 'O valor de aquisição deve ser maior que zero.';
  if (valor_residual !== undefined && (Number.isNaN(Number(valor_residual)) || Number(valor_residual) < 0)) return 'O valor residual não pode ser negativo.';
  if (Number(valor_residual || 0) >= Number(valor_aquisicao)) return 'O valor residual deve ser menor que o valor de aquisição.';
  if (!Number.isInteger(Number(vida_util_meses)) || Number(vida_util_meses) <= 0) return 'A vida útil deve ser informada em meses e ser maior que zero.';
  if (status && !STATUS_VALIDOS.includes(status)) return 'Situação do ativo inválida.';
  return null;
}

// 1. Listar ativos, acumulado e próxima competência permitida.
router.get('/ativos', async (req, res) => {
  const { empresa_id } = req.params;
  const { busca, categoria, status, ativo } = req.query;
  try {
    if (!await verificarEmpresa(pool, empresa_id)) return res.status(404).json({ error: 'Empresa não encontrada.' });

    let query = `
      SELECT a.*,
             to_char(a.data_aquisicao, 'YYYY-MM-DD') AS data_aquisicao_formatada,
             COALESCE(d.depreciacao_acumulada, 0) AS depreciacao_acumulada,
             (a.valor_aquisicao - COALESCE(d.depreciacao_acumulada, 0)) AS valor_contabil,
             d.ultima_competencia,
             CASE WHEN d.ultima_competencia IS NULL
                  THEN to_char((date_trunc('month', a.data_aquisicao) + interval '1 month')::date, 'YYYY-MM')
                  ELSE to_char((date_trunc('month', d.ultima_competencia) + interval '1 month')::date, 'YYYY-MM')
             END AS proxima_competencia,
             to_char((date_trunc('month', a.data_aquisicao) + interval '1 month')::date, 'YYYY-MM') AS inicio_depreciacao,
             pc.codigo AS conta_ativo_codigo, pc.nome AS conta_ativo_nome,
             pcd.codigo AS conta_depreciacao_codigo, pcd.nome AS conta_depreciacao_nome,
             pcs.codigo AS conta_despesa_codigo, pcs.nome AS conta_despesa_nome
        FROM ativos a
        LEFT JOIN LATERAL (
          SELECT SUM(dp.valor_depreciacao) AS depreciacao_acumulada,
                 MAX(dp.competencia) AS ultima_competencia
            FROM depreciacoes_ativos dp
           WHERE dp.ativo_id = a.id AND dp.empresa_id = a.empresa_id
        ) d ON TRUE
        LEFT JOIN plano_contas pc ON pc.id = a.conta_ativo_id
        LEFT JOIN plano_contas pcd ON pcd.id = a.conta_depreciacao_id
        LEFT JOIN plano_contas pcs ON pcs.id = a.conta_despesa_id
       WHERE a.empresa_id = $1`;
    const params = [empresa_id];
    let paramIndex = 2;
    if (busca) { query += ` AND (a.nome ILIKE $${paramIndex} OR a.codigo ILIKE $${paramIndex})`; params.push(`%${busca}%`); paramIndex++; }
    if (categoria) { query += ` AND a.categoria = $${paramIndex}`; params.push(categoria); paramIndex++; }
    if (status) { query += ` AND a.status = $${paramIndex}`; params.push(status); paramIndex++; }
    if (ativo !== undefined) { query += ` AND a.ativo = $${paramIndex}`; params.push(ativo === 'true'); paramIndex++; }
    query += ' ORDER BY a.nome ASC';

    const { rows } = await pool.query(query, params);
    const ativos = rows.map((item) => ({
      ...item,
      depreciacao_mensal: depreciacaoMensal(item.valor_aquisicao, item.valor_residual, item.vida_util_meses)
    }));
    res.json({ ativos });
  } catch (error) {
    console.error('Erro ao listar ativos:', error);
    res.status(500).json({ error: 'Erro interno ao buscar ativos.' });
  }
});

// 2. Cadastrar ativo e contabilizar a aquisição.
router.post('/ativos', async (req, res) => {
  const { empresa_id } = req.params;
  const {
    codigo, nome, descricao, categoria, data_aquisicao, valor_aquisicao, valor_residual, vida_util_meses,
    conta_ativo_id, conta_depreciacao_id, conta_despesa_id, conta_contrapartida_id, status
  } = req.body;
  const erro = validarDadosAtivo({ codigo, nome, data_aquisicao, valor_aquisicao, valor_residual, vida_util_meses, status });
  if (erro) return res.status(400).json({ error: erro });
  if (!conta_ativo_id) return res.status(400).json({ error: 'Vincule a conta do bem (Ativo) para contabilizar a aquisição.' });
  if (!conta_contrapartida_id) return res.status(400).json({ error: 'Vincule a conta de contrapartida da aquisição (Caixa/Bancos, Fornecedores ou Capital Social).' });
  if (Number(conta_ativo_id) === Number(conta_contrapartida_id)) return res.status(400).json({ error: 'A conta do bem e a conta de contrapartida devem ser diferentes.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (!await verificarEmpresa(client, empresa_id)) throw { status: 404, message: 'Empresa não encontrada.' };
    await validarContasDaEmpresa(client, empresa_id, [conta_ativo_id, conta_depreciacao_id, conta_despesa_id, conta_contrapartida_id]);

    const { rows } = await client.query(
      `INSERT INTO ativos
         (empresa_id, codigo, nome, descricao, categoria, data_aquisicao, valor_aquisicao, valor_residual,
          vida_util_meses, conta_ativo_id, conta_depreciacao_id, conta_despesa_id, conta_contrapartida_id, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [empresa_id, String(codigo).trim(), String(nome).trim(), descricao || null, categoria || null, data_aquisicao,
        arredondarMoeda(valor_aquisicao), arredondarMoeda(valor_residual || 0), Number(vida_util_meses), conta_ativo_id,
        conta_depreciacao_id || null, conta_despesa_id || null, conta_contrapartida_id, status || 'EM_USO']
    );
    const ativo = rows[0];
    const lancamento = await processarLancamento({
      empresaId: empresa_id, data: data_aquisicao,
      historico: `Aquisição do ativo ${String(codigo).trim()} - ${String(nome).trim()}`,
      linhas: [
        { conta_id: conta_ativo_id, tipo: 'D', valor: arredondarMoeda(valor_aquisicao) },
        { conta_id: conta_contrapartida_id, tipo: 'C', valor: arredondarMoeda(valor_aquisicao) }
      ],
      tipoOrigem: 'AQUISICAO_ATIVO',
      chaveIdempotencia: `AQUISICAO_ATIVO:${empresa_id}:${String(codigo).trim()}`.slice(0, 100),
      clientExterno: client
    });
    await client.query('UPDATE ativos SET lancamento_aquisicao_id = $1 WHERE id = $2 AND empresa_id = $3', [lancamento.id, ativo.id, empresa_id]);
    ativo.lancamento_aquisicao_id = lancamento.id;
    await client.query('COMMIT');
    res.status(201).json({ message: 'Ativo cadastrado e aquisição contabilizada com sucesso!', ativo, lancamento });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') return res.status(409).json({ error: 'Já existe um ativo com este código nesta empresa.' });
    res.status(error.status || 400).json({ error: error.message || 'Erro ao cadastrar ativo.' });
  } finally {
    client.release();
  }
});

// 3. Editar ativo. Dados que alteram a base contábil ficam bloqueados após a primeira depreciação.
router.put('/ativos/:id', async (req, res) => {
  const { empresa_id, id } = req.params;
  const {
    codigo, nome, descricao, categoria, data_aquisicao, valor_aquisicao, valor_residual, vida_util_meses,
    conta_ativo_id, conta_depreciacao_id, conta_despesa_id, conta_contrapartida_id, status
  } = req.body;
  const erro = validarDadosAtivo({ codigo, nome, data_aquisicao, valor_aquisicao, valor_residual, vida_util_meses, status });
  if (erro) return res.status(400).json({ error: erro });
  if (conta_ativo_id && conta_contrapartida_id && Number(conta_ativo_id) === Number(conta_contrapartida_id)) {
    return res.status(400).json({ error: 'A conta do bem e a conta de contrapartida devem ser diferentes.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const ativoRes = await client.query('SELECT * FROM ativos WHERE id = $1 AND empresa_id = $2 FOR UPDATE', [id, empresa_id]);
    if (ativoRes.rows.length === 0) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Ativo não encontrado.' }); }
    const atual = ativoRes.rows[0];
    const depRes = await client.query('SELECT COUNT(*)::int AS total FROM depreciacoes_ativos WHERE ativo_id = $1 AND empresa_id = $2', [id, empresa_id]);
    if (depRes.rows[0].total > 0) {
      const mudouBase = dataParaISO(atual.data_aquisicao) !== data_aquisicao
        || arredondarMoeda(atual.valor_aquisicao) !== arredondarMoeda(valor_aquisicao)
        || arredondarMoeda(atual.valor_residual) !== arredondarMoeda(valor_residual || 0)
        || Number(atual.vida_util_meses) !== Number(vida_util_meses)
        || Number(atual.conta_ativo_id || 0) !== Number(conta_ativo_id || 0)
        || Number(atual.conta_depreciacao_id || 0) !== Number(conta_depreciacao_id || 0)
        || Number(atual.conta_despesa_id || 0) !== Number(conta_despesa_id || 0)
        || Number(atual.conta_contrapartida_id || 0) !== Number(conta_contrapartida_id || 0);
      if (mudouBase) throw { status: 409, message: 'Este ativo já possui depreciações contabilizadas. Data, valores, vida útil e contas contábeis não podem ser alterados para preservar o histórico. Faça uma baixa e cadastre outro ativo se precisar corrigir esses dados.' };
    }

    await validarContasDaEmpresa(client, empresa_id, [conta_ativo_id, conta_depreciacao_id, conta_despesa_id, conta_contrapartida_id]);
    const { rows } = await client.query(
      `UPDATE ativos SET codigo=$1, nome=$2, descricao=$3, categoria=$4, data_aquisicao=$5,
          valor_aquisicao=$6, valor_residual=$7, vida_util_meses=$8, conta_ativo_id=$9,
          conta_depreciacao_id=$10, conta_despesa_id=$11,
          conta_contrapartida_id=COALESCE($12, conta_contrapartida_id), status=$13,
          atualizado_at=CURRENT_TIMESTAMP
       WHERE id=$14 AND empresa_id=$15 RETURNING *`,
      [String(codigo).trim(), String(nome).trim(), descricao || null, categoria || null, data_aquisicao,
        arredondarMoeda(valor_aquisicao), arredondarMoeda(valor_residual || 0), Number(vida_util_meses),
        conta_ativo_id || null, conta_depreciacao_id || null, conta_despesa_id || null,
        conta_contrapartida_id || null, status || 'EM_USO', id, empresa_id]
    );
    await client.query('COMMIT');
    res.json({ message: 'Ativo atualizado com sucesso!', ativo: rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    if (error.code === '23505') return res.status(409).json({ error: 'Já existe outro ativo com este código nesta empresa.' });
    res.status(error.status || 400).json({ error: error.message || 'Erro ao atualizar ativo.' });
  } finally {
    client.release();
  }
});

// 4. Alternar situação (Ativar / Inativar).
router.patch('/ativos/:id/toggle-ativo', async (req, res) => {
  const { empresa_id, id } = req.params;
  const { ativo } = req.body;
  try {
    const { rows } = await pool.query(
      `UPDATE ativos SET ativo=$1, atualizado_at=CURRENT_TIMESTAMP WHERE id=$2 AND empresa_id=$3 RETURNING *`,
      [Boolean(ativo), id, empresa_id]
    );
    if (rows.length === 0) return res.status(404).json({ error: 'Ativo não encontrado.' });
    res.json({ message: `Ativo ${ativo ? 'ativado' : 'inativado'} com sucesso!`, ativo: rows[0] });
  } catch (error) {
    console.error('Erro ao alterar situação do ativo:', error);
    res.status(500).json({ error: 'Erro ao alterar a situação do ativo.' });
  }
});

// 5. Histórico de depreciações.
router.get('/ativos/:id/depreciacoes', async (req, res) => {
  const { empresa_id, id } = req.params;
  try {
    const { rows } = await pool.query(
      `SELECT dp.id, to_char(dp.competencia, 'YYYY-MM') AS competencia,
              dp.valor_depreciacao, dp.valor_acumulado, dp.lancamento_id,
              l.numero AS lancamento_numero, dp.criado_at
         FROM depreciacoes_ativos dp
         LEFT JOIN lancamentos l ON l.id=dp.lancamento_id AND l.empresa_id=dp.empresa_id
        WHERE dp.ativo_id=$1 AND dp.empresa_id=$2
        ORDER BY dp.competencia DESC`,
      [id, empresa_id]
    );
    res.json({ depreciacoes: rows });
  } catch (error) {
    console.error('Erro ao listar depreciações:', error);
    res.status(500).json({ error: 'Erro ao buscar depreciações do ativo.' });
  }
});

// 6. Contabilizar uma competência, atomicamente e em sequência mensal.
router.post('/ativos/:id/depreciar', async (req, res) => {
  const { empresa_id, id } = req.params;
  const competencia = req.body && req.body.competencia ? String(req.body.competencia) : competenciaAtual();
  if (!competenciaValida(competencia)) return res.status(400).json({ error: 'Competência inválida. Use o formato YYYY-MM.' });

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Mesmo bloqueio usado pelo processarLancamento para serializar operações da empresa.
    const empresa = await client.query('SELECT id FROM empresas WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [empresa_id]);
    if (empresa.rows.length === 0) throw { status: 404, message: 'Empresa não encontrada.' };

    const ativoRes = await client.query('SELECT * FROM ativos WHERE id=$1 AND empresa_id=$2 FOR UPDATE', [id, empresa_id]);
    if (ativoRes.rows.length === 0) throw { status: 404, message: 'Ativo não encontrado.' };
    const ativo = ativoRes.rows[0];

    if (!ativo.ativo || ativo.status === 'BAIXADO') throw { status: 400, message: 'Não é possível depreciar um ativo inativo ou baixado.' };
    if (!ativo.conta_depreciacao_id || !ativo.conta_despesa_id) {
      throw { status: 400, message: 'Vincule a conta de depreciação acumulada e a conta de despesa com depreciação antes de contabilizar.' };
    }

    const inicioDepreciacao = adicionarMes(dataParaISO(ativo.data_aquisicao).slice(0, 7));
    if (competencia < inicioDepreciacao) {
      throw { status: 400, message: `A depreciação começa no mês seguinte à aquisição. A primeira competência permitida é ${inicioDepreciacao}.` };
    }
    if (competencia > competenciaAtual()) throw { status: 400, message: 'Não é permitido contabilizar depreciações de competências futuras.' };

    const historicoRes = await client.query(
      `SELECT to_char(competencia, 'YYYY-MM') AS competencia
         FROM depreciacoes_ativos WHERE ativo_id=$1 AND empresa_id=$2
        ORDER BY competencia ASC`,
      [id, empresa_id]
    );
    const competenciasRegistradas = historicoRes.rows.map((r) => r.competencia);
    let proximaCompetencia = inicioDepreciacao;
    for (const registrada of competenciasRegistradas) {
      if (registrada !== proximaCompetencia) {
        throw { status: 409, message: `O histórico possui uma lacuna na competência ${proximaCompetencia}. Regularize o histórico antes de continuar.` };
      }
      proximaCompetencia = adicionarMes(proximaCompetencia);
    }
    if (competencia !== proximaCompetencia) {
      throw { status: 409, message: `A próxima competência a contabilizar é ${proximaCompetencia}. Não é permitido pular competências nem repetir períodos.` };
    }

    const acumuladoRes = await client.query(
      'SELECT COALESCE(SUM(valor_depreciacao),0) AS acumulado FROM depreciacoes_ativos WHERE ativo_id=$1 AND empresa_id=$2',
      [id, empresa_id]
    );
    const valorBase = arredondarMoeda(Number(ativo.valor_aquisicao) - Number(ativo.valor_residual));
    const acumuladoAtual = arredondarMoeda(acumuladoRes.rows[0].acumulado);
    const saldoDepreciavel = arredondarMoeda(valorBase - acumuladoAtual);
    if (saldoDepreciavel <= 0) throw { status: 409, message: 'Este ativo já está totalmente depreciado.' };

    const mensal = depreciacaoMensal(ativo.valor_aquisicao, ativo.valor_residual, ativo.vida_util_meses);
    const valorDepreciacao = arredondarMoeda(Math.min(mensal, saldoDepreciavel));
    const novoAcumulado = arredondarMoeda(acumuladoAtual + valorDepreciacao);
    if (valorDepreciacao <= 0) throw { status: 400, message: 'Não há valor disponível para depreciar nesta competência.' };

    const lancamento = await processarLancamento({
      empresaId: empresa_id,
      data: ultimoDiaDaCompetencia(competencia),
      historico: `Depreciação ${ativo.codigo} - ${ativo.nome} (${competencia})`,
      linhas: [
        { conta_id: ativo.conta_despesa_id, tipo: 'D', valor: valorDepreciacao },
        { conta_id: ativo.conta_depreciacao_id, tipo: 'C', valor: valorDepreciacao }
      ],
      tipoOrigem: 'DEPRECIACAO',
      chaveIdempotencia: `DEPRECIACAO:${ativo.id}:${competencia}`.slice(0, 100),
      clientExterno: client
    });

    await client.query(
      `INSERT INTO depreciacoes_ativos
         (empresa_id, ativo_id, lancamento_id, competencia, valor_depreciacao, valor_acumulado)
       VALUES ($1,$2,$3,$4::date,$5,$6)`,
      [empresa_id, ativo.id, lancamento.id, `${competencia}-01`, valorDepreciacao, novoAcumulado]
    );

    await client.query('COMMIT');
    res.status(201).json({
      message: `Depreciação de ${competencia} contabilizada com sucesso.`,
      competencia,
      valor_depreciacao: valorDepreciacao,
      valor_acumulado: novoAcumulado,
      proxima_competencia: adicionarMes(competencia),
      lancamento
    });
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Erro ao contabilizar depreciação:', error);
    if (error.code === '23505') return res.status(409).json({ error: 'Esta competência já possui uma depreciação registrada para o ativo.' });
    res.status(error.status || 400).json({ error: error.message || 'Erro ao contabilizar depreciação.' });
  } finally {
    client.release();
  }
});

module.exports = router;
