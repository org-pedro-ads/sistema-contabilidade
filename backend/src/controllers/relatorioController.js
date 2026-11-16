const db = require('../config/db');
const balancoService = require('../services/relatorios/balanco');
const dreService = require('../services/relatorios/dre');
const dfcService = require('../services/relatorios/dfc');
const diarioService = require('../services/relatorios/diario');
const razaoService = require('../services/relatorios/razao');
const balanceteService = require('../services/relatorios/balancete');
const { dataHoje, primeiroDiaDoMesAtual, dataValida } = require('../utils/datas');

// Helper para verificar existência da empresa
const verificarEmpresa = async (clientOrDb, empresaId) => {
  const result = await clientOrDb.query('SELECT id FROM empresas WHERE id = $1 AND deleted_at IS NULL', [empresaId]);
  return result.rows.length > 0;
};

const normalizarMetodo = (metodo) => String(metodo).trim().toLowerCase();

const periodoPadrao = (dataInicial, dataFinal) => ({
  dataInicial: dataInicial || primeiroDiaDoMesAtual(),
  dataFinal: dataFinal || dataHoje()
});

const periodoValido = (dataInicial, dataFinal) => {
  if (!dataValida(dataInicial) || !dataValida(dataFinal)) {
    return { ok: false, mensagem: 'Período inválido. Use datas no formato YYYY-MM-DD.' };
  }

  if (dataInicial > dataFinal) {
    return { ok: false, mensagem: 'A data inicial não pode ser posterior à data final.' };
  }

  return { ok: true };
};

// Consultar Livro Diário
const obterLivroDiario = async (req, res) => {
  const { id: empresaId } = req.params;
  const { data, data_inicial, data_final, historico, numero } = req.query;

  try {
    if (data && !dataValida(data)) {
      return res.status(400).json({ error: 'Parâmetro "data" inválido. Use o formato YYYY-MM-DD.' });
    }

    if (data_inicial && !dataValida(data_inicial)) {
      return res.status(400).json({ error: 'Parâmetro "data_inicial" inválido. Use o formato YYYY-MM-DD.' });
    }

    if (data_final && !dataValida(data_final)) {
      return res.status(400).json({ error: 'Parâmetro "data_final" inválido. Use o formato YYYY-MM-DD.' });
    }

    if (data_inicial && data_final && data_inicial > data_final) {
      return res.status(400).json({ error: 'A data inicial não pode ser posterior à data final.' });
    }

    let numeroFiltro = null;

    if (numero !== undefined && numero !== '') {
      numeroFiltro = Number(numero);

      if (!Number.isInteger(numeroFiltro) || numeroFiltro <= 0) {
        return res.status(400).json({ error: 'O número do lançamento deve ser um inteiro positivo.' });
      }
    }

    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({ error: 'Empresa não encontrada.' });
    }

    const relatorio = await diarioService.gerarDiario(empresaId, {
      data,
      dataInicial: data_inicial,
      dataFinal: data_final,
      historico,
      numero: numeroFiltro
    });

    res.status(200).json(relatorio);
  } catch (error) {
    console.error('Erro ao gerar Livro Diário:', error);
    res.status(500).json({ error: 'Erro interno ao gerar Livro Diário.' });
  }
};

// Consultar Livro Razão de uma conta
const obterLivroRazao = async (req, res) => {
  const { id: empresaId } = req.params;
  const { conta_id } = req.query;
  const { dataInicial, dataFinal } = periodoPadrao(req.query.data_inicial, req.query.data_final);

  try {
    const contaId = Number(conta_id);

    if (!Number.isInteger(contaId) || contaId <= 0) {
      return res.status(400).json({ error: 'Parâmetro "conta_id" é obrigatório e deve ser um inteiro positivo.' });
    }

    const periodo = periodoValido(dataInicial, dataFinal);
    if (!periodo.ok) {
      return res.status(400).json({ error: periodo.mensagem });
    }

    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({ error: 'Empresa não encontrada.' });
    }

    const relatorio = await razaoService.gerarRazao(empresaId, contaId, dataInicial, dataFinal);

    if (!relatorio) {
      return res.status(404).json({ error: 'Conta não encontrada para esta empresa.' });
    }

    res.status(200).json(relatorio);
  } catch (error) {
    console.error('Erro ao gerar Livro Razão:', error);
    res.status(500).json({ error: 'Erro interno ao gerar Livro Razão.' });
  }
};

