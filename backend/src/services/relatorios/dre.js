const saldos = require('./saldos');
const { classificarContaDre } = require('./constantes');

function ordenarPorCodigo(a, b) {
  return String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true });
}

function montarContas(grupo, sinal) {
  return grupo
    .slice()
    .sort(ordenarPorCodigo)
    .map((conta) => ({
      codigo: conta.codigo,
      nome: conta.nome,
      valor: saldos.paraReais(sinal * conta.saldo_centavos)
    }));
}

function somarCentavos(grupo) {
  return grupo.reduce((acc, conta) => acc + conta.saldo_centavos, 0);
}

// Função pura: recebe o movimento do período e monta a DRE.
function montarDre(contas, periodo, empresaId) {
  const grupos = {
    receita_bruta: [],
    custos: [],
    despesas_operacionais: [],
    despesas_financeiras: [],
    receita_financeira: [],
    irpj: [],
    outras_receitas: [],
    outras_despesas: []
  };

  const alertas = [];
  const rotulos = {
    receita_bruta: 'Receita Bruta',
    custos: 'Custos',
    despesas_operacionais: 'Despesas Operacionais',
    despesas_financeiras: 'Despesas Financeiras',
    receita_financeira: 'Receitas Financeiras',
    irpj: 'IRPJ e CSLL',
    outras_receitas: 'Outras Receitas',
    outras_despesas: 'Outras Despesas'
  };

  for (const conta of contas) {
    if (conta.saldo_centavos === 0) continue;

    // A DRE considera apenas contas de resultado. Movimentos patrimoniais
    // (Ativo, Passivo, PL) não entram na demonstração.
    if (conta.tipo !== 'Receita' && conta.tipo !== 'Despesa') continue;

    const classificacao = classificarContaDre(conta);
    if (!classificacao) continue;

    grupos[classificacao.chave].push(conta);

    if (!classificacao.mapeada) {
      alertas.push({
        tipo: 'aviso',
        mensagem: `Conta ${conta.codigo} - ${conta.nome} não está no mapa da DRE e foi incluída em "${rotulos[classificacao.chave]}".`
      });
    }
  }

  const receitaBruta = somarCentavos(grupos.receita_bruta);
  const custos = somarCentavos(grupos.custos);
  const despesasOperacionais = somarCentavos(grupos.despesas_operacionais);
  const despesasFinanceiras = somarCentavos(grupos.despesas_financeiras);
  const receitaFinanceira = somarCentavos(grupos.receita_financeira);
  const irpj = somarCentavos(grupos.irpj);
  const outrasReceitas = somarCentavos(grupos.outras_receitas);
  const outrasDespesas = somarCentavos(grupos.outras_despesas);

  const lucroBruto = receitaBruta - custos;
  const resultadoOperacional = lucroBruto - despesasOperacionais;
  const resultadoAntesIrpj =
    resultadoOperacional -
    despesasFinanceiras +
    receitaFinanceira +
    outrasReceitas -
    outrasDespesas;
  const resultadoLiquido = resultadoAntesIrpj - irpj;

  const linhas = [
    {
      chave: 'receita_bruta',
      descricao: 'Receita Bruta',
      valor: saldos.paraReais(receitaBruta),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.receita_bruta, 1)
    },
    {
      chave: 'custos',
      descricao: '(−) Custos',
      valor: saldos.paraReais(-custos),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.custos, -1)
    },
    {
      chave: 'lucro_bruto',
      descricao: '= Lucro Bruto',
      valor: saldos.paraReais(lucroBruto),
      nivel: 0,
      tipo: 'total',
      contas: []
    },
    {
      chave: 'despesas_operacionais',
      descricao: '(−) Despesas Operacionais',
      valor: saldos.paraReais(-despesasOperacionais),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.despesas_operacionais, -1)
    },
    {
      chave: 'resultado_operacional',
      descricao: '= Resultado Operacional',
      valor: saldos.paraReais(resultadoOperacional),
      nivel: 0,
      tipo: 'total',
      contas: []
    },
    {
      chave: 'despesas_financeiras',
      descricao: '(−) Despesas Financeiras',
      valor: saldos.paraReais(-despesasFinanceiras),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.despesas_financeiras, -1)
    },
    {
      chave: 'receita_financeira',
      descricao: '(+) Receitas Financeiras',
      valor: saldos.paraReais(receitaFinanceira),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.receita_financeira, 1)
    }
  ];

  if (outrasReceitas !== 0) {
    linhas.push({
      chave: 'outras_receitas',
      descricao: '(+) Outras Receitas',
      valor: saldos.paraReais(outrasReceitas),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.outras_receitas, 1)
    });
  }

  if (outrasDespesas !== 0) {
    linhas.push({
      chave: 'outras_despesas',
      descricao: '(−) Outras Despesas',
      valor: saldos.paraReais(-outrasDespesas),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.outras_despesas, -1)
    });
  }

  linhas.push(
    {
      chave: 'resultado_antes_irpj',
      descricao: '= Resultado antes do IRPJ e CSLL',
      valor: saldos.paraReais(resultadoAntesIrpj),
      nivel: 0,
      tipo: 'total',
      contas: []
    },
    {
      chave: 'irpj',
      descricao: '(−) IRPJ e CSLL',
      valor: saldos.paraReais(-irpj),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.irpj, -1)
    },
    {
      chave: 'resultado_liquido',
      descricao: '= Resultado Líquido do Exercício',
      valor: saldos.paraReais(resultadoLiquido),
      nivel: 0,
      tipo: 'total',
      contas: []
    }
  );

  if (contas.length === 0) {
    alertas.push({
      tipo: 'info',
      mensagem: 'Nenhum lançamento encontrado no período selecionado.'
    });
  }

  return {
    empresa_id: Number(empresaId),
    periodo,
    linhas,
    totais: {
      receita_bruta: saldos.paraReais(receitaBruta),
      custos: saldos.paraReais(-custos),
      lucro_bruto: saldos.paraReais(lucroBruto),
      despesas_operacionais: saldos.paraReais(-despesasOperacionais),
      resultado_operacional: saldos.paraReais(resultadoOperacional),
      despesas_financeiras: saldos.paraReais(-despesasFinanceiras),
      receita_financeira: saldos.paraReais(receitaFinanceira),
      outras_receitas: saldos.paraReais(outrasReceitas),
      outras_despesas: saldos.paraReais(-outrasDespesas),
      resultado_antes_irpj: saldos.paraReais(resultadoAntesIrpj),
      irpj: saldos.paraReais(-irpj),
      resultado_liquido: saldos.paraReais(resultadoLiquido)
    },
    alertas
  };
}

async function gerarDre(empresaId, dataInicial, dataFinal) {
  const contas = await saldos.movimentoPeriodo(empresaId, dataInicial, dataFinal);
  return montarDre(contas, { data_inicial: dataInicial, data_final: dataFinal }, empresaId);
}

module.exports = {
  montarDre,
  gerarDre
};
