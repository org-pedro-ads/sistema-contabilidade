const db = require('../../config/db');
const { CONTAS_CAIXA } = require('./constantes');

// Valores monetários são manipulados em centavos (inteiros) para evitar
// diferenças de arredondamento de ponto flutuante.
function paraCentavos(valor) {
  return Math.round(Number(valor) * 100);
}

function paraReais(centavos) {
  const reais = centavos / 100;
  // Evita "-0" na saída JSON.
  return Number((Math.abs(reais) < 0.005 ? 0 : reais).toFixed(2));
}

// Saldo natural: contas devedoras (D) têm saldo positivo com débitos;
// credoras (C) têm saldo positivo com créditos.
function saldoNaturalCentavos(conta, liquidoCentavos) {
  return conta.natureza === 'D' ? liquidoCentavos : -liquidoCentavos;
}

// Contas de Apuração do Resultado são sempre apresentadas como
// "crédito positivo" (lucro positivo), independentemente da natureza cadastrada.
function saldoResultadoCentavos(liquidoCentavos) {
  return -liquidoCentavos;
}

const CAMPOS_CONTA = `
  pc.id,
  pc.codigo,
  pc.nome,
  pc.tipo,
  pc.subtipo,
  pc.natureza
`;

// Saldo acumulado de todas as contas com movimento até a data limite (inclusive).
async function saldosAcumulados(empresaId, dataLimite) {
  const query = `
    SELECT ${CAMPOS_CONTA},
           COALESCE(SUM(CASE WHEN ll.tipo = 'D' THEN ll.valor ELSE -ll.valor END), 0) AS liquido
    FROM lancamento_linhas ll
    JOIN lancamentos l ON l.id = ll.lancamento_id
    JOIN plano_contas pc ON pc.id = ll.conta_id
    WHERE l.empresa_id = $1
      AND l.deleted_at IS NULL
      AND pc.deleted_at IS NULL
      AND l.data <= $2::date
    GROUP BY pc.id
    ORDER BY pc.codigo ASC
  `;

  const result = await db.query(query, [empresaId, dataLimite]);

  return result.rows.map((row) => {
    const liquidoCentavos = paraCentavos(row.liquido);
    return {
      ...row,
      liquido_centavos: liquidoCentavos,
      saldo_centavos: saldoNaturalCentavos(row, liquidoCentavos)
    };
  });
}

// Movimento do período (regime de competência), excluindo a carga de saldos iniciais.
async function movimentoPeriodo(empresaId, dataInicial, dataFinal) {
  const query = `
    SELECT ${CAMPOS_CONTA},
           COALESCE(SUM(CASE WHEN ll.tipo = 'D' THEN ll.valor ELSE -ll.valor END), 0) AS liquido
    FROM lancamento_linhas ll
    JOIN lancamentos l ON l.id = ll.lancamento_id
    JOIN plano_contas pc ON pc.id = ll.conta_id
    WHERE l.empresa_id = $1
      AND l.deleted_at IS NULL
      AND pc.deleted_at IS NULL
      AND l.data BETWEEN $2::date AND $3::date
      AND l.tipo_origem <> 'SALDO_INICIAL'
    GROUP BY pc.id
    ORDER BY pc.codigo ASC
  `;

  const result = await db.query(query, [empresaId, dataInicial, dataFinal]);

  return result.rows.map((row) => {
    const liquidoCentavos = paraCentavos(row.liquido);
    return {
      ...row,
      liquido_centavos: liquidoCentavos,
      saldo_centavos: saldoNaturalCentavos(row, liquidoCentavos)
    };
  });
}

// Contas de caixa efetivamente cadastradas na empresa.
async function contasCaixa(empresaId) {
  const result = await db.query(
    `SELECT ${CAMPOS_CONTA}
       FROM plano_contas pc
      WHERE pc.empresa_id = $1
        AND pc.deleted_at IS NULL
        AND pc.codigo = ANY($2::text[])
      ORDER BY pc.codigo`,
    [empresaId, CONTAS_CAIXA]
  );
  return result.rows;
}

