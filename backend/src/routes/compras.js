
const express = require('express');
const router = express.Router({ mergeParams: true });

const { pool } = require('../config/db');
const {
    processarLancamento
} = require('../controllers/lancamentoController');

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

// ============================================================
// LISTAR COMPRAS
// GET /empresas/:empresa_id/compras
// ============================================================

router.get('/', async (req, res) => {
    const { empresa_id } = req.params;

    const {
        fornecedor,
        numero_nota_fiscal,
        data_inicio,
        data_fim
    } = req.query;

    try {
        let query = `
            SELECT
                c.id,
                c.fornecedor_id,
                f.nome AS fornecedor_nome,
                c.data_compra,
                c.numero_nf AS numero_nota_fiscal,
                c.condicao_pagamento,
                c.conta_financeira_id,
                pc.nome AS conta_financeira,
                c.valor_total,
                c.observacoes,
                c.criado_at AS created_at,
                c.lancamento_id
            FROM compras c
            JOIN fornecedores f
                ON f.id = c.fornecedor_id
               AND f.empresa_id = c.empresa_id
            LEFT JOIN plano_contas pc
                ON pc.id = c.conta_financeira_id
               AND pc.empresa_id = c.empresa_id
            WHERE c.empresa_id = $1
        `;

        const params = [empresa_id];
        let index = 2;

        if (fornecedor) {
            query += ` AND f.nome ILIKE $${index++}`;
            params.push(`%${fornecedor}%`);
        }

        if (numero_nota_fiscal) {
            query += ` AND c.numero_nf ILIKE $${index++}`;
            params.push(`%${numero_nota_fiscal}%`);
        }

        if (data_inicio) {
            query += ` AND c.data_compra >= $${index++}`;
            params.push(data_inicio);
        }

        if (data_fim) {
            query += ` AND c.data_compra <= $${index++}`;
            params.push(data_fim);
        }

        query += `
            ORDER BY c.data_compra DESC, c.criado_at DESC
        `;

        const result = await pool.query(query, params);

        return res.status(200).json({
            compras: result.rows
        });

    } catch (error) {
        console.error('Erro ao listar compras:', error);

        return res.status(500).json({
            error: 'Erro interno ao listar compras.'
        });
    }
});

// ============================================================
// LISTAR FORNECEDORES DA EMPRESA
// GET /empresas/:empresa_id/compras/fornecedores
// ============================================================

router.get('/fornecedores', async (req, res) => {
    const { empresa_id } = req.params;

    try {
        const result = await pool.query(
            `
                SELECT
                    id,
                    nome,
                    cpf_cnpj
                FROM fornecedores
                WHERE empresa_id = $1
                ORDER BY nome ASC
            `,
            [empresa_id]
        );

        return res.status(200).json({
            fornecedores: result.rows
        });

    } catch (error) {
        console.error('Erro ao listar fornecedores:', error);

        return res.status(500).json({
            error: 'Erro interno ao listar fornecedores.'
        });
    }
});

// ============================================================
// DETALHAR COMPRA
// GET /empresas/:empresa_id/compras/:id
// ============================================================

