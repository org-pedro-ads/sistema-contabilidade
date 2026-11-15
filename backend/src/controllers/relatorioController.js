const db = require('../config/db');
const balancoService = require('../services/relatorios/balanco');
const dreService = require('../services/relatorios/dre');
const dfcService = require('../services/relatorios/dfc');

// Helper para verificar existência da empresa
const verificarEmpresa = async (clientOrDb, empresaId) => {
  const result = await clientOrDb.query('SELECT id FROM empresas WHERE id = $1 AND deleted_at IS NULL', [empresaId]);
  return result.rows.length > 0;
};

// Consultar Livro Diário
const obterLivroDiario = async (req, res) => {
  const { id: empresaId } = req.params;
  const { data_inicial, data_final } = req.query;

  try {
    if (!await verificarEmpresa(db, empresaId)) {
      return res.status(404).json({ error: 'Empresa não encontrada.' });
    }

    // Query otimizada no PostgreSQL agrupando as linhas do lançamento
    let query = `
      SELECT l.id AS lancamento_id, 
             l.data, 
             l.historico, 
             l.tipo_origem,
             json_agg(
               json_build_object(
                 'conta_codigo', pc.codigo,
                 'conta_nome', pc.nome,
                 'tipo', ll.tipo,
                 'valor', ll.valor
               ) ORDER BY ll.tipo DESC, pc.codigo ASC
             ) AS linhas
      FROM lancamentos l
      JOIN lancamento_linhas ll ON l.id = ll.lancamento_id
      JOIN plano_contas pc ON ll.conta_id = pc.id
      WHERE l.empresa_id = $1 AND l.deleted_at IS NULL
    `;

    const params = [empresaId];
    let paramIndex = 2;

    if (data_inicial) {
      query += ` AND l.data >= $${paramIndex}::date`;
      params.push(data_inicial);
      paramIndex++;
    }

    if (data_final) {
      query += ` AND l.data <= $${paramIndex}::date`;
      params.push(data_final);
      paramIndex++;
    }

    query += `
      GROUP BY l.id, l.data, l.historico, l.tipo_origem
      ORDER BY l.data ASC, l.id ASC;
    `;

    const result = await db.query(query, params);

    res.status(200).json({
      empresa_id: Number(empresaId),
      data_inicial: data_inicial || null,
      data_final: data_final || null,
      total_registros: result.rows.length,
      lancamentos: result.rows
    });
  } catch (error) {
    console.error('Erro ao gerar Livro Diário:', error);
    res.status(500).json({ error: 'Erro interno ao gerar Livro Diário.' });
  }
};

// Helpers de data: trabalham apenas com datas civis (YYYY-MM-DD), sem fuso.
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

const normalizarMetodo = (metodo) => String(metodo).trim().toLowerCase();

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
  const dataInicial = req.query.data_inicial || primeiroDiaDoMesAtual();
  const dataFinal = req.query.data_final || dataHoje();

  try {
    if (!dataValida(dataInicial) || !dataValida(dataFinal)) {
      return res.status(400).json({ error: 'Período inválido. Use datas no formato YYYY-MM-DD.' });
    }

    if (dataInicial > dataFinal) {
      return res.status(400).json({ error: 'A data inicial não pode ser posterior à data final.' });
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
  const dataInicial = req.query.data_inicial || primeiroDiaDoMesAtual();
  const dataFinal = req.query.data_final || dataHoje();
  const metodo = req.query.metodo || 'direto';

  try {
    if (normalizarMetodo(metodo) !== 'direto') {
      return res.status(400).json({ error: 'Método inválido. A v1 suporta apenas o método "direto".' });
    }

    if (!dataValida(dataInicial) || !dataValida(dataFinal)) {
      return res.status(400).json({ error: 'Período inválido. Use datas no formato YYYY-MM-DD.' });
    }

    if (dataInicial > dataFinal) {
      return res.status(400).json({ error: 'A data inicial não pode ser posterior à data final.' });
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
  obterBalancoPatrimonial,
  obterDre,
  obterDfc
};