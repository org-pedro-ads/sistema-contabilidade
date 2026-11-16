const test = require('node:test');
const assert = require('node:assert/strict');

const { normalizarLinhas, valorParaCentavos } = require('../src/services/lancamentos/validacao');
const { montarRazao } = require('../src/services/relatorios/razao');
const { montarBalancete } = require('../src/services/relatorios/balancete');
const { montarDiario } = require('../src/services/relatorios/diario');

const PERIODO = { data_inicial: '2026-01-01', data_final: '2026-01-31' };

function conta(overrides = {}) {
  return {
    id: 1,
    codigo: '1.0.1',
    nome: 'Caixa',
    tipo: 'Ativo',
    subtipo: 'Circulante',
    natureza: 'D',
    ativo: true,
    ...overrides
  };
}

function movimento(overrides = {}) {
  return {
    linha_id: 1,
    lancamento_id: 10,
    numero: 1,
    data: '2026-01-05',
    historico: 'Movimento',
    tipo_origem: 'MANUAL',
    tipo: 'D',
    valor_centavos: 0,
    ...overrides
  };
}

// ---------------------------------------------------------------- validação

test('Lançamento simples: débito e crédito de R$ 1.000 são aceitos', () => {
  const resultado = normalizarLinhas([
    { conta_id: 1, tipo: 'D', valor: 1000 },
    { conta_id: 2, tipo: 'C', valor: '1000.00' }
  ]);

  assert.equal(resultado.total_debitos_centavos, 100000);
  assert.equal(resultado.total_creditos_centavos, 100000);
  assert.equal(resultado.linhas.length, 2);
});

test('Lançamento composto: débito de R$ 1.000 em duas contas contra um crédito', () => {
  const resultado = normalizarLinhas([
    { conta_id: 1, tipo: 'D', valor: 600 },
    { conta_id: 2, tipo: 'D', valor: 400 },
    { conta_id: 3, tipo: 'C', valor: 1000 }
  ]);

  assert.equal(resultado.total_debitos_centavos, 100000);
  assert.equal(resultado.total_creditos_centavos, 100000);
  assert.equal(resultado.linhas.length, 3);
});

test('Lançamento com débitos diferentes dos créditos é rejeitado', () => {
  assert.throws(
    () => normalizarLinhas([
      { conta_id: 1, tipo: 'D', valor: 1000 },
      { conta_id: 2, tipo: 'C', valor: 900 }
    ]),
    (erro) => erro.status === 400 && /desequilibradas/i.test(erro.message)
  );
});

test('Valores zerados ou negativos são rejeitados', () => {
  assert.throws(
    () => normalizarLinhas([
      { conta_id: 1, tipo: 'D', valor: 0 },
      { conta_id: 2, tipo: 'C', valor: 0 }
    ]),
    (erro) => erro.status === 400 && /maior que zero/i.test(erro.message)
  );

  assert.throws(
    () => normalizarLinhas([
      { conta_id: 1, tipo: 'D', valor: -10 },
      { conta_id: 2, tipo: 'C', valor: -10 }
    ]),
    (erro) => erro.status === 400 && /maior que zero/i.test(erro.message)
  );
});

test('Conversão monetária aceita string com vírgula e limita a duas casas', () => {
  assert.equal(valorParaCentavos('1234,56'), 123456);
  assert.equal(valorParaCentavos('1234.5'), 123450);
  assert.equal(valorParaCentavos('0.001'), null);
  assert.equal(valorParaCentavos('abc'), null);
});

// ------------------------------------------------------------------- razão

