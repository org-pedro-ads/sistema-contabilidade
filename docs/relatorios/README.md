# Relatórios contábeis — Balanço Patrimonial, DRE e DFC

Documentação de contrato da parte de **demonstrativos contábeis** do sistema.
Este diretório é a fonte de verdade para quem for integrar, manter ou evoluir os
relatórios depois.

- **Versão do contrato:** v1
- **Método da DFC:** direto
- **Fonte de dados:** `lancamentos`, `lancamento_linhas` e `plano_contas`
- **Endpoints:** `GET /api/v1/empresas/:id/relatorios/{balanco|dre|dfc}`

## 1. O que cada relatório responde

| Relatório | Pergunta | Recorte |
|---|---|---|
| **Balanço Patrimonial (BP)** | Qual é a posição patrimonial da empresa? | Data de referência (saldo acumulado) |
| **DRE** | A empresa deu lucro ou prejuízo? | Período (movimento) |
| **DFC** | Quanto de caixa entrou e saiu, e por quê? | Período (movimento de caixa) |

### O que é a DFC

A **Demonstração do Fluxo de Caixa** evidencia as entradas e saídas de caixa e
equivalentes, classificadas em três atividades:

- **Operacional:** recebimentos de clientes, pagamentos a fornecedores, salários,
  aluguel, impostos.
- **Investimento:** compra ou venda de imobilizado, intangível, participações e
  outros ativos de longo prazo.
- **Financiamento:** aporte de capital, empréstimos, amortizações e distribuição
  de lucros.

A DFC fecha com a seguinte igualdade:

```
saldo inicial de caixa
+ fluxo operacional
+ fluxo de investimento
+ fluxo de financiamento
= saldo final de caixa
```

O saldo final **precisa ser igual** ao saldo das contas de caixa no Balanço
Patrimonial na mesma data. Essa é a principal amarração entre os relatórios.

## 2. Como os relatórios se conectam

```
LANÇAMENTOS (partidas dobradas)
        │
        ├── saldo acumulado até a data ──────► BALANÇO PATRIMONIAL
        │                                       Ativo = Passivo + PL
        │
        ├── movimento do período ─────────────► DRE
        │   (receitas − despesas)                Resultado Líquido
        │                                             │
        │                                             └──► compõe o PL do Balanço
        │                                                  (resultado do exercício)
        │
        └── movimento das contas de caixa ─────► DFC
            saldo inicial + fluxos = saldo final ──► confere com o Caixa do Balanço
```

### Livros contábeis

O **Livro Diário**, o **Livro Razão** e o **Balancete de Verificação** usam
exatamente as mesmas tabelas e regras de partidas dobradas descritas acima:

- **Diário:** lançamentos em ordem cronológica, com totais de débito/crédito.
- **Razão:** saldo anterior + movimentos + saldo progressivo por conta.
- **Balancete:** consolidação de saldo anterior, movimento e saldo atual em
  colunas devedoras/credoras, com alerta de divergência.

Contrato completo em [livros.md](livros.md).

## 3. Regras contábeis aplicadas

### Saldo das contas

- Conta de natureza **D** (devedora): `saldo = débitos − créditos`
- Conta de natureza **C** (credora): `saldo = créditos − débitos`

Exemplo: `Depreciação Acumulada` é uma conta de natureza `C` dentro do Ativo;
por isso aparece com saldo negativo e reduz o grupo no Balanço.

### Períodos

- **Balanço:** soma tudo até a `data` de referência, inclusive.
- **DRE:** considera apenas o movimento entre `data_inicial` e `data_final`.
- **DFC:** considera o movimento de caixa no período e calcula o saldo inicial
  com tudo o que aconteceu **antes** de `data_inicial`.

### Saldos iniciais

A carga inicial é um lançamento com `tipo_origem = 'SALDO_INICIAL'` (já previsto
no backend). Regras:

- entra no Balanço e no saldo inicial da DFC;
- **não** entra como receita/despesa na DRE;
- **não** é fluxo de caixa;
- deve existir no máximo um por empresa (regra já aplicada em
  `registrarSaldosIniciais`);
