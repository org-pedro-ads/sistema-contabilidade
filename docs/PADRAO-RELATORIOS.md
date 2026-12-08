# Padrão de relatórios do sistema do professor

Extraído do bundle `index-CPANEdJS.js` de `https://sistemadecontabilidade.netlify.app/`.
Autor do sistema de referência: Luciano Bastos de Carvalho.

**Tecnologia:** jsPDF + jspdf-autotable (tabelas) e SheetJS/XLSX (Excel). Cada
relatório tem dois botões: **Gerar PDF** e **Exportar Excel**, ambos por download
direto do arquivo.

## Documento

- `new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })`
- Tabelas via `autoTable`, `theme: 'grid'`, `margin: { left: 14, right: 14, bottom: 16 }`
- `headStyles.fillColor = [30, 41, 59]`, `textColor` branco, `fontStyle: 'bold'`
- Moeda: `valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })`
- `startY`: 34 sem subtítulo, 40 com subtítulo (Livro Razão usa 36 / 42)

## Cabeçalho (comum a todos)

| Elemento | Especificação |
|---|---|
| Faixa | `setFillColor(5,46,22)` · `rect(14, 10, largura-28, 20, 'F')` |
| Empresa | helvetica **bold** 12 · branco · em (20, 19) |
| Título | helvetica normal 9 · **amarelo (250,204,21)** · MAIÚSCULAS · em (20, 26) |
| Emissão | `Emissão: dd/mm/aaaa às HH:MM` · 7.5 · (220,220,220) · alinhado à direita em `largura-20`, y=18 |
| Assinatura | nome do sistema · 7 · (187,247,208) · direita em `largura-20`, y=25 |
| Subtítulo | helvetica *italic* 8.5 · (80,80,80) · em (14, 36) — só quando existe |

## Rodapé (comum, em todas as páginas)

- Linha: `drawColor(210,210,210)` de (14, altura-12) a (largura-14, altura-12)
- Esquerda: texto de origem do relatório · 7.5 · (120,120,120) · em (14, altura-6)
- Direita: `Página X de Y` · alinhado à direita em `largura-14`, y=altura-6

## 1. Livro Diário — `LivroDiario_<Empresa>.pdf`

Colunas: `Ref.` | `Data` | `Histórico / Descrição` | `Débito (+)` | `Crédito (-)` | `Valor`
- headStyles: fontSize 8, `halign: 'left'`
- bodyStyles: fontSize 7.5, cellPadding 2.2
- Larguras: 15 (centro), 18 (centro), 50, 38, 38, 23 (direita, negrito)
- Última linha: `TOTAL DE LANÇAMENTOS (n)` — negrito, fundo [241,245,249], texto [15,23,42]
- Débito e crédito exibidos como `código - nome da conta`

## 2. Livro Razão — `Razao_<numero>_<Empresa>.pdf`

Colunas: `Data` | `Histórico` | `Débito (+)` | `Crédito (-)` | `Saldo Acumulado`
- headStyles: fontSize 8 · bodyStyles: fontSize 8, cellPadding 2.5
- Larguras: 22 (centro), 70, 30 (dir), 30 (dir), 30 (dir, negrito)
- Última linha: `TOTAIS DO PERÍODO` — negrito, fundo [241,245,249]
- Valor zero aparece como `-`

## 3. Balancete — `Balancete_<Empresa>.pdf`

Colunas: `Código` | `Nome da Conta Contábil` | `Saldo Devedor (R$)` | `Saldo Credor (R$)`
- headStyles: fontSize 8.5 · bodyStyles: fontSize 8, cellPadding 2.2
- Larguras: 28 (centro), 84, 35 (dir), 35 (dir)
- Última linha: `TOTAIS CONSOLIDADOS` — negrito. **Fundo verde [240,253,244] com texto
  [22,101,52] quando fecha** (`|débito − crédito| < 0,01`); fundo vermelho
  [254,242,242] com texto [153,27,27] quando não fecha
- Valor zero aparece como `-`

## 4. Balanço Patrimonial — `BalancoPatrimonial_<Empresa>.pdf`

