
const express = require('express');
const router = express.Router({ mergeParams: true });

const { pool } = require('../config/db');

// ============================================================
// FUNÇÕES AUXILIARES
// ============================================================

function validarId(valor) {
    return /^\d+$/.test(String(valor || '')) &&
        Number.isSafeInteger(Number(valor)) &&
        Number(valor) > 0;
}

function obterDadosCliente(body) {
    const nome = typeof body.nome === 'string'
        ? body.nome.trim()
        : '';

    let cpf_cnpj = null;

    if (body.cpf_cnpj !== undefined && body.cpf_cnpj !== null) {
        if (typeof body.cpf_cnpj !== 'string') {
            throw new Error('O CPF/CNPJ deve ser informado como texto.');
        }

        cpf_cnpj = body.cpf_cnpj.trim() || null;
    }

    if (!nome) {
        throw new Error('Informe o nome do cliente.');
    }

    return { nome, cpf_cnpj };
}

// ============================================================
// LISTAR CLIENTES
// GET /empresas/:empresa_id/clientes
// ============================================================

router.get('/', async (req, res) => {
    const { empresa_id } = req.params;

    if (!validarId(empresa_id)) {
        return res.status(400).json({
            success: false,
            error: 'Identificador da empresa inválido.'
        });
    }

    try {
        const result = await pool.query(
            `SELECT id, nome, cpf_cnpj, created_at
             FROM clientes
             WHERE empresa_id = $1
             ORDER BY nome ASC`,
            [empresa_id]
        );

        return res.status(200).json({
            success: true,
            clientes: result.rows
        });

    } catch (error) {
        console.error('Erro ao listar clientes:', error);

        return res.status(500).json({
            success: false,
            error: 'Erro interno ao listar clientes.'
        });
    }
});

// ============================================================
// CONSULTAR CLIENTE
// GET /empresas/:empresa_id/clientes/:id
// ============================================================

router.get('/:id', async (req, res) => {
    const { empresa_id, id } = req.params;

    if (!validarId(empresa_id) || !validarId(id)) {
        return res.status(400).json({
            success: false,
            error: 'Identificador da empresa ou do cliente inválido.'
        });
    }

    try {
        const result = await pool.query(
            `SELECT id, nome, cpf_cnpj, created_at
             FROM clientes
             WHERE id = $1 AND empresa_id = $2`,
            [id, empresa_id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Cliente não encontrado.'
            });
        }

        return res.status(200).json({
            success: true,
            cliente: result.rows[0]
        });

    } catch (error) {
        console.error('Erro ao consultar cliente:', error);

        return res.status(500).json({
            success: false,
            error: 'Erro interno ao consultar cliente.'
        });
    }
});

// ============================================================
// CADASTRAR CLIENTE
// POST /empresas/:empresa_id/clientes
// ============================================================

router.post('/', async (req, res) => {
    const { empresa_id } = req.params;

    if (!validarId(empresa_id)) {
        return res.status(400).json({
            success: false,
            error: 'Identificador da empresa inválido.'
        });
    }

    try {
        const { nome, cpf_cnpj } = obterDadosCliente(req.body || {});

        const result = await pool.query(
            `INSERT INTO clientes (empresa_id, nome, cpf_cnpj)
             VALUES ($1, $2, $3)
             RETURNING id, nome, cpf_cnpj, created_at`,
            [empresa_id, nome, cpf_cnpj]
        );

        return res.status(201).json({
            success: true,
            message: 'Cliente cadastrado com sucesso.',
            cliente: result.rows[0]
        });

    } catch (error) {
        console.error('Erro ao cadastrar cliente:', error);

        if (error.code === '23503') {
            return res.status(404).json({
                success: false,
                error: 'Empresa não encontrada.'
            });
        }

        return res.status(error.code ? 500 : 400).json({
            success: false,
            error: error.code
                ? 'Erro interno ao cadastrar cliente.'
                : error.message
        });
    }
});

// ============================================================
// EDITAR CLIENTE
// PUT /empresas/:empresa_id/clientes/:id
// ============================================================

router.put('/:id', async (req, res) => {
    const { empresa_id, id } = req.params;

    if (!validarId(empresa_id) || !validarId(id)) {
        return res.status(400).json({
            success: false,
            error: 'Identificador da empresa ou do cliente inválido.'
        });
    }

    try {
        const { nome, cpf_cnpj } = obterDadosCliente(req.body || {});

        const result = await pool.query(
            `UPDATE clientes
             SET nome = $1,
                 cpf_cnpj = $2
             WHERE id = $3 AND empresa_id = $4
             RETURNING id, nome, cpf_cnpj, created_at`,
            [nome, cpf_cnpj, id, empresa_id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Cliente não encontrado.'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Cliente atualizado com sucesso.',
            cliente: result.rows[0]
        });

    } catch (error) {
        console.error('Erro ao atualizar cliente:', error);

        return res.status(error.code ? 500 : 400).json({
            success: false,
            error: error.code
                ? 'Erro interno ao atualizar cliente.'
                : error.message
        });
    }
});

// ============================================================
// EXCLUIR CLIENTE
// DELETE /empresas/:empresa_id/clientes/:id
// ============================================================

router.delete('/:id', async (req, res) => {
    const { empresa_id, id } = req.params;

    if (!validarId(empresa_id) || !validarId(id)) {
        return res.status(400).json({
            success: false,
            error: 'Identificador da empresa ou do cliente inválido.'
        });
    }

    try {
        // Verifica se o cliente já foi utilizado em alguma venda.
        const vendasResult = await pool.query(
            `SELECT id
             FROM vendas
             WHERE empresa_id = $1 AND cliente_id = $2
             LIMIT 1`,
            [empresa_id, id]
        );

        if (vendasResult.rows.length > 0) {
            return res.status(409).json({
                success: false,
                error: 'Este cliente não pode ser excluído porque possui vendas vinculadas.'
            });
        }

        const result = await pool.query(
            `DELETE FROM clientes
             WHERE id = $1 AND empresa_id = $2
             RETURNING id`,
            [id, empresa_id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                error: 'Cliente não encontrado.'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Cliente excluído com sucesso.'
        });

    } catch (error) {
        console.error('Erro ao excluir cliente:', error);

        // Proteção adicional caso exista uma referência no banco.
        if (error.code === '23503') {
            return res.status(409).json({
                success: false,
                error: 'Este cliente possui registros vinculados e não pode ser excluído.'
            });
        }

        return res.status(500).json({
            success: false,
            error: 'Erro interno ao excluir cliente.'
        });
    }
});

module.exports = router;
