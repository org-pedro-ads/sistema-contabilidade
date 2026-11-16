const test = require('node:test');
const assert = require('node:assert/strict');

const { montarBalanco } = require('../src/services/relatorios/balanco');
const { montarDre } = require('../src/services/relatorios/dre');
const { calcularFluxos, montarDfc } = require('../src/services/relatorios/dfc');

// Cenário de referência (valores em centavos):
// 01/01 Saldo inicial: Caixa 10.000 / Capital Social 10.000
// 02/01 Compra de móveis à vista: 3.000
// 10/01 Venda à vista: 5.000
// 15/01 Aluguel pago: 1.000
const contasAcumuladas = [
  { codigo: '1.0.1', nome: 'Caixa', tipo: 'Ativo', subtipo: 'Circulante', natureza: 'D', saldo_centavos: 1100000, liquido_centavos: 1100000 },
  { codigo: '2.2.3', nome: 'Móveis e Utensílios', tipo: 'Ativo', subtipo: 'Ativo Imobilizado', natureza: 'D', saldo_centavos: 300000, liquido_centavos: 300000 },
  { codigo: '4.0.1', nome: 'Capital Social', tipo: 'Patrimônio Líquido', subtipo: null, natureza: 'C', saldo_centavos: 1000000, liquido_centavos: -1000000 },
  { codigo: '6.0.1', nome: 'Receita de Vendas', tipo: 'Receita', subtipo: null, natureza: 'C', saldo_centavos: 500000, liquido_centavos: -500000 },
  { codigo: '5.1.2', nome: 'Despesa com Aluguel', tipo: 'Despesa', subtipo: null, natureza: 'D', saldo_centavos: 100000, liquido_centavos: 100000 }
];

const contasMovimento = [
  { codigo: '1.0.1', nome: 'Caixa', tipo: 'Ativo', subtipo: 'Circulante', natureza: 'D', saldo_centavos: 100000, liquido_centavos: 100000 },
  { codigo: '2.2.3', nome: 'Móveis e Utensílios', tipo: 'Ativo', subtipo: 'Ativo Imobilizado', natureza: 'D', saldo_centavos: 300000, liquido_centavos: 300000 },
  { codigo: '6.0.1', nome: 'Receita de Vendas', tipo: 'Receita', subtipo: null, natureza: 'C', saldo_centavos: 500000, liquido_centavos: -500000 },
  { codigo: '5.1.2', nome: 'Despesa com Aluguel', tipo: 'Despesa', subtipo: null, natureza: 'D', saldo_centavos: 100000, liquido_centavos: 100000 }
];

function linha(lancamentoId, codigo, nome, tipo, subtipo, natureza, partida, valorCentavos) {
  return {
    lancamento_id: lancamentoId,
    data: '2026-01-10',
    historico: 'Teste',
    codigo,
    nome,
    tipo,
    subtipo,
    natureza,
    partida,
    assinado_centavos: partida === 'D' ? valorCentavos : -valorCentavos,
    valor_centavos: valorCentavos
  };
}

test('Balanço fecha e apresenta resultado calculado no PL', () => {
  const relatorio = montarBalanco(contasAcumuladas, '2026-01-31', 1);

  assert.equal(relatorio.totais.ativo, 14000);
  assert.equal(relatorio.totais.passivo, 0);
  assert.equal(relatorio.totais.patrimonio_liquido, 14000);
  assert.equal(relatorio.totais.diferenca, 0);
  assert.equal(relatorio.totais.fecha, true);
  assert.equal(relatorio.patrimonio_liquido.resultado_exercicio.valor, 4000);
  assert.equal(relatorio.ativo.grupos.length, 2);
});