router.get('/:id', async (req, res) => {
    const { empresa_id, id } = req.params;

    try {
        if (!validarId(id)) {
            return res.status(400).json({
                error: 'Identificador de compra inválido.'
            });
        }

        const compraQuery = `
            SELECT
                c.id,
                c.fornecedor_id,
                f.nome AS fornecedor_nome,
                c.data_compra,
                c.numero_nf AS numero_nota_fiscal,
                c.condicao_pagamento,
                c.conta_financeira_id,
                pc.nome AS conta_financeira,
                c.valor_total,
                c.observacoes,
                c.criado_at AS created_at,
                c.lancamento_id
            FROM compras c
            JOIN fornecedores f
                ON f.id = c.fornecedor_id
               AND f.empresa_id = c.empresa_id
            LEFT JOIN plano_contas pc
                ON pc.id = c.conta_financeira_id
               AND pc.empresa_id = c.empresa_id
            WHERE c.id = $1
              AND c.empresa_id = $2
        `;

        const compraResult = await pool.query(
            compraQuery,
            [id, empresa_id]
        );

        if (compraResult.rows.length === 0) {
            return res.status(404).json({
                error: 'Compra não encontrada.'
            });
        }

        const itensQuery = `
            SELECT
                ic.id,
                ic.produto_id,
                p.codigo AS produto_codigo,
                p.nome AS produto_nome,
                ic.quantidade,
                ic.custo_unitario,
                ic.valor_total
            FROM itens_compra ic
            JOIN produtos p
                ON p.id = ic.produto_id
               AND p.empresa_id = $2
            WHERE ic.compra_id = $1
            ORDER BY ic.id
        `;

        const itensResult = await pool.query(
            itensQuery,
            [id, empresa_id]
        );

        return res.status(200).json({
            compra: compraResult.rows[0],
            itens: itensResult.rows
        });

    } catch (error) {
        console.error('Erro ao consultar compra:', error);

        return res.status(500).json({
            error: 'Erro interno ao consultar compra.'
        });
    }
});

// ============================================================
// REGISTRAR COMPRA
// POST /empresas/:empresa_id/compras
// ============================================================

