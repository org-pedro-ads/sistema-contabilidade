# Sistema de Contabilidade

Sistema acadêmico de contabilidade com backend em Node.js/Express e frontend em
HTML + CSS próprio.

## Estrutura

```
package.json   raiz: npm workspaces e scripts do projeto
backend/       API REST (Express + PostgreSQL)
  src/         app, rotas, controllers e services
  scripts/     utilitários (ex.: checagem de conexão)
  tests/       testes com node:test
frontend/      telas estáticas (HTML + CSS próprio)
database/      schema.sql, seeds.sql e migrations/
docs/          documentação de contratos e regras
```

## Como executar

### 1. Instalação

Na raiz do projeto:

```bash
npm install
```

O npm instala o backend (workspace `backend/`) e as ferramentas de
desenvolvimento em um único `node_modules`/`package-lock.json`.

### 2. Banco de dados

Crie um banco PostgreSQL chamado `contabilidade` e aplique o schema:

```bash
psql -U postgres -d contabilidade -f database/schema.sql
```

Opcional: carregue os dados de exemplo com `database/seeds.sql`.

Para bancos já existentes, aplique as migrações incrementais (sem reexecutar o
`schema.sql`, que recria as tabelas):

```bash
psql -U postgres -d contabilidade -f database/migrations/001_livros_contabeis.sql
psql -U postgres -d contabilidade -f database/migrations/002_saldos_iniciais.sql
psql -U postgres -d contabilidade -f database/migrations/003_ativos.sql
psql -U postgres -d contabilidade -f database/migrations/004_auth.sql
psql -U postgres -d contabilidade -f database/migrations/005_estoque_colunas.sql
psql -U postgres -d contabilidade -f database/migrations/006_ativos_aquisicao.sql
```

### 3. Configuração

```bash
cp backend/.env.example backend/.env   # ajuste as credenciais
```

O backend procura o `.env` em `backend/.env` ou na raiz do projeto (`.env`).

### 4. Backend

```bash
npm run dev    # com nodemon
# ou
npm start
```

A API sobe em `http://localhost:3000/api/v1`. O mesmo servidor também entrega o
frontend em `http://localhost:3000`.

### 5. Frontend

O frontend é composto por arquivos estáticos e pode ser servido de duas formas:

- pelo proprio backend: abra `http://localhost:3000`;
- separadamente: `npm run frontend` e acesse `http://localhost:5500`.

As telas usam `Auth.apiBase()` (definido em `frontend/js/auth.js`) para montar a
URL da API: em produção, a base é a mesma origem que serve o frontend; ao rodar
o frontend separadamente em `localhost:5500`, a API é apontada para
`http://localhost:3000/api/v1`.

## Acesso e autenticação

A entrada do sistema é o `frontend/index.html`, com login e criação de conta.
Ao criar a conta, o usuário informa também a primeira empresa; o cadastro cria
o usuário, a empresa, o vínculo como `owner` e o plano de contas padrão em uma
única transação.

Depois do login, o usuário é levado ao `frontend/dashboard.html`, com a empresa
ativa, indicadores do mês (lançamentos, resultado, caixa/bancos e balancete) e
atalhos para os módulos. A troca e o cadastro de outras empresas ficam em
`frontend/empresas.html`.

- Autenticação via JWT (`Authorization: Bearer <token>`), armazenado no
  `localStorage` do navegador.
- Todas as rotas `/api/v1/empresas...` exigem sessão e validam se o usuário tem
  vínculo com a empresa acessada.
- API: `POST /api/v1/auth/registro`, `POST /api/v1/auth/login`,
  `GET /api/v1/auth/me` e `POST /api/v1/auth/logout`.
- Variáveis obrigatórias em produção: `JWT_SECRET` e `JWT_EXPIRA` (opcional).

Empresas criadas antes da migração `004_auth.sql` ficam sem vínculo e não
aparecem para nenhum usuário. Para atribuí-las ao primeiro usuário cadastrado:

```sql
INSERT INTO empresa_usuarios (usuario_id, empresa_id, papel)
SELECT 1, id, 'owner' FROM empresas WHERE deleted_at IS NULL
ON CONFLICT DO NOTHING;
```

## Scripts

Executados a partir da raiz:

| Script | Descricao |
|---|---|
| `npm run dev` | backend com recarga automática |
| `npm start` | backend em modo normal |
| `npm test` | todos os testes |
| `npm run test:relatorios` | testes dos demonstrativos |
| `npm run test:livros` | testes dos livros contábeis |
| `npm run db:check` | testa a conexão com o banco |
| `npm run frontend` | servidor estático do frontend |

## Demonstrações contábeis

A parte de relatórios cobre **Balanço Patrimonial**, **DRE** e **DFC** (método
direto):

- telas: `frontend/balanco-patrimonial.html`, `frontend/dre.html`,
  `frontend/dfc.html`
- API: `GET /api/v1/empresas/:id/relatorios/{balanco|dre|dfc}`
- testes: `npm run test:relatorios`

