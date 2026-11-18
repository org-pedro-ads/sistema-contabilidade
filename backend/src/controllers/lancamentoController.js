
const db = require('../config/db');
const { dataHoje, dataValida } = require('../utils/datas');
const { normalizarLinhas, centavosParaSql } = require('../services/lancamentos/validacao');
const { paraCentavos, paraReais } = require('../services/relatorios/saldos');

const CAMPOS_LANCAMENTO = `
  l.id,
  l.numero,
  to_char(l.data, 'YYYY-MM-DD') AS data,
  l.historico,
  l.tipo_origem,
  l.lancamento_origem_id,
  l.chave_idempotencia,
  l.created_at
`;

const TIPOS_PATRIMONIAIS = ['Ativo', 'Passivo', 'Patrimônio Líquido'];

function montarLancamento(cabecalho, linhas) {
  const linhasFormatadas = linhas
    .map((linha) => {
      const centavos = paraCentavos(linha.valor);

      return {
        id: linha.id,
        conta_id: linha.conta_id,
        conta_codigo: linha.conta_codigo,
        conta_nome: linha.conta_nome,
        conta_natureza: linha.conta_natureza,
        tipo: linha.tipo,
        valor: paraReais(centavos)
      };
    })
    .sort((a, b) => a.id - b.id);

  const totalDebitosCentavos = linhasFormatadas
    .filter((linha) => linha.tipo === 'D')
    .reduce((acc, linha) => acc + paraCentavos(linha.valor), 0);

  const totalCreditosCentavos = linhasFormatadas
    .filter((linha) => linha.tipo === 'C')
    .reduce((acc, linha) => acc + paraCentavos(linha.valor), 0);

  return {
    ...cabecalho,
    linhas: linhasFormatadas,
    totais: {
      debitos: paraReais(totalDebitosCentavos),
      creditos: paraReais(totalCreditosCentavos),
      equilibrado: totalDebitosCentavos === totalCreditosCentavos
    }
  };
}

const verificarEmpresa = async (clientOrDb, empresaId) => {
  const result = await clientOrDb.query(
    'SELECT id FROM empresas WHERE id = $1 AND deleted_at IS NULL',
    [empresaId]
  );

  return result.rows.length > 0;
};

async function buscarLancamentoCompleto(clientOrDb, empresaId, lancamentoId) {
  const result = await clientOrDb.query(
    `
      SELECT ${CAMPOS_LANCAMENTO},
             ll.id AS linha_id,
             ll.conta_id,
             pc.codigo AS conta_codigo,
             pc.nome AS conta_nome,
             pc.natureza AS conta_natureza,
             ll.tipo,
             ll.valor
      FROM lancamentos l
      JOIN lancamento_linhas ll ON ll.lancamento_id = l.id
      JOIN plano_contas pc ON pc.id = ll.conta_id
      WHERE l.id = $1
        AND l.empresa_id = $2
        AND l.deleted_at IS NULL
      ORDER BY ll.id
    `,
    [lancamentoId, empresaId]
  );

  if (result.rows.length === 0) return null;

  const linhas = result.rows.map((row) => ({
    id: row.linha_id,
    conta_id: row.conta_id,
    conta_codigo: row.conta_codigo,
    conta_nome: row.conta_nome,
    conta_natureza: row.conta_natureza,
    tipo: row.tipo,
    valor: row.valor
  }));

  const {
    linha_id,
    conta_id,
    conta_codigo,
    conta_nome,
    conta_natureza,
    tipo,
    valor,
    ...cabecalho
  } = result.rows[0];

  return montarLancamento(cabecalho, linhas);
}

async function registrarAuditoria(
  client,
  empresaId,
  tabela,
  registroId,
  operacao,
  anteriores,
  novos
) {
  await client.query(
    `INSERT INTO auditoria_logs
       (empresa_id, tabela, registro_id, operacao, dados_anteriores, dados_novos)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb)`,
    [
      empresaId,
      tabela,
      registroId,
      operacao,
      anteriores ? JSON.stringify(anteriores) : null,
      novos ? JSON.stringify(novos) : null
    ]
  );
}