- deve estar datado antes do período analisado (a DFC também aceita uma carga
  datada dentro do período, tratando-a como saldo inicial).

### Resultado do exercício

A v1 **calcula automaticamente** o resultado acumulado:

```
resultado = receitas − despesas + saldo de Apuração do Resultado
```

Esse valor é apresentado no Patrimônio Líquido do Balanço como
`resultado_exercicio`. Se existir lançamento de encerramento, as contas de
receita/despesa ficam zeradas e o saldo migra para a conta de Apuração/Lucros,
sem dupla contagem.

### Contas inativas e excluídas

- Contas **desativadas** (`ativo = false`) continuam aparecendo se tiverem saldo
  ou movimento, pois o histórico não pode desaparecer.
- Contas com `deleted_at` preenchido são ignoradas em todos os relatórios.

### Dinheiro e arredondamento

- Cálculos são feitos em **centavos inteiros**.
- A API devolve **números em reais** com 2 casas decimais (não strings).
- Datas são strings `YYYY-MM-DD`, sem conversão de fuso horário.

## 4. Decisões da v1

| Decisão | Escolha |
|---|---|
| Método da DFC | Direto |
| Resultado no Balanço | Calculado automaticamente |
| Classificação da DFC | Por código e conta de contrapartida, sem alterar o schema |
| Contas de caixa | `1.0.1 Caixa` e `1.0.2 Bancos Conta Movimento` |
| Documentação | Markdown + OpenAPI |
| Período padrão nas telas | Mês atual (DRE/DFC) e hoje (Balanço) |

## 5. Fora do escopo da v1

- Encerramento contábil automático do exercício.
- Depreciação e ajustes automáticos.
- DFC pelo método indireto.
- Exportação em PDF (a impressão do navegador funciona).
- Comparativo com períodos anteriores.
- Notas explicativas.

## 6. Estrutura do código

```
backend/src/services/relatorios/
├── constantes.js   # contas de caixa, grupos do BP, mapas da DRE e da DFC
├── saldos.js       # consultas de saldo acumulado, movimento e caixa
├── balanco.js      # montagem do Balanço Patrimonial
├── dre.js          # montagem da DRE
└── dfc.js          # montagem da DFC (método direto)

backend/src/controllers/relatorioController.js  # validação HTTP + handlers
backend/src/routes/relatorioRoutes.js           # rotas
backend/tests/relatorios.test.js                # testes das regras
frontend/balanco-patrimonial.html               # tela do Balanço
frontend/dre.html                               # tela da DRE
frontend/dfc.html                               # tela da DFC
```

As funções `montarBalanco`, `montarDre` e `calcularFluxos` são puras: recebem
dados já consultados e devolvem o relatório. Isso permite testar as regras sem
banco e reutilizar a mesma lógica em outros pontos do sistema.

## 7. Como executar e testar

```powershell
cd backend
npm install
npm run test:relatorios
npm start
```

Com o servidor no ar:

```powershell
Invoke-RestMethod "http://localhost:3000/api/v1/empresas/1/relatorios/balanco?data=2026-01-31"
Invoke-RestMethod "http://localhost:3000/api/v1/empresas/1/relatorios/dre?data_inicial=2026-01-01&data_final=2026-01-31"
Invoke-RestMethod "http://localhost:3000/api/v1/empresas/1/relatorios/dfc?data_inicial=2026-01-01&data_final=2026-01-31"
```

## 8. Documentos relacionados

- [api.md](api.md) — contrato dos endpoints, erros e exemplos.
- [livros.md](livros.md) — Diário, Razão e Balancete (regras e endpoints).
- [openapi.yaml](openapi.yaml) — contrato formal OpenAPI 3.0.3.
- [mapa-contas.md](mapa-contas.md) — de/para de contas para cada relatório.
- [casos-teste.md](casos-teste.md) — cenário de referência com valores esperados.
- [exemplos/](exemplos/) — respostas reais em JSON.
