const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Procura o .env em backend/.env ou na raiz do projeto, independente da pasta de execução.
const candidates = [
  path.join(__dirname, '..', '..', '.env'), // backend/.env
  path.join(__dirname, '..', '..', '..', '.env') // raiz do projeto/.env
];

const envFile = candidates.find((file) => fs.existsSync(file));

if (envFile) {
  dotenv.config({ path: envFile });
}