test('Balanço deduz contas de ativo contra-natureza (depreciação acumulada)', () => {
  const contas = [
    { codigo: '2.2.2', nome: 'Veículos', tipo: 'Ativo', subtipo: 'Ativo Imobilizado', natureza: 'D', saldo_centavos: 3500000, liquido_centavos: 3500000 },
    { codigo: '2.2.4', nome: 'Depreciação Acumulada', tipo: 'Ativo', subtipo: 'Ativo Imobilizado', natureza: 'C', saldo_centavos: 70000, liquido_centavos: -70000 },
    { codigo: '4.0.1', nome: 'Capital Social', tipo: 'Patrimônio Líquido', subtipo: null, natureza: 'C', saldo_centavos: 3430000, liquido_centavos: -3430000 }
  ];

  const relatorio = montarBalanco(contas, '2026-11-30', 1);

  assert.equal(relatorio.totais.ativo, 34300);
  assert.equal(relatorio.totais.passivo, 0);
  assert.equal(relatorio.totais.patrimonio_liquido, 34300);
  assert.equal(relatorio.totais.fecha, true);

  const grupo = relatorio.ativo.grupos.find((item) => item.subtipo === 'Ativo Imobilizado');
  const depreciacao = grupo.contas.find((conta) => conta.codigo === '2.2.4');
  assert.equal(grupo.total, 34300);
  assert.equal(depreciacao.saldo, -700);
});

test('DRE calcula o resultado líquido e ignora contas patrimoniais', () => {
  const relatorio = montarDre(contasMovimento, { data_inicial: '2026-01-01', data_final: '2026-01-31' }, 1);

  assert.equal(relatorio.totais.receita_bruta, 5000);
  assert.equal(relatorio.totais.custos, 0);
  assert.equal(relatorio.totais.lucro_bruto, 5000);
  assert.equal(relatorio.totais.despesas_operacionais, -1000);
  assert.equal(relatorio.totais.resultado_operacional, 4000);
  assert.equal(relatorio.totais.resultado_liquido, 4000);
  assert.equal(relatorio.alertas.length, 0);
});

test('DFC direta classifica operacional/investimento e ignora transferência interna', () => {
  const linhas = [
    // Compra de móveis à vista
    linha(2, '2.2.3', 'Móveis e Utensílios', 'Ativo', 'Ativo Imobilizado', 'D', 'D', 300000),
    linha(2, '1.0.1', 'Caixa', 'Ativo', 'Circulante', 'D', 'C', 300000),
    // Venda à vista
    linha(3, '1.0.1', 'Caixa', 'Ativo', 'Circulante', 'D', 'D', 500000),
    linha(3, '6.0.1', 'Receita de Vendas', 'Receita', null, 'C', 'C', 500000),
    // Aluguel pago
    linha(4, '5.1.2', 'Despesa com Aluguel', 'Despesa', null, 'D', 'D', 100000),
    linha(4, '1.0.1', 'Caixa', 'Ativo', 'Circulante', 'D', 'C', 100000),
    // Transferência Caixa -> Banco
    linha(5, '1.0.2', 'Bancos Conta Movimento', 'Ativo', 'Circulante', 'D', 'D', 50000),
    linha(5, '1.0.1', 'Caixa', 'Ativo', 'Circulante', 'D', 'C', 50000)
  ];

  const { fluxos, transferenciasInternas, alertas } = calcularFluxos(linhas, ['1.0.1', '1.0.2']);

  assert.equal(fluxos.operacional.total, 4000);
  assert.equal(fluxos.investimento.total, -3000);
  assert.equal(fluxos.financiamento.total, 0);
  assert.equal(transferenciasInternas, 1);
  assert.equal(alertas.length, 0);

  const relatorio = montarDfc({
    empresaId: 1,
    periodo: { data_inicial: '2026-01-01', data_final: '2026-01-31' },
    codigosCaixa: ['1.0.1', '1.0.2'],
    linhas,
    saldoInicialCentavos: 1000000,
    saldoFinalCentavos: 1100000
  });

  assert.equal(relatorio.fluxo_liquido, 1000);
  assert.equal(relatorio.saldo_final_calculado, 11000);
  assert.equal(relatorio.saldo_final_contabil, 11000);
  assert.equal(relatorio.conciliacao_ok, true);
});