router.post('/', async (req, res) => {
    const { empresa_id } = req.params;

    const {
        fornecedor_id,
        data_compra,
        numero_nota_fiscal,
        condicao_pagamento,
        conta_financeira_id,
        observacoes,
        itens
    } = req.body || {};

    // --------------------------------------------------------
    // 1. VALIDAÇÕES INICIAIS
    // --------------------------------------------------------

    if (!validarId(fornecedor_id)) {
        return res.status(400).json({
            error: 'Selecione um fornecedor válido.'
        });
    }

    if (!validarData(data_compra)) {
        return res.status(400).json({
            error: 'Data da compra inválida.'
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

    if (!validarId(conta_financeira_id)) {
        return res.status(400).json({
            error: 'Selecione a conta de contrapartida da compra.'
        });
    }

    if (!Array.isArray(itens) || itens.length === 0) {
        return res.status(400).json({
            error: 'A compra deve possuir pelo menos um item.'
        });
    }

    let client;

    try {
        client = await pool.connect();

        await client.query('BEGIN');

        // ----------------------------------------------------
        // 2. VALIDAR FORNECEDOR
        // ----------------------------------------------------

        const fornecedorResult = await client.query(
            `
                SELECT id, nome
                FROM fornecedores
                WHERE id = $1
                  AND empresa_id = $2
                FOR UPDATE
            `,
            [fornecedor_id, empresa_id]
        );

        if (fornecedorResult.rows.length === 0) {
            const error = new Error(
                'Fornecedor não encontrado ou não pertence a esta empresa.'
            );
            error.status = 404;
            throw error;
        }

        const fornecedor = fornecedorResult.rows[0];

        // ----------------------------------------------------
        // 3. VALIDAR ITENS E CALCULAR TOTAL DA COMPRA
        // ----------------------------------------------------

        const itensValidados = [];
        let valorTotalCompra = 0;

        for (const item of itens) {
            const produtoId = Number(item.produto_id);
            const quantidade = Number(item.quantidade);
            const custoUnitario = Number(item.custo_unitario);

            if (
                !validarId(produtoId) ||
                !Number.isFinite(quantidade) ||
                quantidade <= 0 ||
                !Number.isFinite(custoUnitario) ||
                custoUnitario < 0
            ) {
                throw new Error(
                    'Um dos itens possui produto, quantidade ou custo unitário inválido.'
                );
            }

            const valorTotalItem = arredondar(
                quantidade * custoUnitario
            );

            if (!Number.isFinite(valorTotalItem)) {
                throw new Error('Valor total de um item é inválido.');
            }

            valorTotalCompra = arredondar(
                valorTotalCompra + valorTotalItem
            );

            itensValidados.push({
                produto_id: produtoId,
                quantidade,
                custo_unitario: custoUnitario,
                valor_total: valorTotalItem
            });
        }

        if (valorTotalCompra <= 0) {
            throw new Error(
                'O valor total da compra deve ser maior que zero.'
            );
        }

        // ----------------------------------------------------
        // 4. LOCALIZAR E VALIDAR CONTAS CONTÁBEIS
        // ----------------------------------------------------

        // Conta de Estoques: débito automático da compra.

        const contaEstoqueResult = await client.query(
            `
                SELECT id
                FROM plano_contas
                WHERE empresa_id = $1
                  AND codigo = '1.0.4'
                  AND ativo IS TRUE
                  AND deleted_at IS NULL
            `,
            [empresa_id]
        );

        if (contaEstoqueResult.rows.length === 0) {
            throw new Error(
                'A conta Estoques (1.0.4) não foi encontrada ou está inativa.'
            );
        }

        const contaEstoqueId = contaEstoqueResult.rows[0].id;

        // A conta de contrapartida é escolhida pelo usuário.
        // Isso vale tanto para compras à vista quanto a prazo.

        const contaContrapartidaResult = await client.query(
            `
                SELECT id, codigo, nome
                FROM plano_contas
                WHERE id = $1
                  AND empresa_id = $2
                  AND ativo IS TRUE
                  AND deleted_at IS NULL
            `,
            [conta_financeira_id, empresa_id]
        );

        if (contaContrapartidaResult.rows.length === 0) {
            throw new Error(
                'A conta de contrapartida não foi encontrada, não pertence à empresa ou está inativa.'
            );
        }

        const contaContrapartida =
            contaContrapartidaResult.rows[0];

        if (Number(contaContrapartida.id) === Number(contaEstoqueId)) {
            throw new Error(
                'A conta de contrapartida não pode ser a própria conta Estoques.'
            );
        }

        // O nome da variável é mantido para compatibilidade
        // com a coluna conta_financeira_id da tabela compras.

        const contaFinanceiraCompra = contaContrapartida.id;

        // ----------------------------------------------------
        // 5. INSERIR CABEÇALHO DA COMPRA
        // ----------------------------------------------------

        const compraResult = await client.query(
            `
                INSERT INTO compras (
                    empresa_id,
                    fornecedor_id,
                    data_compra,
                    numero_nf,
                    condicao_pagamento,
                    conta_financeira_id,
                    valor_total,
                    observacoes
                )
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
                RETURNING id
            `,
            [
                empresa_id,
                fornecedor_id,
                data_compra,
                String(numero_nota_fiscal).trim(),
                condicao_pagamento,
                contaFinanceiraCompra,
                valorTotalCompra,
                observacoes || null
            ]
        );

        const compraId = compraResult.rows[0].id;

        // ----------------------------------------------------
        // 6. INSERIR ITENS E ATUALIZAR ESTOQUE
        // ----------------------------------------------------

        for (const item of itensValidados) {
            const produtoResult = await client.query(
                `
                    SELECT
                        id,
                        quantidade_disponivel,
                        custo_unitario,
                        ativo
                    FROM produtos
                    WHERE id = $1
                      AND empresa_id = $2
                    FOR UPDATE
                `,
                [item.produto_id, empresa_id]
            );

            if (produtoResult.rows.length === 0) {
                throw new Error(
                    `Produto ${item.produto_id} não encontrado nesta empresa.`
                );
            }

            const produto = produtoResult.rows[0];

            if (!produto.ativo) {
                throw new Error(
                    `O produto ${item.produto_id} está inativo.`
                );
            }

            await client.query(
                `
                    INSERT INTO itens_compra (
                        compra_id,
                        produto_id,
                        quantidade,
                        custo_unitario,
                        valor_total
                    )
                    VALUES ($1, $2, $3, $4, $5)
                `,
                [
                    compraId,
                    item.produto_id,
                    item.quantidade,
                    item.custo_unitario,
                    item.valor_total
                ]
            );

            // Cálculo do custo médio ponderado.

            const quantidadeAtual = Number(
                produto.quantidade_disponivel || 0
            );

            const custoMedioAtual = Number(
                produto.custo_unitario || 0
            );

            const novaQuantidade =
                quantidadeAtual + item.quantidade;

            const valorEstoqueAtual =
                quantidadeAtual * custoMedioAtual;

            const valorNovaEntrada =
                item.quantidade * item.custo_unitario;

            const novoCustoMedio = Number(
                (
                    (valorEstoqueAtual + valorNovaEntrada) /
                    novaQuantidade
                ).toFixed(4)
            );

            const valorTotalMovimentacao = arredondar(
                item.quantidade * item.custo_unitario
            );

            // Atualizar saldo e custo médio do produto.

            await client.query(
                `
                    UPDATE produtos
                    SET
                        quantidade_disponivel = $1,
                        custo_unitario = $2
                    WHERE id = $3
                      AND empresa_id = $4
                `,
                [
                    novaQuantidade,
                    novoCustoMedio,
                    item.produto_id,
                    empresa_id
                ]
            );

            // Registrar movimentação de estoque.

            await client.query(
                `
                    INSERT INTO movimentacoes_estoque (
                        empresa_id,
                        produto_id,
                        tipo,
                        quantidade,
                        custo_unitario,
                        custo_medio_momento,
                        valor_total,
                        origem,
                        referencia_origem_id,
                        justificativa
                    )
                    VALUES (
                        $1,
                        $2,
                        'ENTRADA',
                        $3,
                        $4,
                        $5,
                        $6,
                        'COMPRA',
                        $7,
                        $8
                    )
                `,
                [
                    empresa_id,
                    item.produto_id,
                    item.quantidade,
                    item.custo_unitario,
                    novoCustoMedio,
                    valorTotalMovimentacao,
                    compraId,
                    `Entrada referente à compra ${compraId} - NF ${numero_nota_fiscal}`
                ]
            );
        }

        // ----------------------------------------------------
        // 7. GERAR LANÇAMENTO CONTÁBIL
        // ----------------------------------------------------

        const historico =
            `Compra - NF ${numero_nota_fiscal} - Fornecedor: ${fornecedor.nome}`;

        const lancamento = await processarLancamento({
            empresaId: empresa_id,
            data: data_compra,
            historico,
            tipoOrigem: 'COMPRA',
            linhas: [
                {
                    conta_id: contaEstoqueId,
                    tipo: 'D',
                    valor: valorTotalCompra
                },
                {
                    conta_id: contaContrapartida.id,
                    tipo: 'C',
                    valor: valorTotalCompra
                }
            ],
            clientExterno: client
        });

        if (!lancamento) {
            throw new Error(
                'Não foi possível recuperar o lançamento contábil gerado.'
            );
        }

        // ----------------------------------------------------
        // 8. VINCULAR LANÇAMENTO À COMPRA
        // ----------------------------------------------------

        await client.query(
            `
                UPDATE compras
                SET lancamento_id = $1
                WHERE id = $2
                  AND empresa_id = $3
            `,
            [
                lancamento.id,
                compraId,
                empresa_id
            ]
        );

        // ----------------------------------------------------
        // 9. CONFIRMAR TRANSAÇÃO
        // ----------------------------------------------------

        await client.query('COMMIT');

        return res.status(201).json({
            message:
                'Compra registrada, estoque atualizado e lançamento contábil gerado com sucesso.',
            compra_id: compraId,
            lancamento_id: lancamento.id,
            numero_lancamento: lancamento.numero,
            valor_total: valorTotalCompra
        });

    } catch (error) {
        if (client) {
            try {
                await client.query('ROLLBACK');
            } catch (rollbackError) {
                console.error(
                    'Erro ao executar rollback da compra:',
                    rollbackError
                );
            }
        }

        console.error('Erro ao registrar compra:', error);

        const status = error.status || (error.code ? 500 : 400);

        return res.status(status).json({
            error: error.message || 'Erro ao processar a compra.'
        });

    } finally {
        if (client) {
            client.release();
        }
    }
});

module.exports = router;
