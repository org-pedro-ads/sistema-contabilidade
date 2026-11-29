// Conversão e sinalização monetária dos relatórios.
// Valores são calculados em centavos inteiros para evitar erros de ponto
// flutuante ao somar muitos lançamentos.

function paraCentavos(valor) {
  return Math.round(Number(valor) * 100);
}

function paraReais(centavos) {
  const reais = centavos / 100;
  // Evita "-0" na saída JSON.
  return Number((Math.abs(reais) < 0.005 ? 0 : reais).toFixed(2));
}

// Convenção de apresentação do Balanço/DRE:
// - contas de Ativo e Despesa: devedoras, saldo = débitos − créditos;
// - contas de Passivo, PL e Receita: credoras, saldo = créditos − débitos.
// A convenção é definida pelo TIPO da conta, não pela natureza cadastrada.
// Isso faz uma redutora do Ativo (ex.: Depreciação Acumulada, natureza C)
// aparecer negativa e reduzir o grupo, como manda a apresentação contábil.
function saldoNaturalCentavos(conta, liquidoCentavos) {
  const convencaoDevedora = conta.tipo
    ? conta.tipo === 'Ativo' || conta.tipo === 'Despesa'
    : conta.natureza === 'D';

  return convencaoDevedora ? liquidoCentavos : -liquidoCentavos;
}

// Contas de Apuração do Resultado são sempre apresentadas como
// "crédito positivo" (lucro positivo), independentemente da natureza cadastrada.
function saldoResultadoCentavos(liquidoCentavos) {
  return -liquidoCentavos;
}

module.exports = {
  paraCentavos,
  paraReais,
  saldoNaturalCentavos,
  saldoResultadoCentavos
};
