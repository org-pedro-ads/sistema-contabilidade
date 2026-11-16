const db = require('../src/config/db');

(async () => {
  try {
    const now = await db.query('SELECT NOW() AS agora');
    console.log('OK conexao:', now.rows[0].agora);

    const empresas = await db.query('SELECT id, nome FROM empresas WHERE deleted_at IS NULL ORDER BY id');
    console.log('Empresas:', empresas.rows);
  } catch (err) {
    console.error('FALHA:', err.message);
    process.exitCode = 1;
  } finally {
    await db.pool.end();
  }
})();
