// Helpers de data que trabalham apenas com datas civis (YYYY-MM-DD), sem fuso.
const doisDigitos = (valor) => String(valor).padStart(2, '0');

const dataHoje = () => {
  const agora = new Date();
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}`;
};

const primeiroDiaDoMesAtual = () => {
  const agora = new Date();
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-01`;
};

const dataValida = (valor) => {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const [ano, mes, dia] = valor.split('-').map(Number);
  const data = new Date(Date.UTC(ano, mes - 1, dia));
  return (
    data.getUTCFullYear() === ano &&
    data.getUTCMonth() === mes - 1 &&
    data.getUTCDate() === dia
  );
};

module.exports = {
  dataHoje,
  primeiroDiaDoMesAtual,
  dataValida
};
