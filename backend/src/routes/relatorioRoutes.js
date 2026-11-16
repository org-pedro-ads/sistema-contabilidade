const express = require('express');
const router = express.Router({ mergeParams: true });
const relatorioController = require('../controllers/relatorioController');

router.get('/diario', relatorioController.obterLivroDiario);
router.get('/razao', relatorioController.obterLivroRazao);
router.get('/balancete', relatorioController.obterBalancete);
router.get('/balanco', relatorioController.obterBalancoPatrimonial);
router.get('/dre', relatorioController.obterDre);
router.get('/dfc', relatorioController.obterDfc);

module.exports = router;