test('Razão de conta devedora calcula saldo anterior e saldo progressivo', () => {
  const relatorio = montarRazao({
    empresaId: 1,
    conta: conta(),
    periodo: PERIODO,
    saldoAnteriorCentavos: 100000,
    movimentos: [
      movimento({ linha_id: 1, tipo: 'D', valor_centavos: 50000, numero: 1 }),
      movimento({ linha_id: 2, tipo: 'C', valor_centavos: 20000, numero: 2 })
    ]
  });

  assert.equal(relatorio.saldo_anterior.valor, 1000);
  assert.equal(relatorio.saldo_anterior.natureza, 'D');
  assert.equal(relatorio.movimentos[0].saldo_acumulado, 1500);
  assert.equal(relatorio.movimentos[0].natureza_saldo, 'D');
  assert.equal(relatorio.movimentos[1].saldo_acumulado, 1300);
  assert.equal(relatorio.saldo_final.valor, 1300);
  assert.equal(relatorio.saldo_final.natureza, 'D');
  assert.equal(relatorio.totais.debitos, 500);
  assert.equal(relatorio.totais.creditos, 200);
});

test('Razão de conta credora respeita a natureza e movimentações mistas', () => {
  const relatorio = montarRazao({
    empresaId: 1,
    conta: conta({ id: 2, codigo: '4.0.1', nome: 'Capital Social', tipo: 'Patrimônio Líquido', subtipo: null, natureza: 'C' }),
    periodo: PERIODO,
    saldoAnteriorCentavos: -100000,
    movimentos: [
      movimento({ linha_id: 1, tipo: 'C', valor_centavos: 30000, numero: 1 }),
      movimento({ linha_id: 2, tipo: 'D', valor_centavos: 10000, numero: 2 })
    ]
  });

  assert.equal(relatorio.saldo_anterior.valor, 1000);
  assert.equal(relatorio.saldo_anterior.natureza, 'C');
  assert.equal(relatorio.movimentos[0].saldo_acumulado, 1300);
  assert.equal(relatorio.movimentos[1].saldo_acumulado, 1200);
  assert.equal(relatorio.saldo_final.valor, 1200);
  assert.equal(relatorio.saldo_final.natureza, 'C');
});

test('Razão identifica saldo contra a natureza da conta', () => {
  const relatorio = montarRazao({
    empresaId: 1,
    conta: conta(),
    periodo: PERIODO,
    saldoAnteriorCentavos: -50000,
    movimentos: []
  });

  assert.equal(relatorio.saldo_anterior.valor, -500);
  assert.equal(relatorio.saldo_anterior.natureza, 'C');
  assert.equal(relatorio.saldo_final.valor, -500);
});

// ---------------------------------------------------------------- balancete

const contasBalancete = [
  { id: 1, codigo: '1.0.1', nome: 'Caixa', tipo: 'Ativo', subtipo: 'Circulante', natureza: 'D', liquido_anterior_centavos: 100000, debitos_centavos: 50000, creditos_centavos: 20000 },
  { id: 2, codigo: '4.0.1', nome: 'Capital Social', tipo: 'Patrimônio Líquido', subtipo: null, natureza: 'C', liquido_anterior_centavos: -100000, debitos_centavos: 0, creditos_centavos: 50000 },
  { id: 3, codigo: '6.0.1', nome: 'Receita de Vendas', tipo: 'Receita', subtipo: null, natureza: 'C', liquido_anterior_centavos: 0, debitos_centavos: 0, creditos_centavos: 50000 },
  { id: 4, codigo: '5.1.2', nome: 'Despesa com Aluguel', tipo: 'Despesa', subtipo: null, natureza: 'D', liquido_anterior_centavos: 0, debitos_centavos: 70000, creditos_centavos: 0 }
];

test('Balancete equilibrado com várias contas e totais iguais', () => {
  const relatorio = montarBalancete({ empresaId: 1, periodo: PERIODO, contas: contasBalancete });

  assert.equal(relatorio.contas.length, 4);
  assert.equal(relatorio.totais.saldo_anterior_devedor, 1000);
  assert.equal(relatorio.totais.saldo_anterior_credor, 1000);
  assert.equal(relatorio.totais.debitos, 1200);
  assert.equal(relatorio.totais.creditos, 1200);
  assert.equal(relatorio.totais.saldo_atual_devedor, 2000);
  assert.equal(relatorio.totais.saldo_atual_credor, 2000);
  assert.equal(relatorio.equilibrado, true);
  assert.equal(relatorio.alertas.length, 0);
});

