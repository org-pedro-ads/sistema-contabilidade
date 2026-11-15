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

## Funcionalidades disponíveis

- Cadastro e seleção de empresas
- Plano de contas
- Livro Diário
- Balanço Patrimonial, DRE e DFC
