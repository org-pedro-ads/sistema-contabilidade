require('./env');

const { Pool } = require('pg');

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error(
    'DATABASE_URL não definida. Crie um .env na raiz do projeto ou em backend/ com a connection string do PostgreSQL.'
  );
  process.exit(1);
}

// Bancos remotos (ex.: Supabase) exigem SSL; conexões locais normalmente não.
const isLocalHost = /@(localhost|127\.0\.0\.1|\[::1\])(?::|\/)/i.test(connectionString);
const sslDisabled = process.env.DB_SSL === 'false' || /sslmode=disable/i.test(connectionString);
const sslRequired =
  process.env.DB_SSL === 'true' ||
  /sslmode=(require|verify-ca|verify-full)/i.test(connectionString) ||
  !isLocalHost;

const pool = new Pool({
  connectionString,
  ssl: sslDisabled ? false : sslRequired ? { rejectUnauthorized: false } : false,
  max: Number(process.env.DB_POOL_MAX) || 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on('connect', () => {
  console.log('Conectado ao banco de dados PostgreSQL com sucesso!');
});

pool.on('error', (err) => {
  console.error('Erro inesperado no cliente PostgreSQL inativo:', err.message);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool
};
