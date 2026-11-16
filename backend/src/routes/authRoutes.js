const express = require('express');
const router = express.Router();
const authController = require('../controllers/authController');
const { autenticar } = require('../middlewares/auth');

router.post('/registro', authController.registrar);
router.post('/login', authController.login);
router.get('/me', autenticar, authController.me);
router.post('/logout', authController.logout);

module.exports = router;