O contrato completo, as regras de classificação de contas e o cenário de
referência estão em [`docs/relatorios/`](docs/relatorios/README.md).

## Livros contábeis

Os três livros usam a mesma fonte de dados dos demonstrativos (`lancamentos` +
`lancamento_linhas`) e são somente leitura: nenhuma movimentação é armazenada
em duplicidade.

- telas: `frontend/livro-diario.html`, `frontend/livro-razao.html` e
  `frontend/balancete.html`
- API:
  - `GET /api/v1/empresas/:id/relatorios/diario`
  - `GET /api/v1/empresas/:id/relatorios/razao?conta_id=...`
  - `GET /api/v1/empresas/:id/relatorios/balancete`
  - `POST /api/v1/empresas/:id/lancamentos/:lancamentoId/estornar`
- testes: `npm run test:livros` (ou `npm test` para todos)
- regras e decisões: [`docs/relatorios/livros.md`](docs/relatorios/livros.md)

## Saldos iniciais

A tela `frontend/saldos-iniciais.html` registra a posição patrimonial de abertura
da empresa:

- inclui e edita cada conta em um formulário modal, sem transformar a tabela em linhas de digitação;
- preenche débitos e créditos com totais e situação em tempo real;
- bloqueia o salvamento enquanto débitos e créditos não forem iguais;
- permite aplicar a diferença em Lucros/Prejuízos Acumulados;
- grava um único lançamento `SALDO_INICIAL` por empresa e permite editá-lo depois.

API: `GET|POST|PUT /api/v1/empresas/:id/lancamentos/saldos-iniciais`.

## Produtos e ativos

- `frontend/produtos.html`: catálogo de produtos da empresa. Usa os mesmos
  endpoints do estoque (`/produtos`), mostra a posição atual e encaminha as
  movimentações para o Controle de Estoque.
- `frontend/ativos.html`: cadastro de bens do Ativo Imobilizado com data e valor
  de aquisição, valor residual, vida útil, contas contábeis vinculadas e
  depreciação linear.
- API de ativos: `GET|POST /api/v1/empresas/:id/ativos`,
  `PUT /api/v1/empresas/:id/ativos/:ativoId`,
  `PATCH /api/v1/empresas/:id/ativos/:ativoId/toggle-ativo`,
  `GET /api/v1/empresas/:id/ativos/:ativoId/depreciacoes` e
  `POST /api/v1/empresas/:id/ativos/:ativoId/depreciar`.
- O cadastro de um ativo gera automaticamente o lançamento `AQUISICAO_ATIVO`
  (débito na conta do bem e crédito na conta de contrapartida informada:
  Caixa/Bancos, Fornecedores ou Capital Social).
- A depreciação contabilizada gera um lançamento `DEPRECIACAO` no Livro Diário
  (débito na despesa e crédito na depreciação acumulada), refletindo nos
  demonstrativos.

## Funcionalidades disponíveis

- Cadastro de usuário, login e gestão de empresas por usuário
- Dashboard inicial com indicadores e atalhos
- Plano de contas
- Cadastro de produtos integrado ao controle de estoque
- Cadastro de ativos com depreciação contabilizada
- Saldos iniciais com conferência de equilíbrio e edição auditada
- Lançamentos com partidas dobradas, numeração sequencial por empresa,
  idempotência, edição, estorno auditado e exclusão lógica pela própria tela
- Livro Diário (filtros por período, histórico e número)
- Livro Razão (saldo anterior, movimentações e saldo final por conta)
- Balancete de Verificação (com alerta de equilíbrio)
- Balanço Patrimonial, DRE e DFC

## Implantação no Render

O `render.yaml` na raiz descreve a implantação. É um **único** Web Service: o
Express já serve a pasta `frontend/` como conteúdo estático e o frontend
descobre a API pela própria origem (`apiBase()` em `frontend/js/auth.js`), então
não existe URL de API para configurar.

O banco fica no Supabase, fora do Render.

1. **Supabase**: crie o projeto e carregue o schema uma vez:

   ```bash
   psql "$DATABASE_URL" -f database/schema.sql
   psql "$DATABASE_URL" -f database/seeds.sql   # opcional, dados de exemplo
   ```

   Sem `psql` à mão, cole o conteúdo dos arquivos no SQL Editor do Supabase.

2. **Render**: `New > Blueprint` e aponte para este repositório. O Render lê o
   `render.yaml` e pede o valor de `DATABASE_URL`, que está como `sync: false`
   justamente para a connection string não ficar versionada. Use a string do
   *pooler* (porta `6543`), porque o plano free do Supabase limita conexões
   diretas. O `JWT_SECRET` é gerado pelo próprio Render.

3. Confira a saúde em `https://<seu-servico>.onrender.com/api/v1/health`, que
   responde com a hora do banco quando a conexão está de pé.

O SSL é ligado sozinho para host remoto em `backend/src/config/db.js`, então não
precisa definir `DB_SSL`. No plano free o serviço hiberna sem tráfego, e a
primeira requisição depois de um tempo parado demora alguns segundos.
