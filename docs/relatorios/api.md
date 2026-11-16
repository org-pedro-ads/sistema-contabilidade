# Contrato de API — Relatórios

Base: `http://localhost:3000/api/v1`

Todos os endpoints de **relatórios** são somente leitura (`GET`), não exigem
autenticação nesta versão e respondem em `application/json; charset=utf-8`.
A carga de saldos iniciais (seção 4) é a exceção de escrita.

## Convenções

| Item | Regra |
|---|---|
| `empresa_id` | Inteiro; precisa existir e não estar excluída (`deleted_at IS NULL`) |
| Datas | `YYYY-MM-DD` (data civil, sem fuso) |
| Valores monetários | Número JSON em reais, 2 casas decimais (ex.: `14000.00`) |
| Sinal | Receitas/entradas positivas; custos, despesas e saídas negativas |
| Períodos | `data_inicial` inclusiva e `data_final` inclusiva |
| Empresa inexistente | `404` |
| Parâmetro inválido | `400` |
| Falha interna | `500` (nunca expõe stack trace) |

Erros seguem o padrão já usado pelo restante da API:

```json
{ "error": "Mensagem legível para o usuário." }
```

---

## 1. Balanço Patrimonial

```
GET /empresas/:id/relatorios/balanco
```

### Query params

| Parâmetro | Obrigatório | Padrão | Descrição |
|---|---|---|---|
| `data` | não | data atual | Data de referência do saldo acumulado |

### Resposta 200

| Campo | Tipo | Descrição |
|---|---|---|
| `empresa_id` | number | Empresa consultada |
| `data_referencia` | string | Data usada no cálculo |
| `ativo.total` | number | Total do Ativo |
| `ativo.grupos[]` | array | Grupos por subtipo |
| `ativo.grupos[].subtipo` | string | Circulante, Realizável LP, Investimento, Imobilizado, Intangível, Outros |
| `ativo.grupos[].total` | number | Total do grupo |
| `ativo.grupos[].contas[]` | array | Contas com saldo diferente de zero |
| `ativo.grupos[].contas[].codigo` | string | Código do plano de contas |
| `ativo.grupos[].contas[].nome` | string | Nome da conta |
| `ativo.grupos[].contas[].saldo` | number | Saldo natural (redutoras podem ser negativas) |
| `passivo` | object | Mesma estrutura do Ativo, com grupos do Passivo |
| `patrimonio_liquido.total` | number | Total do PL, incluindo o resultado do exercício |
| `patrimonio_liquido.contas[]` | array | Contas do PL com saldo |
| `patrimonio_liquido.resultado_exercicio.valor` | number | Resultado acumulado calculado |
| `patrimonio_liquido.resultado_exercicio.origem` | string | Descrição da origem do cálculo |
| `totais.ativo` | number | Total do Ativo |
| `totais.passivo` | number | Total do Passivo |
| `totais.patrimonio_liquido` | number | Total do PL |
| `totais.passivo_mais_pl` | number | Passivo + PL |
| `totais.diferenca` | number | `ativo − (passivo + pl)` |
| `totais.fecha` | boolean | `true` quando a diferença é zero |
| `alertas[]` | array | Avisos e inconsistências |

### Regras

- Soma todos os lançamentos com `data <= data_referencia`.
- Inclui a carga de `SALDO_INICIAL`.
- O resultado do exercício é calculado e somado ao PL.
- Se `fecha = false`, o endpoint **não ajusta** nenhum valor; apenas devolve a
  diferença e um alerta de inconsistência.

Exemplo completo: [exemplos/balanco.json](exemplos/balanco.json).

---

## 2. DRE

```
GET /empresas/:id/relatorios/dre
```

### Query params

| Parâmetro | Obrigatório | Padrão | Descrição |
|---|---|---|---|
| `data_inicial` | não | primeiro dia do mês atual | Início do período |
| `data_final` | não | data atual | Fim do período |

`data_inicial` não pode ser posterior a `data_final` (HTTP 400).

### Resposta 200

