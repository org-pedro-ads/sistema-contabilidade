const saldos = require('./saldos');
const { paraReais } = require('./dinheiro');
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
      valor: paraReais(sinal * conta.saldo_centavos)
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
  let contasDeResultado = 0;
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
    contasDeResultado += 1;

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
      valor: paraReais(receitaBruta),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.receita_bruta, 1)
    },
    {
      chave: 'custos',
      descricao: '(−) Custos',
      valor: paraReais(-custos),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.custos, -1)
    },
    {
      chave: 'lucro_bruto',
      descricao: '= Lucro Bruto',
      valor: paraReais(lucroBruto),
      nivel: 0,
      tipo: 'total',
      contas: []
    },
    {
      chave: 'despesas_operacionais',
      descricao: '(−) Despesas Operacionais',
      valor: paraReais(-despesasOperacionais),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.despesas_operacionais, -1)
    },
    {
      chave: 'resultado_operacional',
      descricao: '= Resultado Operacional',
      valor: paraReais(resultadoOperacional),
      nivel: 0,
      tipo: 'total',
      contas: []
    },
    {
      chave: 'despesas_financeiras',
      descricao: '(−) Despesas Financeiras',
      valor: paraReais(-despesasFinanceiras),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.despesas_financeiras, -1)
    },
    {
      chave: 'receita_financeira',
      descricao: '(+) Receitas Financeiras',
      valor: paraReais(receitaFinanceira),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.receita_financeira, 1)
    }
  ];

  if (outrasReceitas !== 0) {
    linhas.push({
      chave: 'outras_receitas',
      descricao: '(+) Outras Receitas',
      valor: paraReais(outrasReceitas),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.outras_receitas, 1)
    });
  }

  if (outrasDespesas !== 0) {
    linhas.push({
      chave: 'outras_despesas',
      descricao: '(−) Outras Despesas',
      valor: paraReais(-outrasDespesas),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.outras_despesas, -1)
    });
  }

  linhas.push(
    {
      chave: 'resultado_antes_irpj',
      descricao: '= Resultado antes do IRPJ e CSLL',
      valor: paraReais(resultadoAntesIrpj),
      nivel: 0,
      tipo: 'total',
      contas: []
    },
    {
      chave: 'irpj',
      descricao: '(−) IRPJ e CSLL',
      valor: paraReais(-irpj),
      nivel: 1,
      tipo: 'subtotal',
      contas: montarContas(grupos.irpj, -1)
    },
    {
      chave: 'resultado_liquido',
      descricao: '= Resultado Líquido do Exercício',
      valor: paraReais(resultadoLiquido),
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
  } else if (contasDeResultado === 0) {
    alertas.push({
      tipo: 'info',
      mensagem: 'O período possui lançamentos, mas nenhum movimento de receita ou despesa.'
    });
  }

  return {
    empresa_id: Number(empresaId),
    periodo,
    linhas,
    totais: {
      receita_bruta: paraReais(receitaBruta),
      custos: paraReais(-custos),
      lucro_bruto: paraReais(lucroBruto),
      despesas_operacionais: paraReais(-despesasOperacionais),
      resultado_operacional: paraReais(resultadoOperacional),
      despesas_financeiras: paraReais(-despesasFinanceiras),
      receita_financeira: paraReais(receitaFinanceira),
      outras_receitas: paraReais(outrasReceitas),
      outras_despesas: paraReais(-outrasDespesas),
      resultado_antes_irpj: paraReais(resultadoAntesIrpj),
      irpj: paraReais(-irpj),
      resultado_liquido: paraReais(resultadoLiquido)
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
