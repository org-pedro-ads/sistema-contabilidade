const test = require('node:test');
const assert = require('node:assert/strict');

const {
  paraCentavos,
  paraReais,
  saldoNaturalCentavos,
  saldoResultadoCentavos
} = require('../../src/services/relatorios/dinheiro');

test('paraCentavos converte reais em centavos sem erro de ponto flutuante', () => {
  assert.equal(paraCentavos(19.99), 1999);
  assert.equal(paraCentavos(0.1), 10);
  assert.equal(paraCentavos(0.1 + 0.2), 30);
  assert.equal(paraCentavos('1234.56'), 123456);
  assert.equal(paraCentavos(-5.55), -555);
  assert.equal(paraCentavos(0), 0);
});

test('paraReais devolve número com duas casas e nunca "-0"', () => {
  assert.equal(paraReais(1999), 19.99);
  assert.equal(paraReais(1), 0.01);
  assert.equal(paraReais(-1), -0.01);
  assert.equal(paraReais(123456), 1234.56);
  assert.equal(paraReais(0), 0);
  assert.ok(!Object.is(paraReais(-0), -0));
});

test('saldoNatural usa convenção devedora para Ativo e Despesa', () => {
  assert.equal(saldoNaturalCentavos({ tipo: 'Ativo', natureza: 'D' }, 1000), 1000);
  assert.equal(saldoNaturalCentavos({ tipo: 'Despesa', natureza: 'D' }, 1000), 1000);

  // Redutora do Ativo: crédito de 2.000 vira saldo -2.000 e reduz o grupo.
  assert.equal(saldoNaturalCentavos({ tipo: 'Ativo', natureza: 'C' }, -2000), -2000);
});

test('saldoNatural usa convenção credora para Passivo, PL e Receita', () => {
  assert.equal(saldoNaturalCentavos({ tipo: 'Passivo', natureza: 'C' }, -3000), 3000);
  assert.equal(saldoNaturalCentavos({ tipo: 'Patrimônio Líquido', natureza: 'C' }, -10000), 10000);
  assert.equal(saldoNaturalCentavos({ tipo: 'Receita', natureza: 'C' }, -5000), 5000);

  // Saldo devedor em conta credora aparece negativo.
  assert.equal(saldoNaturalCentavos({ tipo: 'Passivo', natureza: 'C' }, 800), -800);
});

test('saldoNatural cai para a natureza quando o tipo não é informado', () => {
  assert.equal(saldoNaturalCentavos({ natureza: 'D' }, 500), 500);
  assert.equal(saldoNaturalCentavos({ natureza: 'C' }, -500), 500);
});

test('saldoResultado trata Apuração do Resultado como crédito positivo', () => {
  assert.equal(saldoResultadoCentavos(-400000), 400000); // lucro
  assert.equal(saldoResultadoCentavos(150000), -150000); // prejuízo
});
