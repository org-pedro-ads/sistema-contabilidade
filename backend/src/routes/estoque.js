const express = require('express');
const router = express.Router({ mergeParams: true });
const { pool } = require('../config/db');
const { processarLancamento } = require('../controllers/lancamentoController');

// Conta patrimonial que representa o estoque no plano de contas padrão.
const CODIGO_CONTA_ESTOQUE = '1.0.4';

// O valor contábil vai para o lançamento com duas casas decimais, embora a
// quantidade e o custo médio do estoque sejam guardados com quatro.
function arredondarMoeda(valor) {
    return Math.round((Number(valor) + Number.EPSILON) * 100) / 100;
}

function dataDeHoje() {
    const agora = new Date();
    const mes = String(agora.getMonth() + 1).padStart(2, '0');
    const dia = String(agora.getDate()).padStart(2, '0');
    return `${agora.getFullYear()}-${mes}-${dia}`;
}

// Converte campos numéricos opcionais, tratando vazio/ausente como o padrão.
function converterNumero(valor, padrao = 0) {
    if (valor === undefined || valor === null || valor === '') return padrao;
    return Number(valor);
}

async function buscarContaPorCodigo(client, empresaId, codigo, descricao) {
    const r = await client.query(
        `SELECT id, codigo, nome FROM plano_contas
          WHERE empresa_id = $1 AND codigo = $2 AND ativo IS TRUE AND deleted_at IS NULL`,
        [empresaId, codigo]
    );

    if (r.rows.length === 0) {
        throw new Error(`A conta ${descricao} (${codigo}) não foi encontrada ou está inativa.`);
    }

    return r.rows[0];
}

async function buscarContaPorId(client, empresaId, contaId, descricao) {
    const r = await client.query(
        `SELECT id, codigo, nome FROM plano_contas
          WHERE id = $1 AND empresa_id = $2 AND ativo IS TRUE AND deleted_at IS NULL`,
        [contaId, empresaId]
    );

    if (r.rows.length === 0) {
        throw new Error(`A conta de ${descricao} não pertence a esta empresa, não existe ou está inativa.`);
    }

    return r.rows[0];
}

// 1. Listar Produtos e Posição do Estoque
router.get('/produtos', async (req, res) => {
    const { empresa_id } = req.params;
    const { busca, categoria, ativo } = req.query;

    try {
        let query = `
            SELECT id, codigo, nome, descricao, unidade, categoria, 
                   custo_unitario, quantidade_disponivel, 
                   (quantidade_disponivel * custo_unitario) AS valor_total, ativo
            FROM produtos
            WHERE empresa_id = $1
        `;
        const params = [empresa_id];
        let paramIndex = 2;

        if (busca) {
            query += ` AND (nome ILIKE $${paramIndex} OR codigo ILIKE $${paramIndex})`;
            params.push(`%${busca}%`);
            paramIndex++;
        }

        if (categoria) {
            query += ` AND categoria = $${paramIndex}`;
            params.push(categoria);
            paramIndex++;
        }

        if (ativo !== undefined) {
            query += ` AND ativo = $${paramIndex}`;
            params.push(ativo === 'true');
            paramIndex++;
        }

        query += ` ORDER BY nome ASC`;

        const { rows } = await pool.query(query, params);
        res.json({ produtos: rows });
    } catch (error) {
        console.error('Erro ao listar produtos:', error);
        res.status(500).json({ error: 'Erro interno ao buscar produtos.' });
    }
});

