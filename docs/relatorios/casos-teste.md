# Casos de teste dos relatórios

Cenário de referência para validar a integração entre Balanço, DRE e DFC.
Serve tanto para teste manual quanto para revisão de quem for mexer no código.

## 1. Cenário

Empresa com plano de contas padrão e os lançamentos abaixo.

| Data | Histórico | Partidas | Valor |
|---|---|---|---|
| 01/01/2026 | Carga de saldos iniciais (`SALDO_INICIAL`) | D Caixa `1.0.1` / C Capital Social `4.0.1` | 10.000,00 |
| 02/01/2026 | Compra de móveis à vista | D Móveis e Utensílios `2.2.3` / C Caixa `1.0.1` | 3.000,00 |
| 10/01/2026 | Venda à vista | D Caixa `1.0.1` / C Receita de Vendas `6.0.1` | 5.000,00 |
| 15/01/2026 | Aluguel pago | D Despesa com Aluguel `5.1.2` / C Caixa `1.0.1` | 1.000,00 |

## 2. Resultados esperados

### Balanço em 31/01/2026

| Grupo | Conta | Saldo |
|---|---|---|
| Ativo Circulante | Caixa `1.0.1` | 11.000,00 |
| Ativo Imobilizado | Móveis e Utensílios `2.2.3` | 3.000,00 |
| **Ativo Total** | | **14.000,00** |
| Passivo Total | | 0,00 |
| PL — Capital Social `4.0.1` | | 10.000,00 |
| PL — Resultado do Exercício | | 4.000,00 |
| **PL Total** | | **14.000,00** |

Invariantes:

- `ativo = 14.000,00`
- `passivo_mais_pl = 14.000,00`
- `diferenca = 0,00`
- `fecha = true`

### DRE de 01/01 a 31/01/2026

| Linha | Valor |
|---|---|
| Receita Bruta | 5.000,00 |
| (−) Custos | 0,00 |
| = Lucro Bruto | 5.000,00 |
| (−) Despesas Operacionais | −1.000,00 |
| = Resultado Operacional | 4.000,00 |
| (−) Despesas Financeiras | 0,00 |
| (+) Receitas Financeiras | 0,00 |
| = Resultado antes do IRPJ | 4.000,00 |
| (−) IRPJ e CSLL | 0,00 |
| **= Resultado Líquido** | **4.000,00** |

Invariantes:

- a carga de saldo inicial **não** aparece como receita;
- `resultado_liquido = 4.000,00`.

### DFC de 01/01 a 31/01/2026 (método direto)

| Bloco | Valor |
|---|---|
| Saldo inicial de caixa | 10.000,00 |
| Fluxo operacional (venda 5.000 − aluguel 1.000) | +4.000,00 |
| Fluxo de investimento (móveis) | −3.000,00 |
| Fluxo de financiamento | 0,00 |
| **Fluxo líquido** | **+1.000,00** |
| **Saldo final calculado** | **11.000,00** |
| **Saldo final contábil (Caixa + Bancos)** | **11.000,00** |
| `conciliacao_ok` | `true` |

Invariantes:

- `saldo_final_calculado = saldo_final_contabil = 11.000,00`;
- o saldo final da DFC é igual ao Caixa do Balanço em 31/01;
- o resultado líquido da DRE (4.000,00) é o mesmo valor do
  `resultado_exercicio` no PL do Balanço.

## 3. Teste automatizado

```powershell
cd backend
npm run test:relatorios
```

Saída esperada: **3 testes passando** (`pass 3`, `fail 0`).

Os testes usam funções puras e não precisam de banco:

```
✔ Balanço fecha e apresenta resultado calculado no PL
✔ DRE calcula o resultado líquido e ignora contas patrimoniais
✔ DFC direta classifica operacional/investimento e ignora transferência interna
```

## 4. Teste manual via API

1. Crie uma empresa temporária, copie o plano padrão e insira os quatro
   lançamentos do cenário.
2. Consulte:

```powershell
$base = "http://localhost:3000/api/v1/empresas/<ID>/relatorios"

Invoke-RestMethod "$base/balanco?data=2026-01-31"
Invoke-RestMethod "$base/dre?data_inicial=2026-01-01&data_final=2026-01-31"
Invoke-RestMethod "$base/dfc?data_inicial=2026-01-01&data_final=2026-01-31"
```

3. Confira os valores da seção 2 e as invariantes da seção 5.

## 5. Checklist de aceite

- [ ] Balanço fecha (`fecha = true`) no cenário.
- [ ] Resultado do exercício no PL é 4.000,00.
- [ ] DRE mostra receita 5.000,00, despesa −1.000,00 e resultado 4.000,00.
- [ ] DFC mostra saldo inicial 10.000,00, operacional +4.000,00,
      investimento −3.000,00 e saldo final 11.000,00.
- [ ] DFC concilia (`conciliacao_ok = true`).
- [ ] Carga `SALDO_INICIAL` não aparece como fluxo nem como receita.
- [ ] Transferência entre Caixa e Banco não altera o fluxo líquido.
- [ ] Relatório de empresa sem lançamentos retorna zeros com alerta `info`,
      sem erro 500.
- [ ] Data inválida retorna 400; empresa inexistente retorna 404.
- [ ] As três telas abrem com empresa ativa, filtram e exibem os mesmos números
      da API.

## 6. Cenários extras recomendados para evolução

| Cenário | O que valida |
|---|---|
| Empréstimo bancário recebido | Classificação em financiamento |
| Compra de imobilizado a prazo | Investimento sem saída de caixa no ato |
| Venda com recebimento parcial | Fluxo operacional pelo valor efetivamente recebido |
| Encerramento do resultado | Ausência de dupla contagem no PL |
| Conta de receita personalizada | Fallback para “Outras Receitas” + alerta |
| Conta desativada com saldo | Presença no Balanço |
| Lançamento entre Caixa e Banco | `transferencias_internas` incrementa e fluxo não muda |