Colunas: `Grupo Contábil / Descrição` | `Valor (R$)` | `Status`
- bodyStyles: fontSize 7.5, cellPadding 1.8 · Larguras: 120, 40 (dir), 22 (centro)
- Estrutura das linhas, com indentação por espaços:
  - `ATIVO`
  - `  Ativo Circulante` → `    <num> - <nome>` → `  Subtotal Ativo Circulante`
  - `  Ativo Não Circulante` → contas → `  Subtotal Ativo Não Circulante`
  - `TOTAL DO ATIVO`
  - `PASSIVO E PATRIMÔNIO LÍQUIDO`
  - `  Passivo Circulante` → contas → `  Subtotal Passivo Circulante`
  - `  Passivo Não Circulante` → contas → `  Subtotal Passivo Não Circulante`
  - `  Patrimônio Líquido` → contas → `  Subtotal Patrimônio Líquido`
  - `TOTAL DO PASSIVO E PL`
- Destaque: linha que começa com `TOTAL DO`, ou é exatamente `ATIVO` ou
  `PASSIVO E PATRIMÔNIO LÍQUIDO` → negrito, fundo [226,232,240].
  Linha que contém `Subtotal` → negrito, fundo [248,250,252]
- Tabela extra opcional: razonete da ARE, quando o fechamento está pendente

## 5. DRE — `DRE_<Empresa>.pdf`

Colunas: `Discriminação das Receitas e Despesas` | `Valor Líquido (R$)`
- headStyles: fontSize 9 · bodyStyles: fontSize 8, cellPadding 2.2
- Larguras: 130, 52 (direita)
- Estrutura: `RECEITAS OPERACIONAIS` → `  <num> - <nome>` → `TOTAL DE RECEITAS (+)`
  → linha vazia → `DESPESAS OPERACIONAIS` → contas → `TOTAL DE DESPESAS (-)`
  → linha vazia → `LUCRO LÍQUIDO DO EXERCÍCIO` ou `PREJUÍZO LÍQUIDO DO EXERCÍCIO`
- Destaque: `TOTAL DE…` e `…LÍQUIDO DO EXERCÍCIO` → negrito, fundo [241,245,249];
  **LUCRO em verde [22,101,52]**, **PREJUÍZO em vermelho [185,28,28]**.
  Cabeçalhos de seção → negrito, fundo [226,232,240]

## 6. DFC — `DFC_<Empresa>.pdf`

Subtítulo: `Método Direto Simplificado`
Colunas: `Atividades e Movimentações Financeiras` | `Valor (R$)`
- headStyles: fontSize 9 · bodyStyles: fontSize 8, cellPadding 2.2
- Larguras: 130, 52 (direita)
- Estrutura:
  - `FLUXO DE CAIXA DAS ATIVIDADES OPERACIONAIS` → itens → `Caixa Líquido das Atividades Operacionais`
  - idem para `… DE INVESTIMENTO` e `… DE FINANCIAMENTO`
  - `AUMENTO / REDUÇÃO LÍQUIDA DE CAIXA NO PERÍODO`
  - `SALDO INICIAL DE DISPONIBILIDADES`
  - `SALDO FINAL DE DISPONIBILIDADES`
- Destaque: `FLUXO DE CAIXA…`, `SALDO FINAL…`, `…LÍQUIDA DE CAIXA` → negrito,
  fundo [226,232,240]; `Caixa Líquido…` → negrito, fundo [248,250,252]

## Excel (SheetJS)

- Formato de número das células monetárias: `R$ #,##0.00`
- Larguras de coluna definidas em `!cols` (ex.: Balancete `[50, 18, 18]`, DRE `[50, 20]`)
- Nome da aba igual ao relatório (`Balancete`, `DRE`, …) e arquivo `<Relatorio>.xlsx`
- Linha em branco antes da linha de totais

## Decisão de marca

O rodapé e a assinatura do sistema de referência citam o nome do sistema do
professor. No nosso, o **layout é idêntico** mas a identificação é a nossa
(LL Finance) — copiar a marca dele seria impróprio e visível na correção.
