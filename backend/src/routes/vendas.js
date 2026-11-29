const express = require('express');
const router = express.Router({ mergeParams: true });

const { pool } = require('../config/db');
const { processarLancamento } = require('../controllers/lancamentoController');

// ============================================================
// FUNÇÕES AUXILIARES
// ============================================================

function arredondar(valor) {
  return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
}

function validarId(valor) {
  return Number.isInteger(Number(valor)) && Number(valor) > 0;
}

function validarData(data) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(data || ''))) {
    return false;
  }

  const dataObj = new Date(`${data}T00:00:00Z`);

  return (
    !Number.isNaN(dataObj.getTime()) &&
    dataObj.toISOString().slice(0, 10) === data
  );
}

async function buscarConta(client, empresaId, codigo, descricao) {
  const result = await client.query(
    `SELECT id, codigo, nome FROM plano_contas WHERE empresa_id = $1
     AND codigo = $2 AND ativo IS TRUE AND deleted_at IS NULL`,
    [empresaId, codigo]
  );

  if (result.rows.length === 0) {
    throw new Error(
      `A conta ${descricao} (${codigo}) não foi encontrada ou está inativa.`
    );
  }

  return result.rows[0];
}

// ============================================================
// LISTAR VENDAS
// GET /empresas/:empresa_id/vendas
// ============================================================

router.get('/', async (req, res) => {
  const { empresa_id } = req.params;
  const {
    cliente,
    numero_nota_fiscal,
    data_inicio,
    data_fim
  } = req.query;

  try {
    let query = `
      SELECT v.id, v.cliente_id, c.nome AS cliente_nome, v.data_venda, 
             v.numero_nf AS numero_nota_fiscal, v.condicao_pagamento, 
             v.conta_financeira_id, pc.nome AS conta_financeira, 
             v.valor_total, v.valor_cmv, v.observacoes, 
             v.criado_at AS created_at, v.lancamento_id 
      FROM vendas v 
      JOIN clientes c ON c.id = v.cliente_id AND c.empresa_id = v.empresa_id 
      LEFT JOIN plano_contas pc ON pc.id = v.conta_financeira_id AND pc.empresa_id = v.empresa_id 
      WHERE v.empresa_id = $1
    `;

    const params = [empresa_id];
    let index = 2;

    if (cliente) {
      query += ` AND c.nome ILIKE $${index++}`;
      params.push(`%${cliente}%`);
    }

    if (numero_nota_fiscal) {
      query += ` AND v.numero_nf ILIKE $${index++}`;
      params.push(`%${numero_nota_fiscal}%`);
    }

    if (data_inicio) {
      query += ` AND v.data_venda >= $${index++}`;
      params.push(data_inicio);
    }

    if (data_fim) {
      query += ` AND v.data_venda <= $${index++}`;
      params.push(data_fim);
    }

    query += ' ORDER BY v.data_venda DESC, v.criado_at DESC';

    const result = await pool.query(query, params);

    return res.status(200).json({ vendas: result.rows });

  } catch (error) {
    console.error('Erro ao listar vendas:', error);

    return res.status(500).json({
      error: 'Erro interno ao listar vendas.'
    });
  }
});

// ============================================================
// LISTAR CLIENTES DA EMPRESA
// GET /empresas/:empresa_id/vendas/clientes
// ============================================================

router.get('/clientes', async (req, res) => {
  const { empresa_id } = req.params;

  try {
    const result = await pool.query(
      `SELECT id, nome, cpf_cnpj FROM clientes WHERE empresa_id = $1
       ORDER BY nome ASC`,
      [empresa_id]
    );

    return res.status(200).json({ clientes: result.rows });

  } catch (error) {
    console.error('Erro ao listar clientes:', error);

    return res.status(500).json({
      error: 'Erro interno ao listar clientes.'
    });
  }
});

// ============================================================
// DETALHAR VENDA
// GET /empresas/:empresa_id/vendas/:id
// ============================================================

