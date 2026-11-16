const express = require('express');
const cors = require('cors');
const db = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const empresaRoutes = require('./routes/empresaRoutes');
const planoContasRoutes = require('./routes/planoContasRoutes');
const lancamentoRoutes = require('./routes/lancamentoRoutes');
const relatorioRoutes = require('./routes/relatorioRoutes');
const estoqueRoutes = require('./routes/estoque');
const ativosRoutes = require('./routes/ativos');
const { autenticar, exigirEmpresa } = require('./middlewares/auth');

const path = require('path');

const app = express();

app.use(cors());
app.use(express.json());

// Serve o frontend estatico a partir da raiz do projeto.
app.use(express.static(path.join(__dirname, '../../frontend')));

// Rota de Teste de Conexão com o Banco de Dados
app.get('/api/v1/health', async (req, res) => {
  try {
    const result = await db.query('SELECT NOW() as current_time');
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

// Rotas de autenticação (públicas)
app.use('/api/v1/auth', authRoutes);

// A partir daqui todas as rotas de empresas exigem sessão válida.
app.use('/api/v1/empresas', autenticar);
app.use('/api/v1/empresas/:id', exigirEmpresa);
app.use('/api/v1/empresas/:empresa_id', exigirEmpresa);

// Rotas do Módulo de Empresas
app.use('/api/v1/empresas', empresaRoutes);

// Rotas do Plano de Contas (aninhadas sob empresas)
app.use('/api/v1/empresas/:id/plano-contas', planoContasRoutes);

// Rotas do Plano de Contas (aninhadas sob empresas com parâmetro :id)
app.use('/api/v1/empresas/:id/contas', planoContasRoutes);

app.use('/api/v1/empresas/:id/lancamentos', lancamentoRoutes);

// Rotas de Relatórios (aninhadas sob empresas)
app.use('/api/v1/empresas/:id/relatorios', relatorioRoutes);

// Registra seguindo o mesmo padrão aninhado sob empresas
app.use('/api/v1/empresas/:empresa_id', estoqueRoutes);
app.use('/api/v1/empresas/:empresa_id', ativosRoutes);

module.exports = app;