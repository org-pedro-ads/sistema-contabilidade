const saldos = require('./saldos');
const { CONTAS_CAIXA, classificarAtividadeDfc } = require('./constantes');

function novoItem(atividade, conta) {
  return {
    atividade,
    conta_codigo: conta.codigo,
    conta_nome: conta.nome,
    valor_centavos: 0
  };
}

// Função pura: agrupa as linhas dos lançamentos em fluxos por atividade.
// Regra: cada contrapartida de uma movimentação de caixa é alocada na sua
// atividade com o sinal inverso ao da partida (o caixa recebe o espelho).
function calcularFluxos(linhas, codigosCaixa) {
  const contasCaixa = new Set(codigosCaixa);
  const porLancamento = new Map();

  for (const linha of linhas) {
    if (!porLancamento.has(linha.lancamento_id)) {
      porLancamento.set(linha.lancamento_id, {
        lancamento_id: linha.lancamento_id,
        data: linha.data,
        historico: linha.historico,
        linhas: []
      });
    }
    porLancamento.get(linha.lancamento_id).linhas.push(linha);
  }

  const itens = new Map();
  const alertas = [];
  let transferenciasInternas = 0;

  for (const lancamento of porLancamento.values()) {
    const linhasCaixa = lancamento.linhas.filter((linha) => contasCaixa.has(linha.codigo));
    const contrapartidas = lancamento.linhas.filter((linha) => !contasCaixa.has(linha.codigo));

    // Transferência entre contas de caixa (ex.: Caixa -> Banco) não é fluxo.
    if (contrapartidas.length === 0) {
      transferenciasInternas += 1;
      continue;
    }

    const movimentoCaixaCentavos = linhasCaixa.reduce(
      (acc, linha) => acc + linha.assinado_centavos,
      0
    );

    let alocadoCentavos = 0;

    for (const contrapartida of contrapartidas) {
      const valorCentavos = -contrapartida.assinado_centavos;
      if (valorCentavos === 0) continue;

      const atividade = classificarAtividadeDfc(contrapartida);
      const chave = `${atividade}|${contrapartida.codigo}`;

      if (!itens.has(chave)) {
        itens.set(chave, novoItem(atividade, contrapartida));
      }

      itens.get(chave).valor_centavos += valorCentavos;
      alocadoCentavos += valorCentavos;
    }

    const diferencaCentavos = movimentoCaixaCentavos - alocadoCentavos;
    if (diferencaCentavos !== 0) {
      const chave = 'nao_classificado|AJUSTE';
      if (!itens.has(chave)) {
        itens.set(chave, {
          atividade: 'nao_classificado',
          conta_codigo: '—',
          conta_nome: 'Valor não classificado',
          valor_centavos: 0
        });
      }
      itens.get(chave).valor_centavos += diferencaCentavos;

      alertas.push({
        tipo: 'inconsistencia',
        mensagem: `O lançamento #${lancamento.lancamento_id} (${lancamento.data}) movimenta caixa, mas as contrapartidas não fecham a diferença de ${saldos.paraReais(diferencaCentavos)}.`
      });
    }
  }

  const fluxos = {
    operacional: { total: 0, itens: [] },
    investimento: { total: 0, itens: [] },
    financiamento: { total: 0, itens: [] }
  };

  const naoClassificados = [];

  for (const item of itens.values()) {
    const itemSaida = {
      descricao: item.conta_nome,
      conta_codigo: item.conta_codigo,
      conta_nome: item.conta_nome,
      valor: saldos.paraReais(item.valor_centavos),
      natureza: item.valor_centavos >= 0 ? 'entrada' : 'saida'
    };

    if (item.atividade === 'nao_classificado') {
      naoClassificados.push(itemSaida);
      continue;
    }

    fluxos[item.atividade].itens.push(itemSaida);
  }

  for (const atividade of Object.keys(fluxos)) {
    fluxos[atividade].itens.sort((a, b) =>
      String(a.conta_codigo).localeCompare(String(b.conta_codigo), 'pt-BR', { numeric: true })
    );

    const totalCentavos = fluxos[atividade].itens.reduce(
      (acc, item) => acc + Math.round(item.valor * 100),
      0
    );

    fluxos[atividade] = {
      total: saldos.paraReais(totalCentavos),
      itens: fluxos[atividade].itens
    };
  }

  if (naoClassificados.length > 0) {
    fluxos.nao_classificado = {
      total: saldos.paraReais(
        naoClassificados.reduce((acc, item) => acc + Math.round(item.valor * 100), 0)
      ),
      itens: naoClassificados
    };
  }

  return { fluxos, transferenciasInternas, alertas };
}

function montarDfc({
  empresaId,
  periodo,
  codigosCaixa,
  linhas,
  saldoInicialCentavos,
  saldoFinalCentavos,
  contasCaixaEncontradas = true
}) {
  const { fluxos, transferenciasInternas, alertas } = calcularFluxos(linhas, codigosCaixa);

  const totalCentavos = Object.values(fluxos).reduce(
    (acc, fluxo) => acc + Math.round(fluxo.total * 100),
    0
  );

  const saldoFinalCalculadoCentavos = saldoInicialCentavos + totalCentavos;
  const conciliacaoOk = saldoFinalCalculadoCentavos === saldoFinalCentavos;

  if (!conciliacaoOk) {
    alertas.push({
      tipo: 'inconsistencia',
      mensagem: `A conciliação do caixa não fecha: saldo inicial + fluxos = ${saldos.paraReais(saldoFinalCalculadoCentavos)}, mas o saldo contábil das contas de caixa é ${saldos.paraReais(saldoFinalCentavos)}.`
    });
  }

  if (!contasCaixaEncontradas) {
    alertas.push({
      tipo: 'aviso',
      mensagem: 'Nenhuma conta de caixa (1.0.1 ou 1.0.2) foi encontrada no plano de contas desta empresa.'
    });
  } else if (linhas.length === 0) {
    alertas.push({
      tipo: 'info',
      mensagem: 'Nenhum movimento de caixa encontrado no período selecionado.'
    });
  }

  return {
    empresa_id: Number(empresaId),
    periodo,
    metodo: 'direto',
    contas_caixa: codigosCaixa,
    saldo_inicial_caixa: saldos.paraReais(saldoInicialCentavos),
    fluxos,
    fluxo_liquido: saldos.paraReais(totalCentavos),
    saldo_final_calculado: saldos.paraReais(saldoFinalCalculadoCentavos),
    saldo_final_contabil: saldos.paraReais(saldoFinalCentavos),
    conciliacao_ok: conciliacaoOk,
    transferencias_internas: transferenciasInternas,
    alertas
  };
}

async function gerarDfc(empresaId, dataInicial, dataFinal) {
  const contas = await saldos.contasCaixa(empresaId);
  const codigosCaixa = contas.length > 0 ? contas.map((conta) => conta.codigo) : CONTAS_CAIXA;

  const [linhas, saldoInicialCentavos, saldoFinalCentavos] = await Promise.all([
    saldos.movimentosCaixaDetalhados(empresaId, dataInicial, dataFinal, codigosCaixa),
    saldos.saldoCaixaInicial(empresaId, dataInicial, dataFinal),
    saldos.saldoCaixaAte(empresaId, dataFinal)
  ]);

  return montarDfc({
    empresaId,
    periodo: { data_inicial: dataInicial, data_final: dataFinal },
    codigosCaixa,
    linhas,
    saldoInicialCentavos,
    saldoFinalCentavos,
    contasCaixaEncontradas: contas.length > 0
  });
}

module.exports = {
  calcularFluxos,
  montarDfc,
  gerarDfc
};
