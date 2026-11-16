const express = require('express');
const router = express.Router({ mergeParams: true });
const lancamentoController = require('../controllers/lancamentoController');

router.get('/', lancamentoController.listarLancamentos);

// Rotas estáticas de saldos iniciais precisam vir antes de /:lancamentoId.
router.get('/saldos-iniciais', lancamentoController.obterSaldosIniciais);
router.put('/saldos-iniciais', lancamentoController.salvarSaldosIniciais);
router.post('/saldos-iniciais', lancamentoController.registrarSaldosIniciais);

router.get('/:lancamentoId', lancamentoController.buscarLancamentoPorId);
router.post('/', lancamentoController.criarLancamento);
router.post('/:lancamentoId/estornar', lancamentoController.estornarLancamento);
router.put('/:lancamentoId', lancamentoController.editarLancamento);
router.delete('/:lancamentoId', lancamentoController.excluirLancamento);

module.exports = router;