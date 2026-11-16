const db = require('../../config/db');
const { paraCentavos, paraReais } = require('./saldos');

function ordenarPorCodigo(a, b) {
  return String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true });
}

// Converte um saldo líquido (débitos - créditos) nas colunas devedora/credora.
// Um saldo negativo é apresentado na coluna credora, respeitando contas
// contra-natureza (ex.: Depreciação Acumulada, de natureza credora no Ativo).
function colunasDevedorCredor(liquidoCentavos) {
  return liquidoCentavos >= 0
    ? { devedor: liquidoCentavos, credor: 0 }
    : { devedor: 0, credor: -liquidoCentavos };
}

// Função pura: recebe as contas com saldos já em centavos e monta o Balancete.
function montarBalancete({ empresaId, periodo, contas = [] }) {
  const contasComMovimento = contas
    .map((conta) => {
      const anteriorCentavos = Number.isInteger(conta.liquido_anterior_centavos)
        ? conta.liquido_anterior_centavos
        : paraCentavos(conta.liquido_anterior || 0);
      const debitosCentavos = Number.isInteger(conta.debitos_centavos)
        ? conta.debitos_centavos
        : paraCentavos(conta.debitos || 0);
      const creditosCentavos = Number.isInteger(conta.creditos_centavos)
        ? conta.creditos_centavos
        : paraCentavos(conta.creditos || 0);

      const atualCentavos = anteriorCentavos + debitosCentavos - creditosCentavos;

      return {
        conta,
        anteriorCentavos,
        debitosCentavos,
        creditosCentavos,
        atualCentavos
      };
    })
    .filter(({ anteriorCentavos, debitosCentavos, creditosCentavos }) =>
      anteriorCentavos !== 0 || debitosCentavos !== 0 || creditosCentavos !== 0
    )
    .sort((a, b) => ordenarPorCodigo(a.conta, b.conta));

  const totais = {
    saldo_anterior_devedor: 0,
    saldo_anterior_credor: 0,
    debitos: 0,
    creditos: 0,
    saldo_atual_devedor: 0,
    saldo_atual_credor: 0
  };

  const linhas = contasComMovimento.map(({ conta, anteriorCentavos, debitosCentavos, creditosCentavos, atualCentavos }) => {
    const anterior = colunasDevedorCredor(anteriorCentavos);
    const atual = colunasDevedorCredor(atualCentavos);

    totais.saldo_anterior_devedor += anterior.devedor;
    totais.saldo_anterior_credor += anterior.credor;
    totais.debitos += debitosCentavos;
    totais.creditos += creditosCentavos;
    totais.saldo_atual_devedor += atual.devedor;
    totais.saldo_atual_credor += atual.credor;

    return {
      conta_id: conta.id,
      codigo: conta.codigo,
      nome: conta.nome,
      tipo: conta.tipo,
      subtipo: conta.subtipo,
      natureza: conta.natureza,
      saldo_anterior_devedor: paraReais(anterior.devedor),
      saldo_anterior_credor: paraReais(anterior.credor),
      debitos: paraReais(debitosCentavos),
      creditos: paraReais(creditosCentavos),
      saldo_atual_devedor: paraReais(atual.devedor),
      saldo_atual_credor: paraReais(atual.credor)
    };
  });

  const diferencasCentavos = {
    saldo_anterior: totais.saldo_anterior_devedor - totais.saldo_anterior_credor,
    movimento: totais.debitos - totais.creditos,
    saldo_atual: totais.saldo_atual_devedor - totais.saldo_atual_credor
  };

  const equilibrado =
    diferencasCentavos.saldo_anterior === 0 &&
    diferencasCentavos.movimento === 0 &&
    diferencasCentavos.saldo_atual === 0;

  const alertas = [];

  if (linhas.length === 0) {
    alertas.push({
      tipo: 'info',
      mensagem: 'Nenhuma conta com saldo anterior ou movimentação no período selecionado.'
    });
  }

  if (diferencasCentavos.saldo_anterior !== 0) {
    alertas.push({
      tipo: 'inconsistencia',
      mensagem: `Saldo anterior desequilibrado: devedores menos credores = ${paraReais(diferencasCentavos.saldo_anterior)}.`
    });
  }

  if (diferencasCentavos.movimento !== 0) {
    alertas.push({
      tipo: 'inconsistencia',
      mensagem: `Movimento desequilibrado: débitos menos créditos = ${paraReais(diferencasCentavos.movimento)}.`
    });
  }

  if (diferencasCentavos.saldo_atual !== 0) {
    alertas.push({
      tipo: 'inconsistencia',
      mensagem: `Saldo atual desequilibrado: devedores menos credores = ${paraReais(diferencasCentavos.saldo_atual)}.`
    });
  }

  return {
    empresa_id: Number(empresaId),
    periodo,
    contas: linhas,
    totais: {
      saldo_anterior_devedor: paraReais(totais.saldo_anterior_devedor),
      saldo_anterior_credor: paraReais(totais.saldo_anterior_credor),
      debitos: paraReais(totais.debitos),
      creditos: paraReais(totais.creditos),
      saldo_atual_devedor: paraReais(totais.saldo_atual_devedor),
      saldo_atual_credor: paraReais(totais.saldo_atual_credor)
    },
    diferencas: {
      saldo_anterior: paraReais(diferencasCentavos.saldo_anterior),
      movimento: paraReais(diferencasCentavos.movimento),
      saldo_atual: paraReais(diferencasCentavos.saldo_atual)
    },
    equilibrado,
    alertas
  };
}