| Campo | Tipo | Descrição |
|---|---|---|
| `empresa_id` | number | Empresa consultada |
| `periodo.data_inicial` | string | Início efetivo |
| `periodo.data_final` | string | Fim efetivo |
| `linhas[]` | array | Linhas na ordem de apresentação |
| `linhas[].chave` | string | Identificador estável da linha |
| `linhas[].descricao` | string | Texto para exibição |
| `linhas[].valor` | number | Valor assinado como deve ser apresentado |
| `linhas[].nivel` | number | `0` para totais, `1` para subtotais |
| `linhas[].tipo` | string | `subtotal` ou `total` |
| `linhas[].contas[]` | array | Contas que compõem o subtotal |
| `totais` | object | Todos os totais em campos estáveis |
| `alertas[]` | array | Contas fora do mapa e períodos sem movimento |

### Chaves de `linhas` e `totais`

```
receita_bruta, custos, lucro_bruto,
despesas_operacionais, resultado_operacional,
despesas_financeiras, receita_financeira,
outras_receitas, outras_despesas,
resultado_antes_irpj, irpj, resultado_liquido
```

### Regras

- Usa somente o movimento do período (regime de competência).
- Ignora `SALDO_INICIAL` e contas patrimoniais.
- Despesas e custos são devolvidos com sinal negativo.
- Conta de Receita/Despesa fora do mapa entra em `outras_receitas` ou
  `outras_despesas` e gera alerta do tipo `aviso`.

Exemplo completo: [exemplos/dre.json](exemplos/dre.json).

---

## 3. DFC (método direto)

```
GET /empresas/:id/relatorios/dfc
```

### Query params

| Parâmetro | Obrigatório | Padrão | Descrição |
|---|---|---|---|
| `data_inicial` | não | primeiro dia do mês atual | Início do período |
| `data_final` | não | data atual | Fim do período |
| `metodo` | não | `direto` | A v1 aceita apenas `direto` |

### Resposta 200

| Campo | Tipo | Descrição |
|---|---|---|
| `empresa_id` | number | Empresa consultada |
| `periodo` | object | Período efetivo |
| `metodo` | string | Sempre `direto` na v1 |
| `contas_caixa[]` | array | Códigos usados como caixa |
| `saldo_inicial_caixa` | number | Saldo antes do período |
| `fluxos.operacional` | object | `{ total, itens[] }` |
| `fluxos.investimento` | object | `{ total, itens[] }` |
| `fluxos.financiamento` | object | `{ total, itens[] }` |
| `fluxos.nao_classificado` | object | Só aparece se houver diferença não alocada |
| `fluxos.*.itens[].descricao` | string | Nome da conta de contrapartida |
| `fluxos.*.itens[].conta_codigo` | string | Código da contrapartida |
| `fluxos.*.itens[].conta_nome` | string | Nome da contrapartida |
| `fluxos.*.itens[].valor` | number | Valor assinado (entrada positiva, saída negativa) |
| `fluxos.*.itens[].natureza` | string | `entrada` ou `saida` |
| `fluxo_liquido` | number | Soma dos fluxos |
| `saldo_final_calculado` | number | `saldo_inicial_caixa + fluxo_liquido` |
| `saldo_final_contabil` | number | Saldo real das contas de caixa na data final |
| `conciliacao_ok` | boolean | `true` quando os dois saldos finais são iguais |
| `transferencias_internas` | number | Quantidade de lançamentos entre contas de caixa ignorados |
| `alertas[]` | array | Inconsistências e períodos sem movimento |

### Regras

- Contas de caixa: `1.0.1 Caixa` e `1.0.2 Bancos Conta Movimento`.
- Lançamento só com contas de caixa é **transferência interna** e não gera fluxo.
- Cada contrapartida é classificada pela regra de
  [mapa-contas.md](mapa-contas.md) e entra com o sinal inverso ao da partida.
- `SALDO_INICIAL` não é fluxo; entra no saldo inicial.
- Se `conciliacao_ok = false`, o endpoint devolve a diferença e um alerta, sem
  ajustar valores.

Exemplo completo: [exemplos/dfc.json](exemplos/dfc.json).

---

## 4. Saldos Iniciais