// 2. Cadastrar Produto
router.post('/produtos', async (req, res) => {
    const { empresa_id } = req.params;
    const { codigo, nome, descricao, unidade, categoria, custo_unitario, quantidade_inicial } = req.body;

    if (!codigo || !nome) {
        return res.status(400).json({ error: 'Código e Nome são obrigatórios.' });
    }

    const custoIni = converterNumero(custo_unitario);
    const qtdIni = converterNumero(quantidade_inicial);

    if (!Number.isFinite(custoIni) || custoIni < 0) {
        return res.status(400).json({ error: 'O custo unitário não pode ser negativo.' });
    }

    if (!Number.isFinite(qtdIni) || qtdIni < 0) {
        return res.status(400).json({ error: 'A quantidade inicial não pode ser negativa.' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Validação de código duplicado na mesma empresa
        const checkDuplicado = await client.query(
            'SELECT id FROM produtos WHERE empresa_id = $1 AND codigo = $2',
            [empresa_id, codigo]
        );
        if (checkDuplicado.rows.length > 0) {
            throw new Error('Já existe um produto cadastrado com este código nesta empresa.');
        }

        // Inserir produto (certifique-se de que a tabela possui todas essas colunas no banco)
        const insertProdQuery = `
            INSERT INTO produtos (empresa_id, codigo, nome, descricao, unidade, categoria, custo_unitario, quantidade_disponivel)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
            RETURNING *;
        `;
        const prodResult = await client.query(insertProdQuery, [
            empresa_id, codigo, nome, descricao || '', unidade || 'unidade', categoria || '', custoIni, qtdIni
        ]);
        const produto = prodResult.rows[0];

        // Se houver quantidade inicial, gerar movimentação de entrada correspondente
        if (qtdIni > 0) {
            const valorTotal = qtdIni * custoIni;
            await client.query(`
                INSERT INTO movimentacoes_estoque 
                (empresa_id, produto_id, tipo, quantidade, custo_unitario, custo_medio_momento, valor_total, origem, justificativa)
                VALUES ($1, $2, 'ENTRADA', $3, $4, $4, $5, 'MANUAL', 'Estoque inicial cadastrado')
            `, [empresa_id, produto.id, qtdIni, custoIni, valorTotal]);
        }

        await client.query('COMMIT');
        res.status(201).json({ message: 'Produto cadastrado com sucesso!', produto });
    } catch (error) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: error.message });
    } finally {
        client.release();
    }
});