// ============================================================
// LISTAR LANÇAMENTOS
// ============================================================

const listarLancamentos = async (req, res) => {
  const { id: empresaId } = req.params;

  try {
    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({
        error: 'Empresa não encontrada.'
      });
    }

    const result = await db.query(
      `
        SELECT ${CAMPOS_LANCAMENTO},
               json_agg(
                 json_build_object(
                   'id', ll.id,
                   'conta_id', ll.conta_id,
                   'conta_codigo', pc.codigo,
                   'conta_nome', pc.nome,
                   'conta_natureza', pc.natureza,
                   'tipo', ll.tipo,
                   'valor', ll.valor
                 ) ORDER BY ll.id
               ) AS linhas
        FROM lancamentos l
        JOIN lancamento_linhas ll ON l.id = ll.lancamento_id
        JOIN plano_contas pc ON ll.conta_id = pc.id
        WHERE l.empresa_id = $1
          AND l.deleted_at IS NULL
        GROUP BY l.id
        ORDER BY l.data DESC, l.numero DESC
      `,
      [empresaId]
    );

    const lancamentos = result.rows.map((row) =>
      montarLancamento(row, row.linhas)
    );

    res.status(200).json({
      empresa_id: Number(empresaId),
      total: lancamentos.length,
      lancamentos
    });
  } catch (error) {
    console.error('Erro ao listar lançamentos:', error);

    res.status(500).json({
      error: 'Erro interno ao listar lançamentos.'
    });
  }
};

// ============================================================
// BUSCAR LANÇAMENTO POR ID
// ============================================================

const buscarLancamentoPorId = async (req, res) => {
  const { id: empresaId, lancamentoId } = req.params;

  try {
    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({
        error: 'Empresa não encontrada.'
      });
    }

    const lancamento = await buscarLancamentoCompleto(
      db,
      empresaId,
      lancamentoId
    );

    if (!lancamento) {
      return res.status(404).json({
        error: 'Lançamento não encontrado para esta empresa.'
      });
    }

    res.status(200).json(lancamento);
  } catch (error) {
    console.error('Erro ao buscar lançamento:', error);

    res.status(500).json({
      error: 'Erro interno ao buscar lançamento.'
    });
  }
};

// ============================================================
// PROCESSAR LANÇAMENTO
// ============================================================

