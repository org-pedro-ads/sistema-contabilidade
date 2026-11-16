const TAMANHO_MINIMO_SENHA = 8;

const normalizarEmail = (email) =>
  typeof email === 'string' ? email.trim().toLowerCase() : '';

const emailValido = (email) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizarEmail(email));

const senhaValida = (senha) =>
  typeof senha === 'string' && senha.length >= TAMANHO_MINIMO_SENHA;

// Remove tudo que não for dígito. Retorna null para valores vazios.
const normalizarCnpj = (cnpj) => {
  if (!cnpj || typeof cnpj !== 'string') return null;
  const digitos = cnpj.replace(/[^0-9]/g, '');
  return digitos.length === 0 ? null : digitos;
};

// Sistema de demonstração: aceita qualquer CNPJ com 14 dígitos, sem validar
// os dígitos verificadores.
const cnpjValido = (cnpj) => {
  const digitos = normalizarCnpj(cnpj);
  return Boolean(digitos && digitos.length === 14);
};

// Formata 12345678000199 em 12.345.678/0001-99.
const formatarCnpj = (cnpj) => {
  const digitos = normalizarCnpj(cnpj);
  if (!digitos || digitos.length !== 14) return cnpj || '';
  return digitos.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
};

module.exports = {
  TAMANHO_MINIMO_SENHA,
  normalizarEmail,
  emailValido,
  senhaValida,
  normalizarCnpj,
  formatarCnpj,
  cnpjValido
};
