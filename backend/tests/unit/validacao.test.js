const test = require('node:test');
const assert = require('node:assert/strict');

const { valorParaCentavos, normalizarLinhas } = require('../../src/services/lancamentos/validacao');

test('valor em texto aceita no máximo duas casas decimais', () => {
  assert.equal(valorParaCentavos('10,55'), 1055);
  assert.equal(valorParaCentavos('10.55'), 1055);
  assert.equal(valorParaCentavos('1234.56'), 123456);
  assert.equal(valorParaCentavos('2000'), 200000);
  assert.equal(valorParaCentavos('10,555'), null);
  assert.equal(valorParaCentavos('abc'), null);
});

test('valor numérico também recusa mais de duas casas decimais', () => {
  // Regressão: 10.555 era aceito e gravado como 10,56, sem aviso ao usuário,
  // enquanto o mesmo valor em texto já era recusado.
  assert.equal(valorParaCentavos(10.555), null);
  assert.equal(valorParaCentavos(1234.567), null);
  assert.equal(valorParaCentavos(0.005), null);
  assert.equal(valorParaCentavos(0.001), null);
});

test('valor numérico com até duas casas é aceito apesar do ponto flutuante', () => {
  assert.equal(valorParaCentavos(10.56), 1056);
  assert.equal(valorParaCentavos(19.99), 1999);
  assert.equal(valorParaCentavos(0.01), 1);
  assert.equal(valorParaCentavos(2000), 200000);
  // 19.99 * 100 e 0.1 + 0.2 não são exatos em binário: a tolerância cobre isso.
  assert.equal(valorParaCentavos(0.1 + 0.2), 30);
});

test('valor não numérico devolve null', () => {
  assert.equal(valorParaCentavos(null), null);
  assert.equal(valorParaCentavos(undefined), null);
  assert.equal(valorParaCentavos(NaN), null);
  assert.equal(valorParaCentavos(Infinity), null);
  assert.equal(valorParaCentavos({}), null);
});

// normalizarLinhas lança um objeto simples { status, message }, não um Error.
function erroDe(fn) {
  try { fn(); } catch (e) { return e; }
  return null;
}

test('partidas com três casas decimais são recusadas no lançamento', () => {
  const erro = erroDe(() => normalizarLinhas([
    { conta_id: 1, tipo: 'D', valor: 10.555 },
    { conta_id: 2, tipo: 'C', valor: 10.555 }
  ]));
  assert.ok(erro, 'deveria ter recusado');
  assert.equal(erro.status, 400);
  assert.match(erro.message, /duas casas decimais/);
});

test('partidas desequilibradas são recusadas', () => {
  const erro = erroDe(() => normalizarLinhas([
    { conta_id: 1, tipo: 'D', valor: 100 },
    { conta_id: 2, tipo: 'C', valor: 90 }
  ]));
  assert.ok(erro, 'deveria ter recusado');
  assert.equal(erro.status, 400);
  assert.match(erro.message, /desequilibradas/);
});

test('partidas equilibradas passam e somam em centavos', () => {
  const r = normalizarLinhas([
    { conta_id: 1, tipo: 'D', valor: 19.99 },
    { conta_id: 2, tipo: 'C', valor: 19.99 }
  ]);
  assert.equal(r.total_debitos_centavos, 1999);
  assert.equal(r.total_creditos_centavos, 1999);
  assert.deepEqual(r.linhas, [
    { conta_id: 1, tipo: 'D', valor_centavos: 1999 },
    { conta_id: 2, tipo: 'C', valor_centavos: 1999 }
  ]);
});