router.get('/:id', async (req, res) => {
  const { empresa_id, id } = req.params;

  try {
    if (!validarId(id)) {
      return res.status(400).json({
        error: 'Identificador de venda inválido.'
      });
    }

    const vendaResult = await pool.query(
      `SELECT v.id, v.cliente_id, c.nome AS cliente_nome, c.cpf_cnpj AS cliente_cpf_cnpj, 
              v.data_venda, v.numero_nf AS numero_nota_fiscal, v.condicao_pagamento, 
              v.conta_financeira_id, pc.nome AS conta_financeira, v.valor_total, 
              v.valor_cmv, v.observacoes, v.criado_at AS created_at, v.lancamento_id 
       FROM vendas v 
       JOIN clientes c ON c.id = v.cliente_id AND c.empresa_id = v.empresa_id 
       LEFT JOIN plano_contas pc ON pc.id = v.conta_financeira_id AND pc.empresa_id = v.empresa_id 
       WHERE v.id = $1 AND v.empresa_id = $2`,
      [id, empresa_id]
    );

    if (vendaResult.rows.length === 0) {
      return res.status(404).json({
        error: 'Venda não encontrada.'
      });
    }

    const itensResult = await pool.query(
      `SELECT iv.id, iv.produto_id, p.codigo AS produto_codigo, p.nome AS produto_nome, 
              p.unidade AS produto_unidade, iv.quantidade, iv.preco_unitario, 
              iv.custo_unitario, iv.valor_total, iv.custo_total 
       FROM itens_venda iv 
       JOIN produtos p ON p.id = iv.produto_id AND p.empresa_id = $2
       WHERE iv.venda_id = $1 
       ORDER BY iv.id`,
      [id, empresa_id]
    );

    return res.status(200).json({
      venda: vendaResult.rows[0],
      itens: itensResult.rows
    });

  } catch (error) {
    console.error('Erro ao consultar venda:', error);

    return res.status(500).json({
      error: 'Erro interno ao consultar venda.'
    });
  }
});

// ============================================================
// REGISTRAR VENDA
// POST /empresas/:empresa_id/vendas
// ============================================================