const processarLancamento = async ({
  empresaId,
  data,
  historico,
  linhas,
  tipoOrigem = 'MANUAL',
  lancamentoId = null,
  chaveIdempotencia = null,
  lancamentoOrigemId = null,
  tiposPermitidos = null,
  clientExterno = null
}) => {
  if (!dataValida(data)) {
    throw {
      status: 400,
      message: 'Data inválida. Use o formato YYYY-MM-DD.'
    };
  }

  if (
    !historico ||
    typeof historico !== 'string' ||
    historico.trim() === ''
  ) {
    throw {
      status: 400,
      message: 'O histórico é obrigatório.'
    };
  }

  const { linhas: linhasNormalizadas } = normalizarLinhas(linhas);

  // Se houver conexão externa, a transação pertence ao chamador.
  // Caso contrário, o próprio controller gerencia a transação.
  const controlaTransacao = !clientExterno;

  const client = clientExterno || await db.pool.connect();

  try {
    if (controlaTransacao) {
      await client.query('BEGIN');
    }

    // Trava a empresa para serializar a numeração sequencial.
    const empresa = await client.query(
      `
        SELECT id
        FROM empresas
        WHERE id = $1
          AND deleted_at IS NULL
        FOR UPDATE
      `,
      [empresaId]
    );

    if (empresa.rows.length === 0) {
      throw {
        status: 404,
        message: 'Empresa não encontrada.'
      };
    }

    // Verificação de idempotência.
    if (!lancamentoId && chaveIdempotencia) {
      const existente = await client.query(
        `
          SELECT id
          FROM lancamentos
          WHERE empresa_id = $1
            AND chave_idempotencia = $2
            AND deleted_at IS NULL
        `,
        [empresaId, chaveIdempotencia]
      );

      if (existente.rows.length > 0) {
        if (controlaTransacao) {
          await client.query('COMMIT');
        }

        const lancamentoExistente = await buscarLancamentoCompleto(
          client,
          empresaId,
          existente.rows[0].id
        );

        return {
          ...lancamentoExistente,
          idempotente: true
        };
      }
    }

    // Validar contas utilizadas no lançamento.
    for (const linha of linhasNormalizadas) {
      const contaCheck = await client.query(
        `
          SELECT id, ativo, tipo, codigo, nome
          FROM plano_contas
          WHERE id = $1
            AND empresa_id = $2
            AND deleted_at IS NULL
        `,
        [linha.conta_id, empresaId]
      );

      if (contaCheck.rows.length === 0) {
        throw {
          status: 403,
          message: `A conta ID ${linha.conta_id} não pertence a esta empresa ou não existe.`
        };
      }

      const conta = contaCheck.rows[0];

      if (!conta.ativo) {
        throw {
          status: 400,
          message: `A conta ID ${linha.conta_id} está inativa e não pode ser utilizada em lançamentos.`
        };
      }

      if (tiposPermitidos && !tiposPermitidos.includes(conta.tipo)) {
        throw {
          status: 400,
          message:
            `A conta ${conta.codigo} - ${conta.nome} (${conta.tipo}) ` +
            'não pode ser usada nos saldos iniciais. Informe apenas contas de Ativo, Passivo ou Patrimônio Líquido.'
        };
      }
    }

    let lancamentoIdFinal = lancamentoId;
    let numeroFinal = null;

    if (lancamentoId) {
      const anteriores = await buscarLancamentoCompleto(
        client,
        empresaId,
        lancamentoId
      );

      if (!anteriores) {
        throw {
          status: 404,
          message: 'Lançamento não encontrado para esta empresa.'
        };
      }

      numeroFinal = anteriores.numero;

      if (anteriores.tipo_origem === 'ESTORNO') {
        throw {
          status: 409,
          message: 'Lançamentos de estorno não podem ser editados. Registre um novo lançamento.'
        };
      }

      const estornoAtivo = await client.query(
        `
          SELECT id
          FROM lancamentos
          WHERE empresa_id = $1
            AND lancamento_origem_id = $2
            AND tipo_origem = 'ESTORNO'
            AND deleted_at IS NULL
        `,
        [empresaId, lancamentoId]
      );

      if (estornoAtivo.rows.length > 0) {
        throw {
          status: 409,
          message: 'Lançamento possui estorno ativo e não pode ser editado. Estorne o próprio estorno ou registre um novo lançamento.'
        };
      }

      await client.query(
        `
          UPDATE lancamentos
          SET data = $1,
              historico = $2
          WHERE id = $3
            AND empresa_id = $4
        `,
        [data, historico.trim(), lancamentoId, empresaId]
      );

      await client.query(
        'DELETE FROM lancamento_linhas WHERE lancamento_id = $1',
        [lancamentoId]
      );

      await registrarAuditoria(
        client,
        empresaId,
        'lancamentos',
        lancamentoId,
        'UPDATE',
        anteriores,
        {
          data,
          historico: historico.trim(),
          linhas: linhasNormalizadas.map((linha) => ({
            conta_id: linha.conta_id,
            tipo: linha.tipo,
            valor: centavosParaSql(linha.valor_centavos)
          }))
        }
      );
    } else {
      const proximo = await client.query(
        `
          SELECT COALESCE(MAX(numero), 0) + 1 AS proximo
          FROM lancamentos
          WHERE empresa_id = $1
        `,
        [empresaId]
      );

      const numero = Number(proximo.rows[0].proximo);
      numeroFinal = numero;

      const lancRes = await client.query(
        `
          INSERT INTO lancamentos
            (
              empresa_id,
              numero,
              data,
              historico,
              tipo_origem,
              lancamento_origem_id,
              chave_idempotencia
            )
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          RETURNING id
        `,
        [
          empresaId,
          numero,
          data,
          historico.trim(),
          tipoOrigem,
          lancamentoOrigemId,
          chaveIdempotencia
        ]
      );

      lancamentoIdFinal = lancRes.rows[0].id;
    }

    // Inserir linhas do lançamento.
    for (const linha of linhasNormalizadas) {
      await client.query(
        `
          INSERT INTO lancamento_linhas
            (lancamento_id, conta_id, tipo, valor)
          VALUES ($1, $2, $3, $4)
        `,
        [
          lancamentoIdFinal,
          linha.conta_id,
          linha.tipo,
          centavosParaSql(linha.valor_centavos)
        ]
      );
    }

    // Auditoria de criação.
    if (!lancamentoId) {
      await registrarAuditoria(
        client,
        empresaId,
        'lancamentos',
        lancamentoIdFinal,
        'INSERT',
        null,
        {
          numero: numeroFinal,
          data,
          historico: historico.trim(),
          tipo_origem: tipoOrigem,
          linhas: linhasNormalizadas.map((linha) => ({
            conta_id: linha.conta_id,
            tipo: linha.tipo,
            valor: centavosParaSql(linha.valor_centavos)
          }))
        }
      );
    }

    // Auditoria específica de estorno.
    if (tipoOrigem === 'ESTORNO' && lancamentoOrigemId) {
      await registrarAuditoria(
        client,
        empresaId,
        'lancamentos',
        lancamentoIdFinal,
        'ESTORNO',
        {
          lancamento_origem_id: lancamentoOrigemId
        },
        {
          tipo_origem: 'ESTORNO',
          lancamento_origem_id: lancamentoOrigemId
        }
      );
    }

    // Só confirma a transação quando ela pertence a esta função.
    if (controlaTransacao) {
      await client.query('COMMIT');
    }

    // Usa a mesma conexão para conseguir ler dados ainda não confirmados.
    return await buscarLancamentoCompleto(
      client,
      empresaId,
      lancamentoIdFinal
    );
  } catch (error) {
    // Nunca desfaz uma transação que pertence a outro módulo.
    if (controlaTransacao) {
      await client.query('ROLLBACK');
    }

    // Corrida de idempotência.
    if (
      controlaTransacao &&
      error.code === '23505' &&
      error.constraint === 'uq_lancamentos_idempotencia' &&
      chaveIdempotencia
    ) {
      const existente = await db.query(
        `
          SELECT id
          FROM lancamentos
          WHERE empresa_id = $1
            AND chave_idempotencia = $2
            AND deleted_at IS NULL
        `,
        [empresaId, chaveIdempotencia]
      );

      if (existente.rows.length > 0) {
        const lancamentoExistente = await buscarLancamentoCompleto(
          db,
          empresaId,
          existente.rows[0].id
        );

        return {
          ...lancamentoExistente,
          idempotente: true
        };
      }

      throw {
        status: 409,
        message: 'A chave de idempotência informada já foi utilizada por um lançamento excluído. Gere uma nova chave.'
      };
    }

    if (
      error.code === '23505' &&
      error.constraint === 'uq_saldo_inicial_ativo'
    ) {
      throw {
        status: 409,
        message: 'Já existe uma carga de saldos iniciais ativa para esta empresa. Atualize a carga existente.'
      };
    }

    throw error;
  } finally {
    if (controlaTransacao) {
      client.release();
    }
  }
};

