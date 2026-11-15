const saldos = require('./saldos');
const {
  GRUPOS_ATIVO,
  GRUPOS_PASSIVO,
  normalizarSubtipoAtivo,
  normalizarSubtipoPassivo
} = require('./constantes');

function ordenarPorCodigo(a, b) {
  return String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true });
}

function montarGrupos(contas, ordem, normalizarSubtipo) {
  const porGrupo = new Map();

  for (const conta of contas) {
    if (conta.saldo_centavos === 0) continue;
    const grupo = normalizarSubtipo(conta.subtipo);
    if (!porGrupo.has(grupo)) porGrupo.set(grupo, []);
    porGrupo.get(grupo).push(conta);
  }

  const grupos = [];
  let totalCentavos = 0;

  for (const nome of ordem) {
    const itens = porGrupo.get(nome);
    if (!itens || itens.length === 0) continue;

    itens.sort(ordenarPorCodigo);
    const totalGrupoCentavos = itens.reduce((acc, conta) => acc + conta.saldo_centavos, 0);
    totalCentavos += totalGrupoCentavos;

    grupos.push({
      subtipo: nome,
      total: saldos.paraReais(totalGrupoCentavos),
      contas: itens.map((conta) => ({
        codigo: conta.codigo,
        nome: conta.nome,
        saldo: saldos.paraReais(conta.saldo_centavos)
      }))
    });
  }

  return { grupos, totalCentavos };
}

// Função pura: recebe as contas com saldo acumulado e monta o Balanço.
function montarBalanco(contas, dataReferencia, empresaId) {
  const contasAtivo = contas.filter((conta) => conta.tipo === 'Ativo');
  const contasPassivo = contas.filter((conta) => conta.tipo === 'Passivo');
  const contasPl = contas.filter((conta) => conta.tipo === 'Patrimônio Líquido');
  const contasResultado = contas.filter((conta) => conta.tipo === 'Receita' || conta.tipo === 'Despesa');
  const contasApuracao = contas.filter((conta) => conta.tipo === 'Apuração do Resultado');

  const ativo = montarGrupos(contasAtivo, GRUPOS_ATIVO, normalizarSubtipoAtivo);
  const passivo = montarGrupos(contasPassivo, GRUPOS_PASSIVO, normalizarSubtipoPassivo);

  const receitasCentavos = contasResultado
    .filter((conta) => conta.tipo === 'Receita')
    .reduce((acc, conta) => acc + conta.saldo_centavos, 0);

  const despesasCentavos = contasResultado
    .filter((conta) => conta.tipo === 'Despesa')
    .reduce((acc, conta) => acc + conta.saldo_centavos, 0);

  const apuracaoCentavos = contasApuracao.reduce(
    (acc, conta) => acc + saldos.saldoResultadoCentavos(conta.liquido_centavos),
    0
  );

  const resultadoCentavos = receitasCentavos - despesasCentavos + apuracaoCentavos;

  const contasPatrimonioLiquido = contasPl
    .filter((conta) => conta.saldo_centavos !== 0)
    .sort(ordenarPorCodigo);

  const plContasCentavos = contasPatrimonioLiquido.reduce(
    (acc, conta) => acc + conta.saldo_centavos,
    0
  );

  const plTotalCentavos = plContasCentavos + resultadoCentavos;
  const passivoMaisPlCentavos = passivo.totalCentavos + plTotalCentavos;
  const diferencaCentavos = ativo.totalCentavos - passivoMaisPlCentavos;

  const alertas = [];

  if (diferencaCentavos !== 0) {
    alertas.push({
      tipo: 'inconsistencia',
      mensagem: `O Balanço não fecha: a diferença entre Ativo (${saldos.paraReais(ativo.totalCentavos)}) e Passivo + PL (${saldos.paraReais(passivoMaisPlCentavos)}) é de ${saldos.paraReais(diferencaCentavos)}.`
    });
  }

  if (contas.length === 0) {
    alertas.push({
      tipo: 'info',
      mensagem: 'Nenhum lançamento encontrado até a data de referência.'
    });
  }

  return {
    empresa_id: Number(empresaId),
    data_referencia: dataReferencia,
    ativo: {
      total: saldos.paraReais(ativo.totalCentavos),
      grupos: ativo.grupos
    },
    passivo: {
      total: saldos.paraReais(passivo.totalCentavos),
      grupos: passivo.grupos
    },
    patrimonio_liquido: {
      total: saldos.paraReais(plTotalCentavos),
      contas: contasPatrimonioLiquido.map((conta) => ({
        codigo: conta.codigo,
        nome: conta.nome,
        saldo: saldos.paraReais(conta.saldo_centavos)
      })),
      resultado_exercicio: {
        valor: saldos.paraReais(resultadoCentavos),
        origem: 'Receitas − Despesas acumuladas e Apuração do Resultado'
      }
    },
    totais: {
      ativo: saldos.paraReais(ativo.totalCentavos),
      passivo: saldos.paraReais(passivo.totalCentavos),
      patrimonio_liquido: saldos.paraReais(plTotalCentavos),
      passivo_mais_pl: saldos.paraReais(passivoMaisPlCentavos),
      diferenca: saldos.paraReais(diferencaCentavos),
      fecha: diferencaCentavos === 0
    },
    alertas
  };
}

async function gerarBalanco(empresaId, dataReferencia) {
  const contas = await saldos.saldosAcumulados(empresaId, dataReferencia);
  return montarBalanco(contas, dataReferencia, empresaId);
}

module.exports = {
  montarBalanco,
  gerarBalanco
};
