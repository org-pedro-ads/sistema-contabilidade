const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const SEGREDO_FALLBACK = 'jl-finance-dev-secret-nao-use-em-producao';

function segredo() {
  if (!process.env.JWT_SECRET && process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET não definida. Configure a variável de ambiente antes de iniciar em produção.');
  }
  return process.env.JWT_SECRET || SEGREDO_FALLBACK;
}

function expiracao() {
  return process.env.JWT_EXPIRA || '8h';
}

async function hashSenha(senha) {
  return bcrypt.hash(senha, 10);
}

async function verificarSenha(senha, senhaHash) {
  if (!senhaHash) return false;
  return bcrypt.compare(senha, senhaHash);
}

function gerarToken(usuarioId) {
  return jwt.sign({ sub: String(usuarioId) }, segredo(), { expiresIn: expiracao() });
}

function verificarToken(token) {
  try {
    const payload = jwt.verify(token, segredo());
    const id = Number(payload.sub);
    return Number.isInteger(id) && id > 0 ? { id } : null;
  } catch (erro) {
    return null;
  }
}

module.exports = {
  hashSenha,
  verificarSenha,
  gerarToken,
  verificarToken
};