// 3. Registrar Movimentação (Entrada, Saída ou Ajuste) com Custo Médio Ponderado Móvel
router.post('/movimentacoes', async (req, res) => {
    const { empresa_id } = req.params;
    const {
        produto_id, tipo, quantidade, custo_unitario, origem, referencia_origem_id,
        justificativa, conta_contrapartida_id, data
    } = req.body;

    const qtd = Number(quantidade);
    if (!produto_id || !tipo || isNaN(qtd) || qtd <= 0) {
        return res.status(400).json({ error: 'Dados inválidos para movimentação. Quantidade deve ser maior que zero.' });
    }

    if (!['ENTRADA', 'SAIDA', 'AJUSTE'].includes(tipo)) {
        return res.status(400).json({ error: 'Tipo de movimentação inválido.' });
    }

    if (tipo === 'AJUSTE' && (!justificativa || justificativa.trim() === '')) {
        return res.status(400).json({ error: 'Justificativa é obrigatória para ajustes de estoque.' });
    }

    // Movimentação manual precisa de contrapartida para ser contabilizada.
    // Sem isso, a conta de Estoques descolava do estoque físico sem deixar
    // rastro nos livros. Compras e Vendas já têm o lançamento próprio.
    const origemMovimento = origem || 'MANUAL';
    const exigeLancamento = origemMovimento === 'MANUAL';

    if (exigeLancamento && !conta_contrapartida_id) {
        return res.status(400).json({
            error: 'Informe a conta de contrapartida para contabilizar a movimentação de estoque.'
        });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Buscar produto com trava de concorrência (FOR UPDATE)
        const prodRes = await client.query(
            'SELECT * FROM produtos WHERE id = $1 AND empresa_id = $2 FOR UPDATE',
            [produto_id, empresa_id]
        );

        if (prodRes.rows.length === 0) {
            throw new Error('Produto não encontrado.');
        }

        const produto = prodRes.rows[0];

        if (!produto.ativo) {
            throw new Error('Não é permitido movimentar produtos inativos.');
        }

        let novaQuantidade = Number(produto.quantidade_disponivel);
        let novoCustoUnitario = Number(produto.custo_unitario);
        let custoMovimento = Number(custo_unitario) || novoCustoUnitario;
        let valorTotalMovimento = 0;
        // +1 quando o estoque aumenta (débito em Estoques), -1 quando diminui.
        let sentidoEstoque = 0;

        if (tipo === 'ENTRADA') {
            const valorTotalAtualEstoque = novaQuantidade * novoCustoUnitario;
            const valorNovaEntrada = qtd * custoMovimento;
            const qtdTotalNova = novaQuantidade + qtd;

            if (qtdTotalNova > 0) {
                // Custo Médio Ponderado Móvel
                novoCustoUnitario = (valorTotalAtualEstoque + valorNovaEntrada) / qtdTotalNova;
            }
            novaQuantidade = qtdTotalNova;
            valorTotalMovimento = valorNovaEntrada;
            sentidoEstoque = 1;

        } else if (tipo === 'SAIDA') {
            if (qtd > novaQuantidade) {
                throw new Error(`Estoque insuficiente. Quantidade disponível: ${novaQuantidade} ${produto.unidade}.`);
            }
            // Saídas utilizam o custo médio vigente
            custoMovimento = novoCustoUnitario;
            novaQuantidade -= qtd;
            valorTotalMovimento = qtd * custoMovimento;
            sentidoEstoque = -1;

        } else if (tipo === 'AJUSTE') {
            const diferenca = qtd - novaQuantidade;
            if (novaQuantidade + diferenca < 0) {
                throw new Error('O ajuste resultaria em estoque negativo.');
            }
            novaQuantidade = qtd;
            valorTotalMovimento = Math.abs(diferenca) * novoCustoUnitario;
            // Ajuste para cima é sobra, para baixo é falta. Igual não movimenta nada.
            sentidoEstoque = diferenca > 0 ? 1 : (diferenca < 0 ? -1 : 0);
        }

        // Atualizar produto no banco
        await client.query(
            'UPDATE produtos SET quantidade_disponivel = $1, custo_unitario = $2 WHERE id = $3',
            [novaQuantidade, novoCustoUnitario, produto_id]
        );

        // Registrar no histórico de movimentações
        await client.query(`
            INSERT INTO movimentacoes_estoque 
            (empresa_id, produto_id, tipo, quantidade, custo_unitario, custo_medio_momento, valor_total, origem, referencia_origem_id, justificativa)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        `, [
            empresa_id, produto_id, tipo, tipo === 'AJUSTE' ? Math.abs(qtd - produto.quantidade_disponivel) : qtd,
            custoMovimento, novoCustoUnitario, valorTotalMovimento, origemMovimento, referencia_origem_id || null, justificativa || null
        ]);

        // Contabiliza a movimentação manual: Estoques contra a contrapartida
        // escolhida. Entrada e sobra de inventário debitam Estoques; saída e
        // falta creditam. Movimento de valor zero não gera lançamento.
        let lancamento = null;
        const valorContabil = arredondarMoeda(valorTotalMovimento);

        if (exigeLancamento && sentidoEstoque !== 0 && valorContabil > 0) {
            const contaEstoque = await buscarContaPorCodigo(client, empresa_id, CODIGO_CONTA_ESTOQUE, 'Estoques');
            const contaContrapartida = await buscarContaPorId(client, empresa_id, conta_contrapartida_id, 'contrapartida');

            if (contaContrapartida.id === contaEstoque.id) {
                throw new Error('A contrapartida deve ser diferente da conta de Estoques.');
            }

            const rotulo = tipo === 'AJUSTE'
                ? (sentidoEstoque > 0 ? 'Ajuste de estoque (sobra)' : 'Ajuste de estoque (falta)')
                : (tipo === 'ENTRADA' ? 'Entrada manual de estoque' : 'Saída manual de estoque');

            const historico = `${rotulo} - ${produto.codigo} ${produto.nome}` +
                (justificativa ? ` - ${justificativa.trim()}` : '');

            lancamento = await processarLancamento({
                empresaId: empresa_id,
                data: data || dataDeHoje(),
                historico,
                tipoOrigem: 'ESTOQUE',
                linhas: sentidoEstoque > 0
                    ? [
                        { conta_id: contaEstoque.id, tipo: 'D', valor: valorContabil },
                        { conta_id: contaContrapartida.id, tipo: 'C', valor: valorContabil }
                      ]
                    : [
                        { conta_id: contaContrapartida.id, tipo: 'D', valor: valorContabil },
                        { conta_id: contaEstoque.id, tipo: 'C', valor: valorContabil }
                      ],
                clientExterno: client
            });

            if (!lancamento) {
                throw new Error('Não foi possível gerar o lançamento contábil da movimentação.');
            }
        }

        await client.query('COMMIT');
        res.json({
            message: lancamento
                ? 'Movimentação registrada e contabilizada com sucesso!'
                : 'Movimentação registrada com sucesso!',
            novo_saldo: novaQuantidade,
            custo_medio: novoCustoUnitario,
            lancamento_id: lancamento ? lancamento.id : null,
            numero_lancamento: lancamento ? lancamento.numero : null
        });
    } catch (error) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: error.message });
    } finally {
        client.release();
    }
});

