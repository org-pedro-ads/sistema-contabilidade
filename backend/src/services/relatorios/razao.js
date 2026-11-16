const db = require('../../config/db');
const { paraCentavos, paraReais } = require('./saldos');

function ordenarPorCodigo(a, b) {
  return String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true });
}

// Natureza do saldo a partir do saldo líquido (débitos - créditos).
// Positivo = devedor; negativo = credor; zero = sem saldo.
function naturezaDoSaldo(liquidoCentavos) {
  if (liquidoCentavos > 0) return 'D';
  if (liquidoCentavos < 0) return 'C';
  return '—';
}

// Saldo natural: contas devedoras (D) crescem com débitos;
// credoras (C) crescem com créditos.
function saldoNaturalCentavos(conta, liquidoCentavos) {
  return conta.natureza === 'D' ? liquidoCentavos : -liquidoCentavos;
}

function montarSaldo(conta, liquidoCentavos) {
  return {
    liquido: paraReais(liquidoCentavos),
    valor: paraReais(saldoNaturalCentavos(conta, liquidoCentavos)),
    natureza: naturezaDoSaldo(liquidoCentavos)
  };
}

// Função pura: recebe a conta, o saldo anterior e as movimentações do período.
function montarRazao({ empresaId, conta, periodo, saldoAnteriorCentavos = 0, movimentos = [] }) {
  let liquidoAcumulado = saldoAnteriorCentavos;
  let totalDebitosCentavos = 0;
  let totalCreditosCentavos = 0;

  const movimentosFormatados = movimentos.map((movimento) => {
    const valorCentavos = Number.isInteger(movimento.valor_centavos)
      ? movimento.valor_centavos
      : paraCentavos(movimento.valor);

    const assinado = movimento.tipo === 'D' ? valorCentavos : -valorCentavos;

    if (movimento.tipo === 'D') {
      totalDebitosCentavos += valorCentavos;
    } else {
      totalCreditosCentavos += valorCentavos;
    }

    liquidoAcumulado += assinado;

    return {
      linha_id: movimento.linha_id,
      lancamento_id: movimento.lancamento_id,
      numero: movimento.numero,
      data: movimento.data,
      historico: movimento.historico,
      tipo_origem: movimento.tipo_origem,
      tipo: movimento.tipo,
      debito: movimento.tipo === 'D' ? paraReais(valorCentavos) : 0,
      credito: movimento.tipo === 'C' ? paraReais(valorCentavos) : 0,
      saldo_acumulado: paraReais(saldoNaturalCentavos(conta, liquidoAcumulado)),
      natureza_saldo: naturezaDoSaldo(liquidoAcumulado)
    };
  });

  const saldoFinalCentavos = liquidoAcumulado;

  return {
    empresa_id: Number(empresaId),
    periodo,
    conta: {
      id: conta.id,
      codigo: conta.codigo,
      nome: conta.nome,
      tipo: conta.tipo,
      subtipo: conta.subtipo,
      natureza: conta.natureza,
      ativo: conta.ativo
    },
    saldo_anterior: montarSaldo(conta, saldoAnteriorCentavos),
    movimentos: movimentosFormatados,
    totais: {
      debitos: paraReais(totalDebitosCentavos),
      creditos: paraReais(totalCreditosCentavos)
    },
    saldo_final: montarSaldo(conta, saldoFinalCentavos)
  };
}

async function buscarConta(empresaId, contaId) {
  const result = await db.query(
    `SELECT id, codigo, nome, tipo, subtipo, natureza, ativo
       FROM plano_contas
      WHERE id = $1 AND empresa_id = $2 AND deleted_at IS NULL`,
    [contaId, empresaId]
  );

  return result.rows[0] || null;
}

async function saldoAnteriorCentavos(empresaId, contaId, dataInicial) {
  const result = await db.query(
    `
      SELECT COALESCE(SUM(CASE WHEN ll.tipo = 'D' THEN ll.valor ELSE -ll.valor END), 0) AS liquido
      FROM lancamento_linhas ll
      JOIN lancamentos l ON l.id = ll.lancamento_id
      WHERE ll.conta_id = $1
        AND l.empresa_id = $2
        AND l.deleted_at IS NULL
        AND l.data < $3::date
    `,
    [contaId, empresaId, dataInicial]
  );

  return paraCentavos(result.rows[0].liquido);
}

async function movimentosDaConta(empresaId, contaId, dataInicial, dataFinal) {
  const result = await db.query(
    `
      SELECT ll.id AS linha_id,
             l.id AS lancamento_id,
             l.numero,
             to_char(l.data, 'YYYY-MM-DD') AS data,
             l.historico,
             l.tipo_origem,
             ll.tipo,
             ll.valor
      FROM lancamento_linhas ll
      JOIN lancamentos l ON l.id = ll.lancamento_id
      WHERE ll.conta_id = $1
        AND l.empresa_id = $2
        AND l.deleted_at IS NULL
        AND l.data BETWEEN $3::date AND $4::date
      ORDER BY l.data ASC, l.numero ASC, ll.id ASC
    `,
    [contaId, empresaId, dataInicial, dataFinal]
  );

  return result.rows.map((row) => ({
    ...row,
    valor_centavos: paraCentavos(row.valor)
  }));
}

async function gerarRazao(empresaId, contaId, dataInicial, dataFinal) {
  const conta = await buscarConta(empresaId, contaId);

  if (!conta) return null;

  const [saldoAnterior, movimentos] = await Promise.all([
    saldoAnteriorCentavos(empresaId, contaId, dataInicial),
    movimentosDaConta(empresaId, contaId, dataInicial, dataFinal)
  ]);

  return montarRazao({
    empresaId,
    conta,
    periodo: { data_inicial: dataInicial, data_final: dataFinal },
    saldoAnteriorCentavos: saldoAnterior,
    movimentos
  });
}

module.exports = {
  montarRazao,
  gerarRazao,
  buscarConta,
  ordenarPorCodigo,
  naturezaDoSaldo,
  saldoNaturalCentavos
};