// Consultar Balancete de Verificação
const obterBalancete = async (req, res) => {
  const { id: empresaId } = req.params;
  const { dataInicial, dataFinal } = periodoPadrao(req.query.data_inicial, req.query.data_final);

  try {
    const periodo = periodoValido(dataInicial, dataFinal);
    if (!periodo.ok) {
      return res.status(400).json({ error: periodo.mensagem });
    }

    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({ error: 'Empresa não encontrada.' });
    }

    const relatorio = await balanceteService.gerarBalancete(empresaId, dataInicial, dataFinal);

    res.status(200).json(relatorio);
  } catch (error) {
    console.error('Erro ao gerar Balancete:', error);
    res.status(500).json({ error: 'Erro interno ao gerar Balancete.' });
  }
};

// Consultar Balanço Patrimonial em uma data de referência.
const obterBalancoPatrimonial = async (req, res) => {
  const { id: empresaId } = req.params;
  const dataReferencia = req.query.data || dataHoje();

  try {
    if (!dataValida(dataReferencia)) {
      return res.status(400).json({ error: 'Parâmetro "data" inválido. Use o formato YYYY-MM-DD.' });
    }

    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({ error: 'Empresa não encontrada.' });
    }

    const relatorio = await balancoService.gerarBalanco(empresaId, dataReferencia);
    res.status(200).json(relatorio);
  } catch (error) {
    console.error('Erro ao gerar Balanço Patrimonial:', error);
    res.status(500).json({ error: 'Erro interno ao gerar Balanço Patrimonial.' });
  }
};

// Consultar DRE de um período.
const obterDre = async (req, res) => {
  const { id: empresaId } = req.params;
  const { dataInicial, dataFinal } = periodoPadrao(req.query.data_inicial, req.query.data_final);

  try {
    const periodo = periodoValido(dataInicial, dataFinal);
    if (!periodo.ok) {
      return res.status(400).json({ error: periodo.mensagem });
    }

    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({ error: 'Empresa não encontrada.' });
    }

    const relatorio = await dreService.gerarDre(empresaId, dataInicial, dataFinal);
    res.status(200).json(relatorio);
  } catch (error) {
    console.error('Erro ao gerar DRE:', error);
    res.status(500).json({ error: 'Erro interno ao gerar DRE.' });
  }
};

// Consultar DFC (método direto) de um período.
const obterDfc = async (req, res) => {
  const { id: empresaId } = req.params;
  const { dataInicial, dataFinal } = periodoPadrao(req.query.data_inicial, req.query.data_final);
  const metodo = req.query.metodo || 'direto';

  try {
    if (normalizarMetodo(metodo) !== 'direto') {
      return res.status(400).json({ error: 'Método inválido. A v1 suporta apenas o método "direto".' });
    }

    const periodo = periodoValido(dataInicial, dataFinal);
    if (!periodo.ok) {
      return res.status(400).json({ error: periodo.mensagem });
    }

    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({ error: 'Empresa não encontrada.' });
    }

    const relatorio = await dfcService.gerarDfc(empresaId, dataInicial, dataFinal);
    res.status(200).json(relatorio);
  } catch (error) {
    console.error('Erro ao gerar DFC:', error);
    res.status(500).json({ error: 'Erro interno ao gerar DFC.' });
  }
};

module.exports = {
  obterLivroDiario,
  obterLivroRazao,
  obterBalancete,
  obterBalancoPatrimonial,
  obterDre,
  obterDfc
};