// 4. Consultar Histórico de Movimentações
router.get('/movimentacoes', async (req, res) => {
    const { empresa_id } = req.params;
    const { produto_id, tipo, inicio, fim } = req.query;

    try {
        let query = `
            SELECT m.*, p.nome as produto_nome, p.codigo as produto_codigo, p.unidade
            FROM movimentacoes_estoque m
            JOIN produtos p ON m.produto_id = p.id
            WHERE m.empresa_id = $1
        `;
        const params = [empresa_id];
        let paramIndex = 2;

        if (produto_id) {
            query += ` AND m.produto_id = $${paramIndex}`;
            params.push(produto_id);
            paramIndex++;
        }

        if (tipo) {
            query += ` AND m.tipo = $${paramIndex}`;
            params.push(tipo);
            paramIndex++;
        }

        if (inicio) {
            query += ` AND m.criado_at >= $${paramIndex}`;
            params.push(inicio);
            paramIndex++;
        }

        if (fim) {
            query += ` AND m.criado_at <= $${paramIndex}`;
            params.push(fim + ' 23:59:59');
            paramIndex++;
        }

        query += ` ORDER BY m.criado_at DESC`;

        const { rows } = await pool.query(query, params);
        res.json({ movimentacoes: rows });
    } catch (error) {
        console.error('Erro ao consultar movimentações:', error);
        res.status(500).json({ error: 'Erro ao consultar histórico de movimentações.' });
    }
});

// 5. Consultar Detalhes de um Produto Específico
router.get('/produtos/:id', async (req, res) => {
    const { empresa_id, id } = req.params;
    try {
        const { rows } = await pool.query(
            'SELECT * FROM produtos WHERE id = $1 AND empresa_id = $2',
            [id, empresa_id]
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Produto não encontrado.' });
        }
        res.json({ produto: rows.rows[0] || rows[0] });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao buscar detalhes do produto.' });
    }
});