// ============================================================
// CRIAR LANÇAMENTO
// ============================================================

const criarLancamento = async (req, res) => {
  const { id: empresaId } = req.params;
  const { data, historico, linhas, chave_idempotencia } = req.body;

  try {
    const novoLancamento = await processarLancamento({
      empresaId,
      data,
      historico,
      linhas,
      tipoOrigem: 'MANUAL',
      chaveIdempotencia: chave_idempotencia
        ? String(chave_idempotencia).slice(0, 100)
        : null
    });

    res.status(novoLancamento.idempotente ? 200 : 201).json(
      novoLancamento
    );
  } catch (error) {
    res.status(error.status || 500).json({
      error: error.message || 'Erro interno ao criar lançamento.'
    });
  }
};

// ============================================================
// EDITAR LANÇAMENTO
// ============================================================

const editarLancamento = async (req, res) => {
  const { id: empresaId, lancamentoId } = req.params;
  const { data, historico, linhas } = req.body;

  try {
    const lancamentoAtualizado = await processarLancamento({
      empresaId,
      data,
      historico,
      linhas,
      lancamentoId
    });

    res.status(200).json(lancamentoAtualizado);
  } catch (error) {
    res.status(error.status || 500).json({
      error: error.message || 'Erro interno ao editar lançamento.'
    });
  }
};