async function contasComSaldos(empresaId, dataInicial, dataFinal) {
  const result = await db.query(
    `
      WITH movimentos AS (
        SELECT ll.conta_id,
               COALESCE(SUM(
                 CASE WHEN l.data < $2::date
                      THEN CASE WHEN ll.tipo = 'D' THEN ll.valor ELSE -ll.valor END
                      ELSE 0 END
               ), 0) AS liquido_anterior,
               COALESCE(SUM(
                 CASE WHEN l.data BETWEEN $2::date AND $3::date AND ll.tipo = 'D'
                      THEN ll.valor ELSE 0 END
               ), 0) AS debitos,
               COALESCE(SUM(
                 CASE WHEN l.data BETWEEN $2::date AND $3::date AND ll.tipo = 'C'
                      THEN ll.valor ELSE 0 END
               ), 0) AS creditos
        FROM lancamento_linhas ll
        JOIN lancamentos l ON l.id = ll.lancamento_id
        WHERE l.empresa_id = $1 AND l.deleted_at IS NULL
        GROUP BY ll.conta_id
      )
      SELECT pc.id,
             pc.codigo,
             pc.nome,
             pc.tipo,
             pc.subtipo,
             pc.natureza,
             COALESCE(m.liquido_anterior, 0) AS liquido_anterior,
             COALESCE(m.debitos, 0) AS debitos,
             COALESCE(m.creditos, 0) AS creditos
      FROM plano_contas pc
      LEFT JOIN movimentos m ON m.conta_id = pc.id
      WHERE pc.empresa_id = $1 AND pc.deleted_at IS NULL
      ORDER BY pc.codigo
    `,
    [empresaId, dataInicial, dataFinal]
  );

  return result.rows.map((row) => ({
    id: row.id,
    codigo: row.codigo,
    nome: row.nome,
    tipo: row.tipo,
    subtipo: row.subtipo,
    natureza: row.natureza,
    liquido_anterior_centavos: paraCentavos(row.liquido_anterior),
    debitos_centavos: paraCentavos(row.debitos),
    creditos_centavos: paraCentavos(row.creditos)
  }));
}

async function gerarBalancete(empresaId, dataInicial, dataFinal) {
  const contas = await contasComSaldos(empresaId, dataInicial, dataFinal);

  return montarBalancete({
    empresaId,
    periodo: { data_inicial: dataInicial, data_final: dataFinal },
    contas
  });
}

module.exports = {
  montarBalancete,
  gerarBalancete,
  contasComSaldos,
  colunasDevedorCredor
};
