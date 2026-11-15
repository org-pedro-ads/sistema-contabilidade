# Mapa de contas → relatórios

Este documento define exatamente como cada conta do plano de contas é
classificada nos três relatórios. Se uma conta nova for criada, ela deve ser
encaixada em uma das regras abaixo.

## 1. Contas de caixa (DFC)

| Código | Nome | Uso |
|---|---|---|
| `1.0.1` | Caixa | Equivalente de caixa |
| `1.0.2` | Bancos Conta Movimento | Equivalente de caixa |

A lista fica em `backend/src/services/relatorios/constantes.js`
(`CONTAS_CAIXA`). Para incluir outra conta, altere a lista **e** documente aqui.
Contas de caixa só entram na DFC; no Balanço seguem a regra normal do Ativo.

## 2. Balanço Patrimonial

### Ativo — agrupamento por `subtipo`

| `subtipo` no cadastro | Grupo no relatório |
|---|---|
| `Circulante` | Circulante |
| `Ativo Realizável a Longo Prazo` | Ativo Realizável a Longo Prazo |
| `Ativo Investimento` | Ativo Investimento |
| `Ativo Imobilizado` | Ativo Imobilizado |
| `Ativo Intangível` | Ativo Intangível |
| vazio ou desconhecido | Outros |

### Passivo — agrupamento por `subtipo`

| `subtipo` no cadastro | Grupo no relatório |
|---|---|
| `Passivo Circulante` ou `Circulante` | Passivo Circulante |
| `Passivo Não Circulante` ou `Não Circulante` | Passivo Não Circulante |
| vazio ou desconhecido | Outros |

### Patrimônio Líquido

- Todas as contas com `tipo = 'Patrimônio Líquido'` entram pelo saldo natural.
- O **resultado do exercício** é uma linha calculada, não uma conta:
  `receitas − despesas + apuração do resultado`.
- Contas de `Apuração do Resultado` não aparecem como conta; seu saldo é somado
  ao resultado.

### Regras de apresentação

- Contas com saldo zero não são exibidas.
- Contas desativadas com saldo continuam sendo exibidas.
- Contas com `deleted_at` são ignoradas.
- Grupos sem contas não são exibidos.

## 3. DRE

### Mapa explícito (contas do plano padrão)

| Linha da DRE | Contas |
|---|---|
| Receita Bruta | `6.0.1` Receita de Vendas, `6.0.2` Receita de Serviços |
| (−) Custos | `5.0.1` CMV, `5.0.2` CPV, `5.0.3` CSP |
| (−) Despesas Operacionais | `5.1.1` Salários, `5.1.2` Aluguel, `5.1.3` Energia, `5.1.5` Material de Escritório, `5.2.1` Depreciação |
| (−) Despesas Financeiras | `5.1.4` Despesa Financeira |
| (+) Receitas Financeiras | `6.0.3` Receita Financeira |
| (−) IRPJ e CSLL | `5.3.0` Despesa com IRPJ |

### Fallback para contas novas

| `tipo` da conta | Linha |
|---|---|
| `Receita` não mapeada | Outras Receitas (com alerta `aviso`) |
| `Despesa` não mapeada | Outras Despesas (com alerta `aviso`) |
| `Ativo`, `Passivo`, `Patrimônio Líquido`, `Apuração` | Ignorada na DRE |

### Ordem de cálculo

```
Receita Bruta
− Custos
= Lucro Bruto
− Despesas Operacionais
= Resultado Operacional
− Despesas Financeiras
+ Receitas Financeiras
+ Outras Receitas
− Outras Despesas
= Resultado antes do IRPJ e CSLL
− IRPJ e CSLL
= Resultado Líquido do Exercício
```

## 4. DFC (método direto)

Cada lançamento que movimenta caixa tem suas **contrapartidas** classificadas.
O valor entra com o sinal inverso ao da partida de contrapartida (se a
contrapartida é crédito, o caixa recebe; se é débito, o caixa paga).

### Regras por contrapartida

| Condição | Atividade |
|---|---|
| Conta em `CONTAS_FINANCIAMENTO` (`3.0.4`, `3.1.1`, `4.0.1`, `4.0.2`, `4.0.3`) | Financiamento |
| Nome contém “empréstimo” ou “financiamento” | Financiamento |
| `tipo = 'Patrimônio Líquido'` | Financiamento |
| `tipo = 'Ativo'` e subtipo Investimento/Imobilizado/Intangível/Realizável LP | Investimento |
| `tipo = 'Receita'` ou `'Despesa'` | Operacional |
| `tipo = 'Ativo'` Circulante | Operacional |
| `tipo = 'Passivo'` Circulante (exceto empréstimos) | Operacional |
| `tipo = 'Apuração do Resultado'` | Operacional |
| Qualquer outro caso | Operacional |

### Casos especiais

| Caso | Tratamento |
|---|---|
| Lançamento só com contas de caixa (Caixa → Banco) | Transferência interna; não é fluxo |
| Várias contrapartidas no mesmo lançamento | Cada uma é classificada individualmente |
| Contrapartida não fecha com o movimento de caixa | Valor residual vai para `nao_classificado` + alerta |
| `SALDO_INICIAL` | Não é fluxo; compõe o saldo inicial |
| Conta de caixa sem cadastro no plano | Alerta avisando que `1.0.1`/`1.0.2` não foram encontradas |

### Conciliação

```
saldo_inicial_caixa + fluxo_liquido = saldo_final_calculado
saldo_final_contabil = saldo real de Caixa + Bancos na data final
conciliacao_ok = (saldo_final_calculado === saldo_final_contabil)
```

Se `conciliacao_ok = false`, o relatório mostra a diferença e um alerta; nenhum
valor é ajustado manualmente.

## 5. Como adicionar uma conta nova

1. Cadastre a conta no plano de contas com `tipo`, `subtipo` e `natureza`
   corretos.
2. Verifique o Balanço: o `subtipo` define o grupo.
3. Verifique a DRE:
   - se for receita/despesa operacional relevante, inclua o código em
     `MAPA_DRE` (`constantes.js`) e neste documento;
   - caso contrário, ela cai em “Outras” e gera alerta.
4. Verifique a DFC: se a contrapartida exigir uma atividade específica,
   adicione o código ou ajuste a regra em `classificarAtividadeDfc`.
5. Rode `npm run test:relatorios` e valide o cenário de `casos-teste.md`.

## 6. Armadilhas conhecidas do cadastro atual

Encontradas na base do projeto e **documentadas, mas não alteradas** nesta
entrega (arquivos compartilhados com outras frentes):

1. `database/seeds.sql` grava `7.0.1 Resultado do Exercício` com natureza `D`,
   enquanto `planoContasController.js` define `C`. O código dos relatórios não
   depende dessa natureza: a Apuração do Resultado é sempre lida como
   “crédito positivo”.
2. O seed grava `subtipo = 'N/A'` em contas de PL/Despesa/Receita, mas a
   validação de `planoContasController` rejeita qualquer subtipo nesses tipos.
   Editar uma dessas contas pela API retorna HTTP 400.
3. O frontend exibe “Carregar Plano Padrão (39 Contas)”, mas o plano padrão
   possui 40 contas.
4. O schema possui `DROP` de tabelas de compras/vendas/estoque, mas não cria
   essas tabelas. Não afeta os três relatórios desta entrega.

Recomendação para quem for corrigir: alinhar seed e validação em uma tarefa
separada, com teste de regressão do plano de contas.
