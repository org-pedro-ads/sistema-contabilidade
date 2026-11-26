
const express = require('express');
const cors = require('cors');
const path = require('path');

const db = require('./config/db');

const authRoutes = require('./routes/authRoutes');
const empresaRoutes = require('./routes/empresaRoutes');
const planoContasRoutes = require('./routes/planoContasRoutes');
const lancamentoRoutes = require('./routes/lancamentoRoutes');
const relatorioRoutes = require('./routes/relatorioRoutes');
const estoqueRoutes = require('./routes/estoque');
const ativosRoutes = require('./routes/ativos');
const comprasRoutes = require('./routes/compras');
const vendasRoutes = require('./routes/vendas');
const fornecedoresRoutes = require('./routes/fornecedores');
const clientesRoutes = require('./routes/clientes');

const { autenticar, exigirEmpresa } = require('./middlewares/auth');

const app = express();

app.use(cors());
app.use(express.json());

app.use(express.static(path.join(__dirname, '../../frontend')));

// Teste de conexão com o banco de dados
app.get('/api/v1/health', async (req, res) => {
    try {
        const result = await db.query('SELECT NOW() AS current_time');

        res.status(200).json({
            status: 'success',
            message: 'API conectada ao PostgreSQL com sucesso!',
            database_time: result.rows[0].current_time
        });
    } catch (error) {
        console.error('Erro ao conectar no banco de dados:', error);

        res.status(500).json({
            status: 'error',
            message: 'Falha na conexão com o banco de dados',
            error: error.message
        });
    }
});

// Rotas públicas de autenticação
app.use('/api/v1/auth', authRoutes);

// Autenticação e autorização das empresas
app.use('/api/v1/empresas', autenticar);
app.use('/api/v1/empresas/:id', exigirEmpresa);
app.use('/api/v1/empresas/:empresa_id', exigirEmpresa);

// Módulo de empresas
app.use('/api/v1/empresas', empresaRoutes);

// Módulo de plano de contas
app.use('/api/v1/empresas/:id/plano-contas', planoContasRoutes);
app.use('/api/v1/empresas/:id/contas', planoContasRoutes);

// Módulo contábil
app.use('/api/v1/empresas/:id/lancamentos', lancamentoRoutes);

// Módulo de relatórios
app.use('/api/v1/empresas/:id/relatorios', relatorioRoutes);

// Módulo de estoque
app.use('/api/v1/empresas/:empresa_id', estoqueRoutes);

// Módulo de ativos
app.use('/api/v1/empresas/:empresa_id', ativosRoutes);

// Módulo de compras
app.use('/api/v1/empresas/:empresa_id/compras', comprasRoutes);

// Módulo de vendas
app.use('/api/v1/empresas/:empresa_id/vendas', vendasRoutes);

// Módulo de fornecedores
app.use('/api/v1/empresas/:empresa_id/fornecedores', fornecedoresRoutes);

// Módulo de clientes
app.use('/api/v1/empresas/:empresa_id/clientes', clientesRoutes);

module.exports = app;
