# Livros contábeis — Diário, Razão e Balancete

Documentação dos três livros da v1. Todos derivam da mesma fonte de dados:
`lancamentos` (cabeçalho) + `lancamento_linhas` (partidas dobradas). Não há
tabela de movimentação paralela.

- **Versão:** v1
- **Empresa:** todas as consultas são isoladas por `empresa_id`
- **Moeda:** `NUMERIC(15,2)` no banco; cálculos em centavos inteiros no backend
- **Datas:** strings `YYYY-MM-DD`, sem conversão de fuso

## 1. Endpoints

### Livro Diário

```
GET /api/v1/empresas/:id/relatorios/diario
```

Filtros opcionais (combináveis):

| Parâmetro | Descrição |
|---|---|
| `data` | data exata (`YYYY-MM-DD`) |
| `data_inicial` | início do período (inclusive) |
| `data_final` | fim do período (inclusive) |
| `historico` | busca parcial, sem diferenciar maiúsculas (`ILIKE`) |
| `numero` | número sequencial do lançamento na empresa |

Resposta: lançamentos em ordem cronológica (`data`, `numero`), com linhas,
totais por lançamento e totais gerais (`debitos`, `creditos`, `equilibrado`,
`diferenca`).

### Livro Razão

```
GET /api/v1/empresas/:id/relatorios/razao?conta_id=...&data_inicial=...&data_final=...
```

- `conta_id` é obrigatório e deve pertencer à empresa.
- Sem datas, usa o mês atual.
- Resposta: conta, saldo anterior, movimentos do período em ordem cronológica
  com saldo acumulado e natureza, totais de débito/crédito e saldo final.

### Balancete de Verificação

```
GET /api/v1/empresas/:id/relatorios/balancete?data_inicial=...&data_final=...
```

- Sem datas, usa o mês atual.
- Resposta: uma linha por conta com saldo anterior, movimento do período e saldo
  atual, cada qual separado em colunas devedora/credora.
- `equilibrado` e `alertas` indicam divergências.

### Estorno

```
POST /api/v1/empresas/:id/lancamentos/:lancamentoId/estornar
Body opcional: { "data": "YYYY-MM-DD" }
```

Cria um lançamento contrário com `tipo_origem = 'ESTORNO'` e
`lancamento_origem_id` apontando para o original. O original permanece no
Diário. É permitido apenas um estorno ativo por lançamento; estornos não podem
ser editados nem estornados.

## 2. Regras contábeis

- Todo lançamento exige ao menos um débito e um crédito, com totais iguais em
  centavos. Valores devem ser maiores que zero e ter no máximo duas casas.
- O número do lançamento é sequencial **por empresa**, definido dentro da mesma
  transação que grava as partidas.
- A `chave_idempotencia` (opcional, enviada pelo cliente) evita duplicidade por
  duplo clique/reenvio. Chaves repetidas devolvem o lançamento existente com
  HTTP 200.
- Natureza do saldo: `liquido = débitos − créditos`; positivo é devedor,
  negativo é credor. Contas contra-natureza aparecem no lado oposto.
- O saldo natural é calculado pela natureza cadastrada:
  - natureza `D`: `saldo = débitos − créditos`;
  - natureza `C`: `saldo = créditos − débitos`.
- Contas com saldo anterior e sem movimento continuam no Balancete.
- Os relatórios ignoram lançamentos com `deleted_at` preenchido; correções e
  estornos se refletem automaticamente.

## 3. Decisões da v1

| Decisão | Escolha |
|---|---|
| Numeração | `numero` sequencial por empresa, `UNIQUE (empresa_id, numero)` |
| Duplicidade | Chave de idempotência, não bloqueio por conteúdo |
| Correção | Estorno auditado; edição de estorno bloqueada |
| Período contábil | Intervalo de datas (sem tabela de período) |
| Saldo anterior | Tudo com `data < data_inicial`; `SALDO_INICIAL` dentro do período é movimento |
| Balancete | Três verificações: saldo anterior D=C, movimento D=C, saldo atual D=C |
| Precisão | Centavos inteiros no backend; reais com 2 casas na API |
| PDF | Impressão do navegador (`window.print()`), sem biblioteca extra |

## 4. Estrutura do código

```
backend/src/services/relatorios/
├── diario.js      # agrupamento e totais do Diário
├── razao.js       # saldo anterior, movimento e saldo progressivo
├── balancete.js   # consolidação D/C e verificações de equilíbrio
└── saldos.js      # conversão monetária e consultas reaproveitadas

backend/src/services/lancamentos/validacao.js  # partidas dobradas em centavos
backend/src/utils/datas.js                     # datas civis YYYY-MM-DD
backend/tests/livros.test.js                   # testes das regras
frontend/livro-diario.html                     # tela do Diário
frontend/livro-razao.html                      # tela do Razão
frontend/balancete.html                        # tela do Balancete
```

As funções `montarDiario`, `montarRazao` e `montarBalancete` são puras: recebem
dados já consultados e devolvem o relatório, permitindo testar sem banco.

## 5. Migração e testes

Banco existente:

```bash
psql -U postgres -d contabilidade -f database/migrations/001_livros_contabeis.sql
```

Testes:

```bash
cd backend
npm run test:livros
npm test
```

Cenários cobertos: lançamento simples, lançamento composto, desequilíbrio,
valores zerados/negativos, conta devedora, conta credora, movimentações mistas,
saldo anterior, balancete equilibrado, conta sem movimento com saldo anterior,
balancete divergente e agrupamento do Diário.
