# Sistema de Contabilidade

Sistema acadêmico de contabilidade com backend em Node.js/Express e frontend em
HTML + Tailwind CSS.

## Estrutura

```
backend/    API REST (Express + PostgreSQL)
database/   schema.sql e seeds.sql
frontend/   telas estáticas
docs/       documentação de contratos e regras
```

## Como executar

### 1. Banco de dados

Crie um banco PostgreSQL chamado `contabilidade` e aplique o schema:

```bash
psql -U postgres -d contabilidade -f database/schema.sql
```

Opcional: carregue os dados de exemplo com `database/seeds.sql`.

Para bancos já existentes, aplique as migrações incrementais (sem reexecutar o
`schema.sql`, que recria as tabelas):

```bash
psql -U postgres -d contabilidade -f database/migrations/001_livros_contabeis.sql
```

### 2. Backend

```bash
cd backend
npm install
cp .env.example .env   # ajuste as credenciais do PostgreSQL
npm start
```

A API sobe em `http://localhost:3000/api/v1`.

### 3. Frontend

Sirva a pasta `frontend` com qualquer servidor estático, por exemplo:

```bash
npx serve frontend -l 5500
```

Depois abra `http://localhost:5500`.

## Demonstrações contábeis

A parte de relatórios cobre **Balanço Patrimonial**, **DRE** e **DFC** (método
direto):

- telas: `frontend/balanco-patrimonial.html`, `frontend/dre.html`,
  `frontend/dfc.html`
- API: `GET /api/v1/empresas/:id/relatorios/{balanco|dre|dfc}`
- testes: `cd backend && npm run test:relatorios`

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
- testes: `cd backend && npm run test:livros` (ou `npm test` para todos)
- regras e decisões: [`docs/relatorios/livros.md`](docs/relatorios/livros.md)

## Funcionalidades disponíveis

- Cadastro e seleção de empresas
- Plano de contas
- Lançamentos com partidas dobradas, numeração sequencial por empresa,
  idempotência e estorno auditado
- Livro Diário (filtros por período, histórico e número)
- Livro Razão (saldo anterior, movimentações e saldo final por conta)
- Balancete de Verificação (com alerta de equilíbrio)
- Balanço Patrimonial, DRE e DFC