// 6. Editar Informações Cadastrais Completas do Produto
router.put('/produtos/:id', async (req, res) => {
    const { empresa_id, id } = req.params;
    const { codigo, nome, descricao, unidade, categoria, custo_unitario, quantidade_disponivel } = req.body;

    if (!codigo || !nome) {
        return res.status(400).json({ error: 'Código e Nome são obrigatórios.' });
    }

    const temCusto = custo_unitario !== undefined && custo_unitario !== null && custo_unitario !== '';
    const temQuantidade = quantidade_disponivel !== undefined && quantidade_disponivel !== null && quantidade_disponivel !== '';
    const custoNumero = temCusto ? Number(custo_unitario) : null;
    const quantidadeNumero = temQuantidade ? Number(quantidade_disponivel) : null;

    if (temCusto && (!Number.isFinite(custoNumero) || custoNumero < 0)) {
        return res.status(400).json({ error: 'O custo unitário não pode ser negativo.' });
    }

    if (temQuantidade && (!Number.isFinite(quantidadeNumero) || quantidadeNumero < 0)) {
        return res.status(400).json({ error: 'A quantidade em estoque não pode ser negativa.' });
    }

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Validação de código duplicado na mesma empresa (excluindo o próprio produto)
        const checkDuplicado = await client.query(
            'SELECT id FROM produtos WHERE empresa_id = $1 AND codigo = $2 AND id != $3',
            [empresa_id, codigo, id]
        );
        if (checkDuplicado.rows.length > 0) {
            throw new Error('Já existe outro produto cadastrado com este código nesta empresa.');
        }

        const query = `
            UPDATE produtos 
            SET codigo = $1, nome = $2, descricao = $3, unidade = $4, categoria = $5,
                custo_unitario = COALESCE($6, custo_unitario),
                quantidade_disponivel = COALESCE($7, quantidade_disponivel)
            WHERE id = $8 AND empresa_id = $9
            RETURNING *;
        `;
        const { rows } = await client.query(query, [
            codigo, nome, descricao || '', unidade || 'unidade', categoria || '',
            custoNumero, quantidadeNumero, id, empresa_id
        ]);

        if (rows.length === 0) {
            throw new Error('Produto não encontrado ou sem permissão.');
        }

        await client.query('COMMIT');
        res.json({ message: 'Produto atualizado com sucesso!', produto: rows[0] });
    } catch (error) {
        await client.query('ROLLBACK');
        res.status(400).json({ error: error.message });
    } finally {
        client.release();
    }
});

// 7. Alternar Situação (Ativar / Inativar Produto)
router.patch('/produtos/:id/toggle-ativo', async (req, res) => {
    const { empresa_id, id } = req.params;
    const { ativo } = req.body; // Recebe o novo estado booleano desejado

    try {
        const { rows } = await pool.query(
            'UPDATE produtos SET ativo = $1 WHERE id = $2 AND empresa_id = $3 RETURNING *',
            [ativo, id, empresa_id]
        );

        if (rows.length === 0) {
            return res.status(404).json({ error: 'Produto não encontrado.' });
        }

        const statusTexto = ativo ? 'ativado' : 'inativado';
        res.json({ message: `Produto ${statusTexto} com sucesso!`, produto: rows[0] });
    } catch (error) {
        res.status(500).json({ error: 'Erro ao alterar o status do produto.' });
    }
});

// 8. Excluir Produto
// Remove definitivamente quando não há histórico; caso contrário, inativa para
// preservar as movimentações e os relatórios já gerados.
router.delete('/produtos/:id', async (req, res) => {
    const { empresa_id, id } = req.params;

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        const produtoRes = await client.query(
            'SELECT * FROM produtos WHERE id = $1 AND empresa_id = $2 FOR UPDATE',
            [id, empresa_id]
        );

        if (produtoRes.rows.length === 0) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'Produto não encontrado.' });
        }

        const produto = produtoRes.rows[0];

        const movRes = await client.query(
            'SELECT COUNT(*)::int AS total FROM movimentacoes_estoque WHERE produto_id = $1 AND empresa_id = $2',
            [id, empresa_id]
        );

        const possuiHistorico = movRes.rows[0].total > 0 || Number(produto.quantidade_disponivel) > 0;

        if (possuiHistorico) {
            const { rows } = await client.query(
                'UPDATE produtos SET ativo = FALSE WHERE id = $1 AND empresa_id = $2 RETURNING id',
                [id, empresa_id]
            );

            await client.query('COMMIT');
            return res.json({
                message: 'Produto excluído do catálogo. O histórico de movimentações foi preservado e o cadastro foi inativado.',
                inativado: true,
                produto_id: rows[0].id
            });
        }

        await client.query('DELETE FROM produtos WHERE id = $1 AND empresa_id = $2', [id, empresa_id]);
        await client.query('COMMIT');

        res.json({ message: 'Produto excluído com sucesso.', inativado: false, produto_id: Number(id) });
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Erro ao excluir produto:', error);
        res.status(500).json({ error: 'Erro ao excluir produto.' });
    } finally {
        client.release();
    }
});

module.exports = router;