test('Balancete inclui conta com saldo anterior e sem movimento no período', () => {
  const relatorio = montarBalancete({
    empresaId: 1,
    periodo: PERIODO,
    contas: [
      ...contasBalancete,
      { id: 5, codigo: '1.0.5', nome: 'Despesas Antecipadas', tipo: 'Ativo', subtipo: 'Circulante', natureza: 'D', liquido_anterior_centavos: 30000, debitos_centavos: 0, creditos_centavos: 0 }
    ]
  });

  const contaSemMovimento = relatorio.contas.find((linha) => linha.codigo === '1.0.5');
  assert.ok(contaSemMovimento);
  assert.equal(contaSemMovimento.saldo_anterior_devedor, 300);
  assert.equal(contaSemMovimento.debitos, 0);
  assert.equal(contaSemMovimento.saldo_atual_devedor, 300);
});

test('Balancete sinaliza divergência contábil', () => {
  const relatorio = montarBalancete({
    empresaId: 1,
    periodo: PERIODO,
    contas: [
      { id: 1, codigo: '1.0.1', nome: 'Caixa', tipo: 'Ativo', subtipo: 'Circulante', natureza: 'D', liquido_anterior_centavos: 0, debitos_centavos: 100000, creditos_centavos: 0 },
      { id: 2, codigo: '4.0.1', nome: 'Capital Social', tipo: 'Patrimônio Líquido', subtipo: null, natureza: 'C', liquido_anterior_centavos: 0, debitos_centavos: 0, creditos_centavos: 50000 }
    ]
  });

  assert.equal(relatorio.equilibrado, false);
  assert.equal(relatorio.diferencas.movimento, 500);
  assert.ok(relatorio.alertas.some((alerta) => alerta.tipo === 'inconsistencia'));
});

// ------------------------------------------------------------------ diário

test('Diário agrupa partidas por lançamento e soma débitos e créditos', () => {
  const base = {
    id: 1,
    numero: 1,
    data: '2026-01-01',
    historico: 'Aporte de capital',
    tipo_origem: 'MANUAL',
    lancamento_origem_id: null
  };

  const rows = [
    { ...base, linha_id: 1, conta_id: 1, conta_codigo: '1.0.1', conta_nome: 'Caixa', conta_natureza: 'D', tipo: 'D', valor: '1000.00' },
    { ...base, linha_id: 2, conta_id: 2, conta_codigo: '4.0.1', conta_nome: 'Capital Social', conta_natureza: 'C', tipo: 'C', valor: '1000.00' },
    { ...base, id: 2, numero: 2, historico: 'Compra de material', linha_id: 3, conta_id: 3, conta_codigo: '5.1.5', conta_nome: 'Material de Escritório', conta_natureza: 'D', tipo: 'D', valor: '150.50' },
    { ...base, id: 2, numero: 2, historico: 'Compra de material', linha_id: 4, conta_id: 1, conta_codigo: '1.0.1', conta_nome: 'Caixa', conta_natureza: 'D', tipo: 'C', valor: '150.50' }
  ];

  const relatorio = montarDiario(rows, { empresaId: 1, filtros: {} });

  assert.equal(relatorio.total_lancamentos, 2);
  assert.equal(relatorio.lancamentos[0].numero, 1);
  assert.equal(relatorio.lancamentos[0].totais.debitos, 1000);
  assert.equal(relatorio.lancamentos[0].totais.creditos, 1000);
  assert.equal(relatorio.lancamentos[0].totais.equilibrado, true);
  assert.equal(relatorio.totais.debitos, 1150.5);
  assert.equal(relatorio.totais.creditos, 1150.5);
  assert.equal(relatorio.totais.equilibrado, true);
});