A carga de saldos iniciais é um lançamento com `tipo_origem = 'SALDO_INICIAL'`.
Existe no máximo uma carga ativa por empresa.

```
GET  /empresas/:id/lancamentos/saldos-iniciais
POST /empresas/:id/lancamentos/saldos-iniciais
PUT  /empresas/:id/lancamentos/saldos-iniciais
```

### Regras

- Aceita apenas contas **Ativo**, **Passivo** e **Patrimônio Líquido**.
- Receita, Despesa e Apuração do Resultado não podem compor a abertura (HTTP 400).
- A data-base deve ser **anterior ao primeiro lançamento** não-inicial da empresa
  (HTTP 409).
- O lançamento precisa ser equilibrado (`Σ débitos = Σ créditos`), com pelo menos
  um débito e um crédito.
- `POST` cria a carga e retorna `409` se já existir uma ativa.
- `PUT` cria ou atualiza a carga existente (upsert) e registra auditoria.
- `GET` devolve `existe`, a carga completa, a data-base sugerida e alertas.

### Corpo de `POST`/`PUT`

```json
{
  "data": "2026-01-01",
  "linhas": [
    { "conta_id": 1, "tipo": "D", "valor": 5000.00 },
    { "conta_id": 24, "tipo": "C", "valor": 5000.00 }
  ]
}
```

### Resposta de `GET`

```json
{
  "existe": true,
  "lancamento": {
    "id": 1,
    "numero": 1,
    "data": "2026-01-01",
    "historico": "Carga de Saldos Iniciais em 2026-01-01",
    "tipo_origem": "SALDO_INICIAL",
    "linhas": [],
    "totais": { "debitos": 5000.00, "creditos": 5000.00, "equilibrado": true }
  },
  "pode_editar": true,
  "data_base_sugerida": "2026-01-01",
  "primeira_movimentacao": "2026-01-02",
  "alertas": []
}
```

Quando não existe carga, `existe` é `false` e `lancamento` é omitido.

---

## 5. Contrato de dados (pré-condições)

Os relatórios assumem que os outros módulos garantem:

1. Todo lançamento é balanceado (`Σ débitos = Σ créditos`), regra já validada em
   `processarLancamento`.
2. `plano_contas.tipo` pertence ao conjunto:
   `Ativo`, `Passivo`, `Patrimônio Líquido`, `Despesa`, `Receita`,
   `Apuração do Resultado`.
3. Existe no máximo uma carga `SALDO_INICIAL` ativa por empresa.
4. Exclusões são lógicas (`deleted_at`), nunca `DELETE`.
5. Contas com movimento não são apagadas; no máximo desativadas (`ativo = false`).

## 6. Invariantes que quem integra pode verificar

| Invariante | Onde |
|---|---|
| `ativo = passivo + patrimonio_liquido` | `totais.fecha === true` |
| `saldo_final_calculado = saldo_final_contabil` | `conciliacao_ok === true` |
| `saldo_final_contabil` = Caixa+Bancos no Balanço | comparar DFC com BP na `data_final` |
| `resultado_liquido` da DRE = resultado do período no PL | comparar DRE com a variação do resultado no BP |

## 7. Códigos de erro

| HTTP | Situação | Corpo |
|---|---|---|
| 400 | Data em formato inválido | `{ "error": "Parâmetro \"data\" inválido..." }` |
| 400 | `data_inicial > data_final` | `{ "error": "A data inicial não pode ser posterior..." }` |
| 400 | Método da DFC diferente de `direto` | `{ "error": "Método inválido..." }` |
| 404 | Empresa não encontrada/excluída | `{ "error": "Empresa não encontrada." }` |
| 500 | Erro interno | `{ "error": "Erro interno ao gerar ..." }` |

## 8. Exemplos de chamada

```bash
curl "http://localhost:3000/api/v1/empresas/1/relatorios/balanco?data=2026-01-31"
curl "http://localhost:3000/api/v1/empresas/1/relatorios/dre?data_inicial=2026-01-01&data_final=2026-01-31"
curl "http://localhost:3000/api/v1/empresas/1/relatorios/dfc?data_inicial=2026-01-01&data_final=2026-01-31"
```