// ============================================================
// EXCLUIR LANÇAMENTO
// ============================================================

const excluirLancamento = async (req, res) => {
  const { id: empresaId, lancamentoId } = req.params;

  const client = await db.pool.connect();

  try {
    await client.query('BEGIN');

    const anteriores = await buscarLancamentoCompleto(
      client,
      empresaId,
      lancamentoId
    );

    if (!anteriores) {
      throw {
        status: 404,
        message: 'Lançamento não encontrado para esta empresa.'
      };
    }

    await client.query(
      `
        UPDATE lancamentos
        SET deleted_at = CURRENT_TIMESTAMP
        WHERE id = $1
          AND empresa_id = $2
      `,
      [lancamentoId, empresaId]
    );

    await registrarAuditoria(
      client,
      empresaId,
      'lancamentos',
      lancamentoId,
      'DELETE',
      anteriores,
      null
    );

    await client.query('COMMIT');

    res.status(200).json({
      message: 'Lançamento excluído logicamente com sucesso.'
    });
  } catch (error) {
    await client.query('ROLLBACK');

    console.error('Erro ao excluir lançamento:', error);

    res.status(error.status || 500).json({
      error: error.message || 'Erro interno ao excluir lançamento.'
    });
  } finally {
    client.release();
  }
};

// ============================================================
// ESTORNAR LANÇAMENTO
// ============================================================

const estornarLancamento = async (req, res) => {
  const { id: empresaId, lancamentoId } = req.params;
  const dataEstorno = (req.body && req.body.data) || dataHoje();

  try {
    if (!dataValida(dataEstorno)) {
      return res.status(400).json({
        error: 'Data do estorno inválida. Use o formato YYYY-MM-DD.'
      });
    }

    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({
        error: 'Empresa não encontrada.'
      });
    }

    const original = await buscarLancamentoCompleto(
      db,
      empresaId,
      lancamentoId
    );

    if (!original) {
      return res.status(404).json({
        error: 'Lançamento não encontrado para esta empresa.'
      });
    }

    if (original.tipo_origem === 'ESTORNO') {
      return res.status(400).json({
        error: 'Não é permitido estornar um lançamento de estorno.'
      });
    }

    if (original.tipo_origem === 'SALDO_INICIAL') {
      return res.status(409).json({
        error: 'Saldos iniciais não são estornados. Corrija a carga na tela de Saldos Iniciais.'
      });
    }

    const jaEstornado = await db.query(
      `
        SELECT id
        FROM lancamentos
        WHERE empresa_id = $1
          AND lancamento_origem_id = $2
          AND tipo_origem = 'ESTORNO'
          AND deleted_at IS NULL
      `,
      [empresaId, lancamentoId]
    );

    if (jaEstornado.rows.length > 0) {
      return res.status(409).json({
        error: 'Este lançamento já possui estorno ativo.'
      });
    }

    const linhasEstorno = original.linhas.map((linha) => ({
      conta_id: linha.conta_id,
      tipo: linha.tipo === 'D' ? 'C' : 'D',
      valor: linha.valor
    }));

    const estorno = await processarLancamento({
      empresaId,
      data: dataEstorno,
      historico: `Estorno do lançamento nº ${original.numero}: ${original.historico}`,
      linhas: linhasEstorno,
      tipoOrigem: 'ESTORNO',
      lancamentoOrigemId: original.id
    });

    res.status(201).json({
      message: 'Estorno registrado com sucesso.',
      lancamento: estorno
    });
  } catch (error) {
    res.status(error.status || 500).json({
      error: error.message || 'Erro interno ao estornar lançamento.'
    });
  }
};

