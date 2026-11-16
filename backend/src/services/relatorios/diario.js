const db = require('../../config/db');
const { paraCentavos, paraReais } = require('./saldos');

// Agrupa as linhas (uma linha por partida) em lançamentos completos.
function agruparLinhas(rows) {
  const porLancamento = new Map();

  for (const row of rows) {
    if (!porLancamento.has(row.id)) {
      porLancamento.set(row.id, {
        lancamento_id: row.id,
        numero: row.numero,
        data: row.data,
        historico: row.historico,
        tipo_origem: row.tipo_origem,
        lancamento_origem_id: row.lancamento_origem_id,
        linhas: []
      });
    }

    const centavos = paraCentavos(row.valor);

    porLancamento.get(row.id).linhas.push({
      id: row.linha_id,
      conta_id: row.conta_id,
      conta_codigo: row.conta_codigo,
      conta_nome: row.conta_nome,
      conta_natureza: row.conta_natureza,
      tipo: row.tipo,
      valor: paraReais(centavos),
      valor_centavos: centavos
    });
  }

  return [...porLancamento.values()].map((lancamento) => {
    const totalDebitosCentavos = lancamento.linhas
      .filter((linha) => linha.tipo === 'D')
      .reduce((acc, linha) => acc + linha.valor_centavos, 0);

    const totalCreditosCentavos = lancamento.linhas
      .filter((linha) => linha.tipo === 'C')
      .reduce((acc, linha) => acc + linha.valor_centavos, 0);

    return {
      ...lancamento,
      linhas: lancamento.linhas.map(({ valor_centavos, ...linha }) => linha),
      totais: {
        debitos: paraReais(totalDebitosCentavos),
        creditos: paraReais(totalCreditosCentavos),
        equilibrado: totalDebitosCentavos === totalCreditosCentavos
      }
    };
  });
}

// Função pura: recebe as linhas já consultadas e monta o relatório.
function montarDiario(rows, { empresaId, filtros = {} }) {
  const lancamentos = agruparLinhas(rows);

  const totalDebitosCentavos = rows
    .filter((row) => row.tipo === 'D')
    .reduce((acc, row) => acc + paraCentavos(row.valor), 0);

  const totalCreditosCentavos = rows
    .filter((row) => row.tipo === 'C')
    .reduce((acc, row) => acc + paraCentavos(row.valor), 0);

  return {
    empresa_id: Number(empresaId),
    filtros,
    total_lancamentos: lancamentos.length,
    lancamentos,
    totais: {
      debitos: paraReais(totalDebitosCentavos),
      creditos: paraReais(totalCreditosCentavos),
      equilibrado: totalDebitosCentavos === totalCreditosCentavos,
      diferenca: paraReais(totalDebitosCentavos - totalCreditosCentavos)
    }
  };
}

async function gerarDiario(empresaId, filtros = {}) {
  const { data, dataInicial, dataFinal, historico, numero } = filtros;

  let where = 'WHERE l.empresa_id = $1 AND l.deleted_at IS NULL';
  const params = [empresaId];

  const adicionarParametro = (valor) => {
    params.push(valor);
    return `$${params.length}`;
  };

  if (data) {
    where += ` AND l.data = ${adicionarParametro(data)}::date`;
  }

  if (dataInicial) {
    where += ` AND l.data >= ${adicionarParametro(dataInicial)}::date`;
  }

  if (dataFinal) {
    where += ` AND l.data <= ${adicionarParametro(dataFinal)}::date`;
  }

  if (numero !== null && numero !== undefined && numero !== '') {
    where += ` AND l.numero = ${adicionarParametro(numero)}`;
  }

  if (historico) {
    where += ` AND l.historico ILIKE ${adicionarParametro(`%${historico}%`)}`;
  }

  const result = await db.query(
    `
      SELECT l.id,
             l.numero,
             to_char(l.data, 'YYYY-MM-DD') AS data,
             l.historico,
             l.tipo_origem,
             l.lancamento_origem_id,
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
      ${where}
      ORDER BY l.data ASC, l.numero ASC, l.id ASC, ll.id ASC
    `,
    params
  );

  return montarDiario(result.rows, {
    empresaId,
    filtros: {
      data: data || null,
      data_inicial: dataInicial || null,
      data_final: dataFinal || null,
      historico: historico || null,
      numero: numero === null || numero === undefined || numero === '' ? null : Number(numero)
    }
  });
}

module.exports = {
  agruparLinhas,
  montarDiario,
  gerarDiario
};
