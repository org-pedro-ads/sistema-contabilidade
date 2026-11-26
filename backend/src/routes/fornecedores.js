
const express = require('express');

const router = express.Router({ mergeParams: true });

const { pool } = require('../config/db');

// ==========================================
// FUNÇÕES AUXILIARES
// ==========================================

function obterEmpresaId(req) {
    const empresaId = Number(req.params.empresa_id);

    if (!Number.isInteger(empresaId) || empresaId <= 0) {
        throw new Error('ID da empresa inválido.');
    }

    return empresaId;
}

function obterFornecedorId(req) {
    const fornecedorId = Number(req.params.id);

    if (!Number.isInteger(fornecedorId) || fornecedorId <= 0) {
        throw new Error('ID do fornecedor inválido.');
    }

    return fornecedorId;
}

function validarDadosFornecedor(body) {
    const nome = typeof body.nome === 'string'
        ? body.nome.trim()
        : '';

    const cpfCnpj = body.cpf_cnpj == null
        ? null
        : String(body.cpf_cnpj).trim() || null;

    if (!nome) {
        throw new Error('O nome do fornecedor é obrigatório.');
    }

    return {
        nome,
        cpf_cnpj: cpfCnpj
    };
}

// ==========================================
// GET /
// LISTAR FORNECEDORES DA EMPRESA
// ==========================================

router.get('/', async (req, res) => {
    try {
        const empresaId = obterEmpresaId(req);

        const result = await pool.query(
            `
            SELECT
                id,
                nome,
                cpf_cnpj,
                created_at
            FROM fornecedores
            WHERE empresa_id = $1
            ORDER BY nome ASC
            `,
            [empresaId]
        );

        return res.status(200).json({
            success: true,
            fornecedores: result.rows
        });

    } catch (error) {
        console.error('Erro ao listar fornecedores:', error);

        return res.status(500).json({
            success: false,
            message: 'Erro ao carregar fornecedores.',
            error: error.message
        });
    }
});

// ==========================================
// GET /:id
// CONSULTAR UM FORNECEDOR ESPECÍFICO
// ==========================================

router.get('/:id', async (req, res) => {
    try {
        const empresaId = obterEmpresaId(req);
        const fornecedorId = obterFornecedorId(req);

        const result = await pool.query(
            `
            SELECT
                id,
                nome,
                cpf_cnpj,
                created_at
            FROM fornecedores
            WHERE id = $1
              AND empresa_id = $2
            `,
            [fornecedorId, empresaId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Fornecedor não encontrado.'
            });
        }

        return res.status(200).json({
            success: true,
            fornecedor: result.rows[0]
        });

    } catch (error) {
        console.error('Erro ao consultar fornecedor:', error);

        const status = error.message.includes('inválido')
            ? 400
            : 500;

        return res.status(status).json({
            success: false,
            message: 'Erro ao consultar fornecedor.',
            error: error.message
        });
    }
});

// ==========================================
// POST /
// CADASTRAR NOVO FORNECEDOR
// ==========================================

router.post('/', async (req, res) => {
    try {
        const empresaId = obterEmpresaId(req);

        const dados = validarDadosFornecedor(req.body);

        const result = await pool.query(
            `
            INSERT INTO fornecedores (
                empresa_id,
                nome,
                cpf_cnpj
            )
            VALUES ($1, $2, $3)
            RETURNING
                id,
                empresa_id,
                nome,
                cpf_cnpj,
                created_at
            `,
            [
                empresaId,
                dados.nome,
                dados.cpf_cnpj
            ]
        );

        return res.status(201).json({
            success: true,
            message: 'Fornecedor cadastrado com sucesso.',
            fornecedor: result.rows[0]
        });

    } catch (error) {
        console.error('Erro ao cadastrar fornecedor:', error);

        const status = error.message.includes('inválido') ||
                       error.message.includes('obrigatório')
            ? 400
            : 500;

        return res.status(status).json({
            success: false,
            message: 'Erro ao cadastrar fornecedor.',
            error: error.message
        });
    }
});

// ==========================================
// PUT /:id
// EDITAR FORNECEDOR
// ==========================================

router.put('/:id', async (req, res) => {
    try {
        const empresaId = obterEmpresaId(req);
        const fornecedorId = obterFornecedorId(req);

        const dados = validarDadosFornecedor(req.body);

        const result = await pool.query(
            `
            UPDATE fornecedores
            SET
                nome = $1,
                cpf_cnpj = $2
            WHERE id = $3
              AND empresa_id = $4
            RETURNING
                id,
                empresa_id,
                nome,
                cpf_cnpj,
                created_at
            `,
            [
                dados.nome,
                dados.cpf_cnpj,
                fornecedorId,
                empresaId
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'Fornecedor não encontrado.'
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Fornecedor atualizado com sucesso.',
            fornecedor: result.rows[0]
        });

    } catch (error) {
        console.error('Erro ao atualizar fornecedor:', error);

        const status = error.message.includes('inválido') ||
                       error.message.includes('obrigatório')
            ? 400
            : 500;

        return res.status(status).json({
            success: false,
            message: 'Erro ao atualizar fornecedor.',
            error: error.message
        });
    }
});

module.exports = router;