// ============================================================
// SALDOS INICIAIS
// ============================================================

function formatarDataBr(iso) {
  if (!iso) return '-';

  const [ano, mes, dia] = String(iso).split('-');

  return `${dia}/${mes}/${ano}`;
}

function diaAnterior(iso) {
  const data = new Date(`${iso}T00:00:00Z`);

  data.setUTCDate(data.getUTCDate() - 1);

  return data.toISOString().slice(0, 10);
}

function dataBasePadraoSugerida(primeiraMovimentacao) {
  if (primeiraMovimentacao) {
    return diaAnterior(primeiraMovimentacao);
  }

  return `${new Date().getUTCFullYear()}-01-01`;
}

async function buscarCargaSaldosIniciais(empresaId) {
  const result = await db.query(
    `
      SELECT id
      FROM lancamentos
      WHERE empresa_id = $1
        AND tipo_origem = 'SALDO_INICIAL'
        AND deleted_at IS NULL
      ORDER BY id ASC
      LIMIT 1
    `,
    [empresaId]
  );

  if (result.rows.length === 0) return null;

  return buscarLancamentoCompleto(
    db,
    empresaId,
    result.rows[0].id
  );
}

async function primeiraMovimentacao(
  empresaId,
  ignorarLancamentoId = null
) {
  const result = await db.query(
    `
      SELECT to_char(MIN(data), 'YYYY-MM-DD') AS primeira_data
      FROM lancamentos
      WHERE empresa_id = $1
        AND deleted_at IS NULL
        AND tipo_origem <> 'SALDO_INICIAL'
        AND ($2::int IS NULL OR id <> $2::int)
    `,
    [empresaId, ignorarLancamentoId]
  );

  return result.rows[0].primeira_data || null;
}

async function validarDataBaseSaldosIniciais(
  empresaId,
  data,
  ignorarLancamentoId = null
) {
  const primeira = await primeiraMovimentacao(
    empresaId,
    ignorarLancamentoId
  );

  if (primeira && data >= primeira) {
    throw {
      status: 409,
      message:
        `A data-base (${formatarDataBr(data)}) deve ser anterior ` +
        `ao primeiro lançamento da empresa (${formatarDataBr(primeira)}).`
    };
  }
}

// ============================================================
// OBTER SALDOS INICIAIS
// ============================================================

const obterSaldosIniciais = async (req, res) => {
  const { id: empresaId } = req.params;

  try {
    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({
        error: 'Empresa não encontrada.'
      });
    }

    const carga = await buscarCargaSaldosIniciais(empresaId);

    const primeira = await primeiraMovimentacao(
      empresaId,
      carga ? carga.id : null
    );

    if (!carga) {
      const alertas = [];

      if (primeira) {
        alertas.push({
          tipo: 'info',
          mensagem:
            `A empresa já possui lançamentos a partir de ${formatarDataBr(primeira)}. ` +
            'A data-base deve ser anterior a essa data.'
        });
      }

      return res.status(200).json({
        existe: false,
        pode_editar: true,
        data_base_sugerida: dataBasePadraoSugerida(primeira),
        primeira_movimentacao: primeira,
        alertas
      });
    }

    const posteriores = await db.query(
      `
        SELECT COUNT(*)::int AS total
        FROM lancamentos
        WHERE empresa_id = $1
          AND deleted_at IS NULL
          AND tipo_origem <> 'SALDO_INICIAL'
          AND data > $2::date
      `,
      [empresaId, carga.data]
    );

    const alertas = [];

    if (carga.totais && carga.totais.equilibrado === false) {
      alertas.push({
        tipo: 'inconsistencia',
        mensagem:
          'A carga de saldos iniciais está desequilibrada. Edite os valores para corrigir.'
      });
    }

    if (primeira && carga.data >= primeira) {
      alertas.push({
        tipo: 'inconsistencia',
        mensagem:
          `A data-base está igual ou posterior ao primeiro lançamento ` +
          `(${formatarDataBr(primeira)}). Ajuste a data na edição.`
      });
    }

    if (posteriores.rows[0].total > 0) {
      alertas.push({
        tipo: 'aviso',
        mensagem:
          `Existem ${posteriores.rows[0].total} lançamento(s) posterior(es) à data-base. ` +
          'Alterar os saldos iniciais recalcula o Balanço, o Balancete e a DFC.'
      });
    }

    return res.status(200).json({
      existe: true,
      lancamento: carga,
      pode_editar: true,
      data_base_sugerida: carga.data,
      primeira_movimentacao: primeira,
      alertas
    });
  } catch (error) {
    console.error('Erro ao consultar saldos iniciais:', error);

    res.status(500).json({
      error: 'Erro interno ao consultar saldos iniciais.'
    });
  }
};