// Saldo de caixa em uma data (inclusive), somando todas as entradas até ela.
async function saldoCaixaAte(empresaId, dataLimite) {
  const query = `
    SELECT COALESCE(SUM(CASE WHEN ll.tipo = 'D' THEN ll.valor ELSE -ll.valor END), 0) AS liquido
    FROM lancamento_linhas ll
    JOIN lancamentos l ON l.id = ll.lancamento_id
    JOIN plano_contas pc ON pc.id = ll.conta_id
    WHERE l.empresa_id = $1
      AND l.deleted_at IS NULL
      AND pc.deleted_at IS NULL
      AND pc.codigo = ANY($2::text[])
      AND l.data <= $3::date
  `;

  const result = await db.query(query, [empresaId, CONTAS_CAIXA, dataLimite]);
  return paraCentavos(result.rows[0].liquido);
}

// Saldo de caixa antes do início do período. A carga de saldos iniciais entra
// aqui mesmo se estiver datada dentro do período, pois ela não é fluxo.
async function saldoCaixaInicial(empresaId, dataInicial, dataFinal) {
  const query = `
    SELECT COALESCE(SUM(CASE WHEN ll.tipo = 'D' THEN ll.valor ELSE -ll.valor END), 0) AS liquido
    FROM lancamento_linhas ll
    JOIN lancamentos l ON l.id = ll.lancamento_id
    JOIN plano_contas pc ON pc.id = ll.conta_id
    WHERE l.empresa_id = $1
      AND l.deleted_at IS NULL
      AND pc.deleted_at IS NULL
      AND pc.codigo = ANY($2::text[])
      AND (
        l.data < $3::date
        OR (l.tipo_origem = 'SALDO_INICIAL' AND l.data <= $4::date)
      )
  `;

  const result = await db.query(query, [empresaId, CONTAS_CAIXA, dataInicial, dataFinal]);
  return paraCentavos(result.rows[0].liquido);
}

// Todas as linhas dos lançamentos do período que movimentam caixa.
// Inclui as contrapartidas para permitir a classificação por atividade.
async function movimentosCaixaDetalhados(empresaId, dataInicial, dataFinal, codigosCaixa) {
  const query = `
    SELECT l.id AS lancamento_id,
           l.data,
           l.historico,
           l.tipo_origem,
           pc.id AS conta_id,
           pc.codigo,
           pc.nome,
           pc.tipo,
           pc.subtipo,
           pc.natureza,
           ll.tipo AS partida,
           ll.valor
    FROM lancamentos l
    JOIN lancamento_linhas ll ON ll.lancamento_id = l.id
    JOIN plano_contas pc ON pc.id = ll.conta_id
    WHERE l.empresa_id = $1
      AND l.deleted_at IS NULL
      AND pc.deleted_at IS NULL
      AND l.data BETWEEN $2::date AND $3::date
      AND l.tipo_origem <> 'SALDO_INICIAL'
      AND EXISTS (
        SELECT 1
        FROM lancamento_linhas ll_caixa
        JOIN plano_contas pc_caixa ON pc_caixa.id = ll_caixa.conta_id
        WHERE ll_caixa.lancamento_id = l.id
          AND pc_caixa.codigo = ANY($4::text[])
      )
    ORDER BY l.data ASC, l.id ASC, ll.id ASC
  `;

  const result = await db.query(query, [empresaId, dataInicial, dataFinal, codigosCaixa]);

  return result.rows.map((row) => {
    const valorCentavos = paraCentavos(row.valor);
    return {
      ...row,
      valor_centavos: valorCentavos,
      assinado_centavos: row.partida === 'D' ? valorCentavos : -valorCentavos
    };
  });
}

module.exports = {
  paraCentavos,
  paraReais,
  saldoNaturalCentavos,
  saldoResultadoCentavos,
  saldosAcumulados,
  movimentoPeriodo,
  contasCaixa,
  saldoCaixaAte,
  saldoCaixaInicial,
  movimentosCaixaDetalhados
};
