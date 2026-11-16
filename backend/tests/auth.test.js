const test = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'segredo-de-teste';
process.env.JWT_EXPIRA = '1h';

const {
  normalizarEmail,
  emailValido,
  senhaValida,
  normalizarCnpj,
  formatarCnpj,
  cnpjValido
} = require('../src/utils/validacao');
const { hashSenha, verificarSenha, gerarToken, verificarToken } = require('../src/services/auth');

test('normaliza e valida e-mails', () => {
  assert.equal(normalizarEmail('  Ana.Souza@Empresa.COM '), 'ana.souza@empresa.com');
  assert.equal(emailValido('ana@empresa.com.br'), true);
  assert.equal(emailValido('ana@empresa'), false);
  assert.equal(emailValido('sem-arroba.com'), false);
  assert.equal(emailValido(''), false);
});

test('senha exige pelo menos 8 caracteres', () => {
  assert.equal(senhaValida('12345678'), true);
  assert.equal(senhaValida('1234567'), false);
  assert.equal(senhaValida(null), false);
});

test('normaliza e formata CNPJ', () => {
  assert.equal(normalizarCnpj('11.222.333/0001-81'), '11222333000181');
  assert.equal(normalizarCnpj(''), null);
  assert.equal(formatarCnpj('11222333000181'), '11.222.333/0001-81');
});

test('CNPJ é aceito apenas pelo tamanho (14 dígitos)', () => {
  assert.equal(cnpjValido('11.222.333/0001-81'), true);
  assert.equal(cnpjValido('11.222.333/0001-82'), true);
  assert.equal(cnpjValido('11.111.111/1111-11'), true);
  assert.equal(cnpjValido('1122233300018'), false);
  assert.equal(cnpjValido('112223330001811'), false);
  assert.equal(cnpjValido(null), false);
});

test('gera hash de senha e confere a senha original', async () => {
  const hash = await hashSenha('senha-segura');
  assert.notEqual(hash, 'senha-segura');
  assert.equal(await verificarSenha('senha-segura', hash), true);
  assert.equal(await verificarSenha('senha-errada', hash), false);
  assert.equal(await verificarSenha('senha-segura', null), false);
});

test('gera e valida tokens de sessão', () => {
  const token = gerarToken(42);
  assert.deepEqual(verificarToken(token), { id: 42 });
  assert.equal(verificarToken(`${token}quebrado`), null);
  assert.equal(verificarToken('token-invalido'), null);
});
