// Validação monetária e das partidas dobradas.
// Os valores são convertidos para centavos inteiros antes de qualquer soma,
// evitando diferenças de arredondamento de ponto flutuante.

function valorParaCentavos(valor) {
  if (typeof valor === 'string') {
    const limpo = valor.trim().replace(',', '.');
    if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return null;

    const [inteiro, decimal = ''] = limpo.split('.');
    const centavos = Number(inteiro) * 100 + Number(decimal.padEnd(2, '0'));
    return Number.isSafeInteger(centavos) ? centavos : null;
  }

  if (typeof valor === 'number' && Number.isFinite(valor)) {
    const centavos = Math.round(valor * 100);
    if (!Number.isSafeInteger(centavos)) return null;

    // Recusa valor com mais de duas casas decimais, igual ao caminho de string.
    // Sem isso, 10.555 era aceito e gravado arredondado, sem o usuário saber.
    // A tolerância absorve o ruído do ponto flutuante: 19.99 * 100 não dá
    // exatamente 1999, e 0.1 + 0.2 não dá exatamente 0.3.
    if (Math.abs(valor * 100 - centavos) > 1e-6) return null;

    return centavos;
  }

  return null;
}

function centavosParaSql(centavos) {
  return (centavos / 100).toFixed(2);
}

function erroValidacao(message) {
  return { status: 400, message };
}

function normalizarLinhas(linhas) {
  if (!linhas || !Array.isArray(linhas) || linhas.length === 0) {
    throw erroValidacao('O lançamento deve conter pelo menos uma linha de débito e uma de crédito.');
  }

  let totalDebitosCentavos = 0;
  let totalCreditosCentavos = 0;
  let temDebito = false;
  let temCredito = false;

  const normalizadas = linhas.map((linha) => {
    const contaId = Number(linha && linha.conta_id);
    const tipo = String((linha && linha.tipo) || '').trim().toUpperCase();
    const valorCentavos = valorParaCentavos(linha && linha.valor);

    if (!Number.isInteger(contaId) || contaId <= 0) {
      throw erroValidacao('Todas as partidas devem possuir uma conta contábil válida.');
    }

    if (!['D', 'C'].includes(tipo)) {
      throw erroValidacao('O tipo da partida deve ser "D" (débito) ou "C" (crédito).');
    }

    if (valorCentavos === null || valorCentavos <= 0) {
      throw erroValidacao('Todas as partidas devem possuir valor maior que zero, com no máximo duas casas decimais.');
    }

    if (tipo === 'D') {
      totalDebitosCentavos += valorCentavos;
      temDebito = true;
    } else {
      totalCreditosCentavos += valorCentavos;
      temCredito = true;
    }

    return { conta_id: contaId, tipo, valor_centavos: valorCentavos };
  });

  if (!temDebito || !temCredito) {
    throw erroValidacao('O lançamento deve possuir pelo menos um débito e pelo menos um crédito.');
  }

  if (totalDebitosCentavos !== totalCreditosCentavos) {
    throw erroValidacao(
      `Partidas desequilibradas. O total de débitos (${centavosParaSql(totalDebitosCentavos)}) ` +
      `deve ser igual ao total de créditos (${centavosParaSql(totalCreditosCentavos)}).`
    );
  }

  return {
    linhas: normalizadas,
    total_debitos_centavos: totalDebitosCentavos,
    total_creditos_centavos: totalCreditosCentavos
  };
}

module.exports = {
  valorParaCentavos,
  centavosParaSql,
  normalizarLinhas
};