// ============================================================
// SALVAR SALDOS INICIAIS
// ============================================================

const salvarSaldosIniciais = async (req, res) => {
  const { id: empresaId } = req.params;
  const { data, linhas } = req.body || {};

  try {
    if (!dataValida(data)) {
      return res.status(400).json({
        error: 'Data inválida. Use o formato YYYY-MM-DD.'
      });
    }

    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({
        error: 'Empresa não encontrada.'
      });
    }

    const existente = await buscarCargaSaldosIniciais(empresaId);

    await validarDataBaseSaldosIniciais(
      empresaId,
      data,
      existente ? existente.id : null
    );

    const historico = `Carga de Saldos Iniciais em ${data}`;

    const lancamento = await processarLancamento({
      empresaId,
      data,
      historico,
      linhas,
      tipoOrigem: 'SALDO_INICIAL',
      lancamentoId: existente ? existente.id : null,
      tiposPermitidos: TIPOS_PATRIMONIAIS
    });

    return res.status(existente ? 200 : 201).json({
      message: existente
        ? 'Saldos iniciais atualizados com sucesso.'
        : 'Saldos iniciais registrados com sucesso.',
      lancamento
    });
  } catch (error) {
    res.status(error.status || 500).json({
      error: error.message || 'Erro interno ao salvar saldos iniciais.'
    });
  }
};

// ============================================================
// REGISTRAR SALDOS INICIAIS
// ============================================================

const registrarSaldosIniciais = async (req, res) => {
  const { id: empresaId } = req.params;
  const { data, linhas } = req.body || {};

  try {
    if (!dataValida(data)) {
      return res.status(400).json({
        error: 'Data inválida. Use o formato YYYY-MM-DD.'
      });
    }

    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({
        error: 'Empresa não encontrada.'
      });
    }

    const existingCheck = await db.query(
      `
        SELECT id
        FROM lancamentos
        WHERE empresa_id = $1
          AND tipo_origem = 'SALDO_INICIAL'
          AND deleted_at IS NULL
      `,
      [empresaId]
    );

    if (existingCheck.rows.length > 0) {
      return res.status(409).json({
        error:
          'Saldos iniciais já cadastrados para esta empresa. Utilize a edição da carga existente.'
      });
    }

    await validarDataBaseSaldosIniciais(empresaId, data);

    const historico = `Carga de Saldos Iniciais em ${data}`;

    const novoLancamento = await processarLancamento({
      empresaId,
      data,
      historico,
      linhas,
      tipoOrigem: 'SALDO_INICIAL',
      tiposPermitidos: TIPOS_PATRIMONIAIS
    });

    res.status(201).json({
      message: 'Saldos iniciais registrados com sucesso.',
      lancamento: novoLancamento
    });
  } catch (error) {
    res.status(error.status || 500).json({
      error: error.message || 'Erro interno ao registrar saldos iniciais.'
    });
  }
};

// ============================================================
// EXPORTAÇÕES
// ============================================================

module.exports = {
  listarLancamentos,
  buscarLancamentoPorId,
  criarLancamento,
  editarLancamento,
  excluirLancamento,
  estornarLancamento,
  registrarSaldosIniciais,
  obterSaldosIniciais,
  salvarSaldosIniciais,
  processarLancamento
};