router.post('/', async (req, res) => {
  const { empresa_id } = req.params;

  const {
    cliente_id,
    data_venda,
    numero_nota_fiscal,
    condicao_pagamento,
    conta_financeira_id,
    observacoes,
    itens
  } = req.body || {};

  // --------------------------------------------------------
  // 1. VALIDAÇÕES INICIAIS
  // --------------------------------------------------------

  if (!validarId(cliente_id)) {
    return res.status(400).json({
      error: 'Selecione um cliente válido.'
    });
  }

  if (!validarData(data_venda)) {
    return res.status(400).json({
      error: 'Data da venda inválida.'
    });
  }

  if (
    numero_nota_fiscal === undefined ||
    numero_nota_fiscal === null ||
    String(numero_nota_fiscal).trim() === ''
  ) {
    return res.status(400).json({
      error: 'Informe o número da nota fiscal.'
    });
  }

  if (!['AVISTA', 'APRAZO'].includes(condicao_pagamento)) {
    return res.status(400).json({
      error: 'Condição de pagamento inválida.'
    });
  }

  if (condicao_pagamento === 'AVISTA' && !validarId(conta_financeira_id)) {
    return res.status(400).json({
      error: 'Selecione Caixa ou Bancos para registrar a venda à vista.'
    });
  }

  if (!Array.isArray(itens) || itens.length === 0) {
    return res.status(400).json({
      error: 'A venda deve possuir pelo menos um item.'
    });
  }

  let client;

  try {
    client = await pool.connect();
    await client.query('BEGIN');

    // ----------------------------------------------------
    // 2. VALIDAR CLIENTE
    // ----------------------------------------------------

    const clienteResult = await client.query(
      `SELECT id, nome FROM clientes WHERE id = $1
       AND empresa_id = $2 FOR UPDATE`,
      [cliente_id, empresa_id]
    );

    if (clienteResult.rows.length === 0) {
      const error = new Error(
        'Cliente não encontrado ou não pertence a esta empresa.'
      );
      error.status = 404;
      throw error;
    }

    const cliente = clienteResult.rows[0];

    // ----------------------------------------------------
    // 3. VALIDAR ITENS E PREÇOS DE VENDA
    // ----------------------------------------------------

    const itensValidados = [];
    let valorTotalVenda = 0;

    for (const item of itens) {
      const produtoId = Number(item.produto_id);
      const quantidade = Number(item.quantidade);
      const precoUnitario = Number(item.preco_unitario);

      if (
        !validarId(produtoId) ||
        !Number.isFinite(quantidade) ||
        quantidade <= 0 ||
        !Number.isFinite(precoUnitario) ||
        precoUnitario < 0
      ) {
        throw new Error(
          'Um dos itens possui produto, quantidade ou preço de venda inválido.'
        );
      }

      const valorTotalItem = arredondar(
        quantidade * precoUnitario
      );

      valorTotalVenda = arredondar(
        valorTotalVenda + valorTotalItem
      );

      itensValidados.push({
        produto_id: produtoId,
        quantidade,
        preco_unitario: precoUnitario,
        valor_total: valorTotalItem
      });
    }

    if (valorTotalVenda <= 0) {
      throw new Error(
        'O valor total da venda deve ser maior que zero.'
      );
    }

    // ----------------------------------------------------
    // 4. VALIDAR CONTAS CONTÁBEIS
    // ----------------------------------------------------

    const contaReceita = await buscarConta(
      client, empresa_id, '6.0.1', 'Receita de Vendas'
    );

    const contaCMV = await buscarConta(
      client, empresa_id, '5.0.1', 'CMV'
    );

    const contaEstoque = await buscarConta(
      client, empresa_id, '1.0.4', 'Estoques'
    );

    let contaContrapartida;
    let contaFinanceiraVenda = null;

    if (condicao_pagamento === 'AVISTA') {
      const contaResult = await client.query(
        `SELECT id, codigo, nome FROM plano_contas WHERE id = $1
         AND empresa_id = $2 AND codigo IN ('1.0.1', '1.0.2') AND ativo IS TRUE AND deleted_at IS NULL`,
        [conta_financeira_id, empresa_id]
      );

      if (contaResult.rows.length === 0) {
        throw new Error(
          'Para uma venda à vista, selecione uma conta ativa de Caixa (1.0.1) ou Bancos (1.0.2).'
        );
      }

      contaContrapartida = contaResult.rows[0];
      contaFinanceiraVenda = contaContrapartida.id;

    } else {
      contaContrapartida = await buscarConta(
        client, empresa_id, '1.0.3', 'Clientes'
      );
    }

    // ----------------------------------------------------
    // 5. INSERIR CABEÇALHO DA VENDA
    // ----------------------------------------------------

    const vendaResult = await client.query(
      `INSERT INTO vendas (
         empresa_id, cliente_id, data_venda, numero_nf, 
         condicao_pagamento, conta_financeira_id, valor_total, valor_cmv, observacoes
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8) RETURNING id`,
      [
        empresa_id,
        cliente_id,
        data_venda,
        String(numero_nota_fiscal).trim(),
        condicao_pagamento,
        contaFinanceiraVenda,
        valorTotalVenda,
        observacoes || null
      ]
    );

    const vendaId = vendaResult.rows[0].id;

    // ----------------------------------------------------
    // 6. BAIXAR ESTOQUE E REGISTRAR ITENS
    // ----------------------------------------------------

    let valorCMV = 0;

    for (const item of itensValidados) {
      const produtoResult = await client.query(
        `SELECT id, codigo, nome, quantidade_disponivel, custo_unitario, ativo 
         FROM produtos WHERE id = $1 AND empresa_id = $2 FOR UPDATE`,
        [item.produto_id, empresa_id]
      );

      if (produtoResult.rows.length === 0) {
        throw new Error(`Produto ${item.produto_id} não encontrado nesta empresa.`);
      }

      const produto = produtoResult.rows[0];

      if (!produto.ativo) {
        throw new Error(`O produto ${produto.nome} está inativo.`);
      }

      const quantidadeAtual = Number(
        produto.quantidade_disponivel || 0
      );

      const custoMedioAtual = Number(
        produto.custo_unitario || 0
      );

      if (quantidadeAtual < item.quantidade) {
        throw new Error(
          `Estoque insuficiente para o produto ${produto.nome}. Disponível: ${quantidadeAtual}; solicitado: ${item.quantidade}.`
        );
      }

      const custoTotalItem = arredondar(
        item.quantidade * custoMedioAtual
      );

      const novaQuantidade = Number(
        (quantidadeAtual - item.quantidade).toFixed(4)
      );

      valorCMV = arredondar(valorCMV + custoTotalItem);

      await client.query(
        `INSERT INTO itens_venda (
           venda_id, produto_id, quantidade, preco_unitario, 
           custo_unitario, valor_total, custo_total
         ) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          vendaId,
          item.produto_id,
          item.quantidade,
          item.preco_unitario,
          custoMedioAtual,
          item.valor_total,
          custoTotalItem
        ]
      );

      await client.query(
        `UPDATE produtos SET quantidade_disponivel = $1
         WHERE id = $2 AND empresa_id = $3`,
        [novaQuantidade, item.produto_id, empresa_id]
      );

      await client.query(
        `INSERT INTO movimentacoes_estoque (
           empresa_id, produto_id, tipo, quantidade, custo_unitario, 
           custo_medio_momento, valor_total, origem, referencia_origem_id, justificativa
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          empresa_id,
          item.produto_id,
          'SAIDA',
          item.quantidade,
          custoMedioAtual,
          custoMedioAtual,
          custoTotalItem,
          'VENDA',
          vendaId,
          `Venda - NF ${numero_nota_fiscal}`
        ]
      );
    }

    // ----------------------------------------------------
    // 7. ATUALIZAR CMV TOTAL DA VENDA
    // ----------------------------------------------------

    await client.query(
      `UPDATE vendas SET valor_cmv = $1 WHERE id = $2 AND empresa_id = $3`,
      [valorCMV, vendaId, empresa_id]
    );

    // ----------------------------------------------------
    // 8. GERAR LANÇAMENTO CONTÁBIL
    // ----------------------------------------------------

    // A receita e o custo da mercadoria vendida são dois fatos contábeis
    // distintos e vão em lançamentos separados. Juntá-los num único lançamento
    // composto deixava a DFC sem como saber quais partidas fazem par com o
    // caixa, e o CMV aparecia como se fosse saída de caixa no método direto.
    const identificacao = `NF ${numero_nota_fiscal} - Cliente: ${cliente.nome}`;

    const lancamento = await processarLancamento({
      empresaId: empresa_id,
      data: data_venda,
      historico: `Venda - ${identificacao}`,
      tipoOrigem: 'VENDA',
      linhas: [
        {
          conta_id: contaContrapartida.id,
          tipo: 'D',
          valor: valorTotalVenda
        },
        {
          conta_id: contaReceita.id,
          tipo: 'C',
          valor: valorTotalVenda
        }
      ],
      clientExterno: client
    });

    if (!lancamento) {
      throw new Error(
        'Não foi possível recuperar o lançamento contábil gerado.'
      );
    }

    if (valorCMV > 0) {
      const lancamentoCmv = await processarLancamento({
        empresaId: empresa_id,
        data: data_venda,
        historico: `CMV da venda - ${identificacao}`,
        tipoOrigem: 'VENDA',
        linhas: [
          {
            conta_id: contaCMV.id,
            tipo: 'D',
            valor: valorCMV
          },
          {
            conta_id: contaEstoque.id,
            tipo: 'C',
            valor: valorCMV
          }
        ],
        clientExterno: client
      });

      if (!lancamentoCmv) {
        throw new Error(
          'Não foi possível recuperar o lançamento contábil do CMV.'
        );
      }
    }

    // ----------------------------------------------------
    // 9. VINCULAR LANÇAMENTO À VENDA
    // ----------------------------------------------------

    await client.query(
      `UPDATE vendas SET lancamento_id = $1 WHERE id = $2 AND empresa_id = $3`,
      [lancamento.id, vendaId, empresa_id]
    );

    // ----------------------------------------------------
    // 10. CONFIRMAR TRANSAÇÃO
    // ----------------------------------------------------

    await client.query('COMMIT');

    return res.status(201).json({
      message: 'Venda registrada, estoque atualizado e lançamento contábil gerado com sucesso.',
      venda_id: vendaId,
      lancamento_id: lancamento.id,
      numero_lancamento: lancamento.numero,
      valor_total: valorTotalVenda,
      valor_cmv: valorCMV
    });

  } catch (error) {
    if (client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error(
          'Erro ao executar rollback da venda:',
          rollbackError
        );
      }
    }

    console.error('Erro ao registrar venda:', error);

    const status = error.status || (error.code ? 500 : 400);

    return res.status(status).json({
      error: error.message || 'Erro ao processar a venda.'
    });

  } finally {
    if (client) {
      client.release();
    }
  }
});

module.exports = router;