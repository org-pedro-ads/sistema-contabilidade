/*
 * Exportação de relatórios contábeis em PDF e Excel.
 *
 * O layout segue o padrão de relatórios adotado na disciplina: faixa de
 * cabeçalho verde-escura com o nome da empresa, título do relatório em
 * amarelo, data e hora de emissão à direita, tabela no tema "grid" com
 * cabeçalho em azul-ardósia, e rodapé com a origem do relatório e a
 * paginação em todas as páginas.
 *
 * Depende de jsPDF, jspdf-autotable e SheetJS, carregados por <script> na
 * página que usa este módulo.
 */
(function (global) {
  'use strict';

  // ---------------------------------------------------------------- medidas
  const MARGEM = { left: 14, right: 14, bottom: 16 };
  const COR_FAIXA = [5, 46, 22];          // verde-escuro do cabeçalho
  const COR_TITULO = [250, 204, 21];      // amarelo do título
  const COR_CABECALHO_TABELA = [30, 41, 59];
  const COR_TEXTO_TABELA = [30, 41, 59];
  const COR_DESTAQUE_FORTE = [226, 232, 240];
  const COR_DESTAQUE_LEVE = [248, 250, 252];
  const COR_TOTAL = [241, 245, 249];
  const COR_OK_FUNDO = [240, 253, 244];
  const COR_OK_TEXTO = [22, 101, 52];
  const COR_ERRO_FUNDO = [254, 242, 242];
  const COR_ERRO_TEXTO = [153, 27, 27];
  const COR_LUCRO = [22, 101, 52];
  const COR_PREJUIZO = [185, 28, 28];

  const ASSINATURA = 'LL Finance - Sistema de Contabilidade';
  const ORIGEM_RODAPE = 'Relatório gerado pelo LL Finance - Sistema de Contabilidade';

  // ---------------------------------------------------------------- auxiliares
  function moeda(valor) {
    return Number(valor || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  }

  // Valor zerado aparece como traço, como no padrão da disciplina.
  function moedaOuTraco(valor) {
    return Number(valor || 0) === 0 ? '-' : moeda(valor);
  }

  function textoPdf(valor) {
    return String(valor == null ? '' : valor).replace(/\u2212/g, '-');
  }

  function limparCelulasPdf(linhas) {
    return (linhas || []).map((linha) =>
      Array.isArray(linha)
        ? linha.map((cel) => (typeof cel === 'string' ? textoPdf(cel) : cel))
        : linha
    );
  }

  function dataBr(iso) {
    if (!iso) return '-';
    const partes = String(iso).slice(0, 10).split('-');
    if (partes.length !== 3) return String(iso);
    return `${partes[2]}/${partes[1]}/${partes[0]}`;
  }

  function nomeArquivo(prefixo, empresa, extensao) {
    const limpo = String(empresa || 'Empresa')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^\w\s-]/g, '')
      .trim()
      .replace(/\s+/g, '_');
    return `${prefixo}_${limpo || 'Empresa'}.${extensao}`;
  }

  function novoDocumento() {
    const { jsPDF } = global.jspdf || {};
    if (!jsPDF) {
      throw new Error('Biblioteca de PDF não carregada. Recarregue a página e tente de novo.');
    }
    return new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  }

  function desenharCabecalho(doc, meta) {
    const largura = doc.internal.pageSize.getWidth();
    const agora = new Date();
    const data = agora.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
    const hora = agora.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

    doc.setFillColor.apply(doc, COR_FAIXA);
    doc.rect(14, 10, largura - 28, 20, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(255, 255, 255);
    doc.text(textoPdf(meta.empresa || 'EMPRESA'), 20, 19);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor.apply(doc, COR_TITULO);
    doc.text(textoPdf(String(meta.titulo || '').toUpperCase()), 20, 26);

    doc.setFontSize(7.5);
    doc.setTextColor(220, 220, 220);
    const emissao = `Emissão: ${data} às ${hora}`;
    doc.text(emissao, largura - 20 - doc.getTextWidth(emissao), 18);

    doc.setFontSize(7);
    doc.setTextColor(187, 247, 208);
    doc.text(ASSINATURA, largura - 20 - doc.getTextWidth(ASSINATURA), 25);

    if (meta.subtitulo) {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(8.5);
      doc.setTextColor(80, 80, 80);
      doc.text(textoPdf(meta.subtitulo), 14, 36);
    }
  }

  function desenharRodape(doc) {
    const paginas = doc.internal.getNumberOfPages();
    const largura = doc.internal.pageSize.getWidth();
    const altura = doc.internal.pageSize.getHeight();

    for (let p = 1; p <= paginas; p++) {
      doc.setPage(p);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(120, 120, 120);
      doc.setDrawColor(210, 210, 210);
      doc.line(14, altura - 12, largura - 14, altura - 12);
      doc.text(ORIGEM_RODAPE, 14, altura - 6);
      const pag = `Página ${p} de ${paginas}`;
      doc.text(pag, largura - 14 - doc.getTextWidth(pag), altura - 6);
    }
  }

  function inicioTabela(meta, base) {
    return meta.subtitulo ? base + 6 : base;
  }

  function tabela(doc, config) {
    const ajustada = Object.assign({
      theme: 'grid',
      margin: MARGEM,
      headStyles: {
        fillColor: COR_CABECALHO_TABELA,
        textColor: [255, 255, 255],
        fontStyle: 'bold'
      },
      bodyStyles: { textColor: COR_TEXTO_TABELA }
    }, config);
    if (ajustada.head) ajustada.head = limparCelulasPdf(ajustada.head);
    if (ajustada.body) ajustada.body = limparCelulasPdf(ajustada.body);
    if (typeof ajustada.didParseCell === 'function') {
      const fn = ajustada.didParseCell;
      ajustada.didParseCell = (d) => {
        if (d.section !== 'body') return;
        fn(d);
      };
    }
    doc.autoTable(ajustada);
  }

  function finalizar(doc, prefixo, meta) {
    desenharRodape(doc);
    doc.save(nomeArquivo(prefixo, meta.empresa, 'pdf'));
  }

  // ---------------------------------------------------------------- Excel
  function planilha(linhas, aba, arquivo, larguras, colunasMoeda) {
    if (!global.XLSX) {
      throw new Error('Biblioteca de Excel não carregada. Recarregue a página e tente de novo.');
    }
    const ws = global.XLSX.utils.json_to_sheet(linhas);
    const formato = 'R$ #,##0.00';
    const faixa = global.XLSX.utils.decode_range(ws['!ref']);
    for (let l = 1; l <= faixa.e.r; l++) {
      for (const c of colunasMoeda || []) {
        const cel = ws[global.XLSX.utils.encode_cell({ c, r: l })];
        if (cel && typeof cel.v === 'number') {
          cel.t = 'n';
          cel.z = formato;
        }
      }
    }
    ws['!cols'] = (larguras || []).map((w) => ({ wch: w }));
    const wb = global.XLSX.utils.book_new();
    global.XLSX.utils.book_append_sheet(wb, ws, aba);
    global.XLSX.writeFile(wb, arquivo);
  }

  // ================================================================ DIÁRIO
  function contasDoLado(linhas, tipo) {
    return (linhas || [])
      .filter((l) => l.tipo === tipo)
      .map((l) => `${l.conta_codigo} - ${l.conta_nome}`)
      .join('\n') || '-';
  }

  // Referência com seis dígitos, como no padrão da disciplina.
  function referencia(numero) {
    return String(numero == null ? '' : numero).padStart(6, '0');
  }

  function pdfDiario(meta, relatorio) {
    const doc = novoDocumento();
    desenharCabecalho(doc, meta);

    const lancamentos = relatorio.lancamentos || [];
    let total = 0;
    const corpo = lancamentos.map((l) => {
      const valor = (l.totais && l.totais.debitos) || 0;
      total += valor;
      return [
        referencia(l.numero),
        dataBr(l.data),
        l.historico || '',
        contasDoLado(l.linhas, 'D'),
        contasDoLado(l.linhas, 'C'),
        moeda(valor)
      ];
    });
    corpo.push(['', '', `TOTAL DE LANÇAMENTOS (${lancamentos.length})`, '', '', moeda(total)]);

    tabela(doc, {
      startY: inicioTabela(meta, 34),
      head: [['Ref.', 'Data', 'Histórico / Descrição', 'Débito (+)', 'Crédito (-)', 'Valor']],
      body: corpo,
      headStyles: {
        fillColor: COR_CABECALHO_TABELA, textColor: [255, 255, 255],
        fontSize: 8, fontStyle: 'bold', halign: 'left'
      },
      bodyStyles: { fontSize: 7.5, textColor: COR_TEXTO_TABELA, cellPadding: 2.2 },
      columnStyles: {
        0: { cellWidth: 15, halign: 'center' },
        1: { cellWidth: 18, halign: 'center' },
        2: { cellWidth: 50 },
        3: { cellWidth: 38 },
        4: { cellWidth: 38 },
        5: { cellWidth: 23, halign: 'right', fontStyle: 'bold' }
      },
      didParseCell: (d) => {
        if (d.row.index === corpo.length - 1) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = COR_TOTAL;
          d.cell.styles.textColor = [15, 23, 42];
        }
      }
    });

    finalizar(doc, 'LivroDiario', meta);
  }

  function excelDiario(meta, relatorio) {
    const linhas = (relatorio.lancamentos || []).map((l) => ({
      'Ref.': referencia(l.numero),
      Data: dataBr(l.data),
      'Histórico': l.historico || '',
      'Débito (+)': contasDoLado(l.linhas, 'D').replace(/\n/g, ' | '),
      'Crédito (-)': contasDoLado(l.linhas, 'C').replace(/\n/g, ' | '),
      Valor: (l.totais && l.totais.debitos) || 0
    }));
    linhas.push({});
    linhas.push({
      'Ref.': '',
      Data: '',
      'Histórico': `TOTAL DE LANÇAMENTOS (${(relatorio.lancamentos || []).length})`,
      Valor: (relatorio.totais && relatorio.totais.debitos) || 0
    });
    planilha(linhas, 'Livro Diario', nomeArquivo('LivroDiario', meta.empresa, 'xlsx'),
      [12, 12, 50, 34, 34, 18], [5]);
  }

  // ================================================================= RAZÃO
  function pdfRazao(meta, relatorio) {
    const doc = novoDocumento();
    desenharCabecalho(doc, meta);

    const movimentos = relatorio.movimentos || [];
    const anterior = relatorio.saldo_anterior || { valor: 0, natureza: '—' };
    const corpo = [[
      '', 'Saldo Anterior', '-', '-',
      `${moeda(Math.abs(anterior.valor || 0))}${anterior.natureza && anterior.natureza !== '—' ? ' ' + anterior.natureza : ''}`
    ]];

    movimentos.forEach((m) => {
      corpo.push([
        dataBr(m.data),
        m.historico || '',
        moedaOuTraco(m.debito),
        moedaOuTraco(m.credito),
        `${moeda(Math.abs(m.saldo_acumulado))}${m.natureza_saldo ? ' ' + m.natureza_saldo : ''}`
      ]);
    });

    const totais = relatorio.totais || { debitos: 0, creditos: 0 };
    const final = relatorio.saldo_final || { valor: 0, natureza: '' };
    corpo.push([
      '', 'TOTAIS DO PERÍODO', moeda(totais.debitos), moeda(totais.creditos),
      `${moeda(Math.abs(final.valor || 0))}${final.natureza && final.natureza !== '—' ? ' ' + final.natureza : ''}`
    ]);

    tabela(doc, {
      startY: inicioTabela(meta, 36),
      head: [['Data', 'Histórico', 'Débito (+)', 'Crédito (-)', 'Saldo Acumulado']],
      body: corpo,
      headStyles: {
        fillColor: COR_CABECALHO_TABELA, textColor: [255, 255, 255],
        fontSize: 8, fontStyle: 'bold'
      },
      bodyStyles: { fontSize: 8, textColor: COR_TEXTO_TABELA, cellPadding: 2.5 },
      columnStyles: {
        0: { cellWidth: 22, halign: 'center' },
        1: { cellWidth: 70 },
        2: { cellWidth: 30, halign: 'right' },
        3: { cellWidth: 30, halign: 'right' },
        4: { cellWidth: 30, halign: 'right', fontStyle: 'bold' }
      },
      didParseCell: (d) => {
        if (d.row.index === 0 || d.row.index === corpo.length - 1) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = COR_TOTAL;
        }
      }
    });

    desenharRodape(doc);
    const conta = relatorio.conta || {};
    const codigo = String(conta.codigo || '').replace(/\./g, '_');
    doc.save(nomeArquivo(`Razao_${codigo}`, meta.empresa, 'pdf'));
  }

  function excelRazao(meta, relatorio) {
    const anterior = relatorio.saldo_anterior || { valor: 0 };
    const linhas = [{ Data: '', 'Histórico': 'Saldo Anterior', 'Saldo Acumulado': anterior.valor }];
    (relatorio.movimentos || []).forEach((m) => {
      linhas.push({
        Data: dataBr(m.data),
        'Histórico': m.historico || '',
        'Débito (+)': m.debito || 0,
        'Crédito (-)': m.credito || 0,
        'Saldo Acumulado': m.saldo_acumulado
      });
    });
    const totais = relatorio.totais || {};
    const final = relatorio.saldo_final || {};
    linhas.push({});
    linhas.push({
      Data: '', 'Histórico': 'TOTAIS DO PERÍODO',
      'Débito (+)': totais.debitos || 0, 'Crédito (-)': totais.creditos || 0,
      'Saldo Acumulado': final.valor != null ? final.valor : final.liquido
    });
    const conta = relatorio.conta || {};
    planilha(linhas, 'Livro Razao',
      nomeArquivo(`Razao_${String(conta.codigo || '').replace(/\./g, '_')}`, meta.empresa, 'xlsx'),
      [14, 55, 20, 20, 22], [2, 3, 4]);
  }

  // ============================================================= BALANCETE
  function pdfBalancete(meta, relatorio) {
    const doc = novoDocumento();
    desenharCabecalho(doc, meta);

    const contas = relatorio.contas || [];
    const totais = relatorio.totais || {};
    const corpo = contas.map((c) => [
      c.codigo,
      c.nome,
      moedaOuTraco(c.saldo_atual_devedor),
      moedaOuTraco(c.saldo_atual_credor)
    ]);
    const totalDevedor = totais.saldo_atual_devedor || 0;
    const totalCredor = totais.saldo_atual_credor || 0;
    corpo.push(['', 'TOTAIS CONSOLIDADOS', moeda(totalDevedor), moeda(totalCredor)]);
    const fecha = Math.abs(totalDevedor - totalCredor) < 0.01;

    tabela(doc, {
      startY: inicioTabela(meta, 34),
      head: [['Código', 'Nome da Conta Contábil', 'Saldo Devedor (R$)', 'Saldo Credor (R$)']],
      body: corpo,
      headStyles: {
        fillColor: COR_CABECALHO_TABELA, textColor: [255, 255, 255],
        fontSize: 8.5, fontStyle: 'bold'
      },
      bodyStyles: { fontSize: 8, textColor: COR_TEXTO_TABELA, cellPadding: 2.2 },
      columnStyles: {
        0: { cellWidth: 28, halign: 'center' },
        1: { cellWidth: 84 },
        2: { cellWidth: 35, halign: 'right' },
        3: { cellWidth: 35, halign: 'right' }
      },
      didParseCell: (d) => {
        if (d.row.index === corpo.length - 1) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = fecha ? COR_OK_FUNDO : COR_ERRO_FUNDO;
          d.cell.styles.textColor = fecha ? COR_OK_TEXTO : COR_ERRO_TEXTO;
        }
      }
    });

    finalizar(doc, 'Balancete', meta);
  }

  function excelBalancete(meta, relatorio) {
    const linhas = (relatorio.contas || []).map((c) => ({
      Conta: `${c.codigo} - ${c.nome}`,
      'Saldo Devedor': c.saldo_atual_devedor || 0,
      'Saldo Credor': c.saldo_atual_credor || 0
    }));
    const t = relatorio.totais || {};
    linhas.push({});
    linhas.push({
      Conta: 'TOTAIS CONSOLIDADOS',
      'Saldo Devedor': t.saldo_atual_devedor || 0,
      'Saldo Credor': t.saldo_atual_credor || 0
    });
    planilha(linhas, 'Balancete', nomeArquivo('Balancete', meta.empresa, 'xlsx'),
      [50, 18, 18], [1, 2]);
  }

  // ================================================== BALANÇO PATRIMONIAL
  function pdfBalanco(meta, relatorio) {
    const doc = novoDocumento();
    desenharCabecalho(doc, meta);

    const corpo = [];
    const ativo = relatorio.ativo || { grupos: [], total: 0 };
    const passivo = relatorio.passivo || { grupos: [], total: 0 };
    const pl = relatorio.patrimonio_liquido || { contas: [], total: 0 };
    const totais = relatorio.totais || {};

    corpo.push(['ATIVO', '', '']);
    (ativo.grupos || []).forEach((g) => {
      corpo.push([`  ${g.subtipo}`, '', '']);
      (g.contas || []).forEach((c) => {
        corpo.push([`    ${c.codigo} - ${c.nome}`, moeda(c.saldo), '']);
      });
      corpo.push([`  Subtotal ${g.subtipo}`, moeda(g.total), '']);
    });
    corpo.push(['TOTAL DO ATIVO', moeda(ativo.total), '']);

    corpo.push(['PASSIVO E PATRIMÔNIO LÍQUIDO', '', '']);
    (passivo.grupos || []).forEach((g) => {
      corpo.push([`  ${g.subtipo}`, '', '']);
      (g.contas || []).forEach((c) => {
        corpo.push([`    ${c.codigo} - ${c.nome}`, moeda(c.saldo), '']);
      });
      corpo.push([`  Subtotal ${g.subtipo}`, moeda(g.total), '']);
    });

    corpo.push(['  Patrimônio Líquido', '', '']);
    (pl.contas || []).forEach((c) => {
      corpo.push([`    ${c.codigo} - ${c.nome}`, moeda(c.saldo), '']);
    });
    if (pl.resultado_exercicio) {
      corpo.push(['    Resultado do Exercício', moeda(pl.resultado_exercicio.valor), '']);
    }
    corpo.push(['  Subtotal Patrimônio Líquido', moeda(pl.total), '']);
    corpo.push(['TOTAL DO PASSIVO E PL', moeda(totais.passivo_mais_pl), '']);

    tabela(doc, {
      startY: inicioTabela(meta, 34),
      head: [['Grupo Contábil / Descrição', 'Valor (R$)', 'Status']],
      body: corpo,
      headStyles: {
        fillColor: COR_CABECALHO_TABELA, textColor: [255, 255, 255],
        fontSize: 8.5, fontStyle: 'bold'
      },
      bodyStyles: { fontSize: 7.5, textColor: COR_TEXTO_TABELA, cellPadding: 1.8 },
      columnStyles: {
        0: { cellWidth: 120 },
        1: { cellWidth: 40, halign: 'right' },
        2: { cellWidth: 22, halign: 'center' }
      },
      didParseCell: (d) => {
        const rotulo = d.row.raw && d.row.raw[0];
        if (!rotulo) return;
        if (rotulo.startsWith('TOTAL DO') || rotulo === 'ATIVO' || rotulo === 'PASSIVO E PATRIMÔNIO LÍQUIDO') {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = COR_DESTAQUE_FORTE;
        } else if (rotulo.includes('Subtotal')) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = COR_DESTAQUE_LEVE;
        }
      }
    });

    // Quadro de conferência: o balanço só está correto quando fecha.
    const posY = (doc.lastAutoTable && doc.lastAutoTable.finalY) || 120;
    const fecha = !!totais.fecha;
    tabela(doc, {
      startY: posY + 6,
      head: [[{
        content: 'Conferência do Equilíbrio Patrimonial',
        colSpan: 2,
        styles: { halign: 'center', fillColor: COR_CABECALHO_TABELA, fontStyle: 'bold', fontSize: 8.5 }
      }]],
      body: [
        ['Total do Ativo', moeda(totais.ativo)],
        ['Total do Passivo + Patrimônio Líquido', moeda(totais.passivo_mais_pl)],
        ['Diferença', moeda(totais.diferenca)],
        ['Situação', fecha ? 'BALANÇO FECHA' : 'BALANÇO NÃO FECHA']
      ],
      bodyStyles: { fontSize: 8, cellPadding: 2 },
      columnStyles: { 0: { cellWidth: 120 }, 1: { cellWidth: 62, halign: 'right', fontStyle: 'bold' } },
      didParseCell: (d) => {
        if (d.row.index === 3) {
          d.cell.styles.fillColor = fecha ? COR_OK_FUNDO : COR_ERRO_FUNDO;
          d.cell.styles.textColor = fecha ? COR_OK_TEXTO : COR_ERRO_TEXTO;
          d.cell.styles.fontStyle = 'bold';
        }
      }
    });

    finalizar(doc, 'BalancoPatrimonial', meta);
  }

  function excelBalanco(meta, relatorio) {
    const linhas = [];
    const ativo = relatorio.ativo || {};
    const passivo = relatorio.passivo || {};
    const pl = relatorio.patrimonio_liquido || {};
    const totais = relatorio.totais || {};

    linhas.push({ 'Grupo Contábil / Descrição': 'ATIVO' });
    (ativo.grupos || []).forEach((g) => {
      linhas.push({ 'Grupo Contábil / Descrição': `  ${g.subtipo}` });
      (g.contas || []).forEach((c) => {
        linhas.push({ 'Grupo Contábil / Descrição': `    ${c.codigo} - ${c.nome}`, 'Valor (R$)': c.saldo });
      });
      linhas.push({ 'Grupo Contábil / Descrição': `  Subtotal ${g.subtipo}`, 'Valor (R$)': g.total });
    });
    linhas.push({ 'Grupo Contábil / Descrição': 'TOTAL DO ATIVO', 'Valor (R$)': ativo.total });
    linhas.push({ 'Grupo Contábil / Descrição': 'PASSIVO E PATRIMÔNIO LÍQUIDO' });
    (passivo.grupos || []).forEach((g) => {
      linhas.push({ 'Grupo Contábil / Descrição': `  ${g.subtipo}` });
      (g.contas || []).forEach((c) => {
        linhas.push({ 'Grupo Contábil / Descrição': `    ${c.codigo} - ${c.nome}`, 'Valor (R$)': c.saldo });
      });
      linhas.push({ 'Grupo Contábil / Descrição': `  Subtotal ${g.subtipo}`, 'Valor (R$)': g.total });
    });
    linhas.push({ 'Grupo Contábil / Descrição': '  Patrimônio Líquido' });
    (pl.contas || []).forEach((c) => {
      linhas.push({ 'Grupo Contábil / Descrição': `    ${c.codigo} - ${c.nome}`, 'Valor (R$)': c.saldo });
    });
    if (pl.resultado_exercicio) {
      linhas.push({ 'Grupo Contábil / Descrição': '    Resultado do Exercício', 'Valor (R$)': pl.resultado_exercicio.valor });
    }
    linhas.push({ 'Grupo Contábil / Descrição': '  Subtotal Patrimônio Líquido', 'Valor (R$)': pl.total });
    linhas.push({ 'Grupo Contábil / Descrição': 'TOTAL DO PASSIVO E PL', 'Valor (R$)': totais.passivo_mais_pl });
    linhas.push({});
    linhas.push({ 'Grupo Contábil / Descrição': 'Diferença', 'Valor (R$)': totais.diferenca });

    planilha(linhas, 'Balanco', nomeArquivo('BalancoPatrimonial', meta.empresa, 'xlsx'), [60, 22], [1]);
  }

  // ==================================================================== DRE
  const CHAVES_RECEITA_DRE = new Set(['receita_bruta', 'receita_financeira', 'outras_receitas']);

  function extrairGruposDre(relatorio) {
    const receitas = [];
    const despesas = [];

    (relatorio.linhas || []).forEach((linha) => {
      if (!linha || linha.tipo === 'total' || String(linha.descricao || '').startsWith('=')) return;
      const ehReceita = linha.chave
        ? CHAVES_RECEITA_DRE.has(linha.chave)
        : /receita/i.test(String(linha.descricao || '')) && !/[\u2212-]/.test(String(linha.descricao || ''));

      (linha.contas || []).forEach((c) => {
        const valor = ehReceita ? (Number(c.valor) || 0) : -(Number(c.valor) || 0);
        const item = { codigo: c.codigo || '', nome: c.nome || '', valor };
        if (ehReceita) receitas.push(item);
        else despesas.push(item);
      });
    });

    const porCodigo = (a, b) => String(a.codigo).localeCompare(String(b.codigo), 'pt-BR', { numeric: true });
    receitas.sort(porCodigo);
    despesas.sort(porCodigo);

    const totalReceitas = receitas.reduce((s, c) => s + c.valor, 0);
    const totalDespesas = despesas.reduce((s, c) => s + c.valor, 0);
    const totais = relatorio.totais || {};
    const resultadoLiquido = totais.resultado_liquido != null
      ? Number(totais.resultado_liquido)
      : totalReceitas - totalDespesas;

    return { receitas, despesas, totalReceitas, totalDespesas, resultadoLiquido };
  }

  function pdfDre(meta, relatorio) {
    const doc = novoDocumento();
    desenharCabecalho(doc, meta);

    const dre = extrairGruposDre(relatorio);
    const corpo = [];

    corpo.push(['RECEITAS OPERACIONAIS', '']);
    dre.receitas.forEach((c) => {
      corpo.push([`  ${c.codigo} - ${c.nome}`, moeda(c.valor)]);
    });
    corpo.push(['TOTAL DE RECEITAS (+)', moeda(dre.totalReceitas)]);
    corpo.push(['', '']);

    corpo.push(['DESPESAS OPERACIONAIS', '']);
    dre.despesas.forEach((c) => {
      corpo.push([`  ${c.codigo} - ${c.nome}`, moeda(c.valor)]);
    });
    corpo.push(['TOTAL DE DESPESAS (-)', moeda(dre.totalDespesas)]);
    corpo.push(['', '']);

    corpo.push([
      dre.resultadoLiquido >= 0 ? 'LUCRO LÍQUIDO DO EXERCÍCIO' : 'PREJUÍZO LÍQUIDO DO EXERCÍCIO',
      moeda(dre.resultadoLiquido)
    ]);

    tabela(doc, {
      startY: inicioTabela(meta, 34),
      head: [['Discriminação das Receitas e Despesas', 'Valor Líquido (R$)']],
      body: corpo,
      headStyles: {
        fillColor: COR_CABECALHO_TABELA, textColor: [255, 255, 255],
        fontSize: 9, fontStyle: 'bold'
      },
      bodyStyles: { fontSize: 8, textColor: COR_TEXTO_TABELA, cellPadding: 2.2 },
      columnStyles: {
        0: { cellWidth: 130 },
        1: { cellWidth: 52, halign: 'right' }
      },
      didParseCell: (d) => {
        const rotulo = d.row.raw && d.row.raw[0];
        if (!rotulo) return;
        if (rotulo.startsWith('TOTAL DE') || rotulo.includes('LÍQUIDO DO EXERCÍCIO')) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = COR_TOTAL;
          if (rotulo.includes('LUCRO LÍQUIDO')) d.cell.styles.textColor = COR_LUCRO;
          else if (rotulo.includes('PREJUÍZO LÍQUIDO')) d.cell.styles.textColor = COR_PREJUIZO;
        } else if (rotulo === 'RECEITAS OPERACIONAIS' || rotulo === 'DESPESAS OPERACIONAIS') {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = COR_DESTAQUE_FORTE;
        }
      }
    });

    finalizar(doc, 'DRE', meta);
  }

  function excelDre(meta, relatorio) {
    const dre = extrairGruposDre(relatorio);
    const linhas = [
      { 'Discriminação': 'RECEITAS OPERACIONAIS' }
    ];
    dre.receitas.forEach((c) => {
      linhas.push({ 'Discriminação': `  ${c.codigo} - ${c.nome}`, Valor: c.valor });
    });
    linhas.push({ 'Discriminação': 'TOTAL DE RECEITAS (+)', Valor: dre.totalReceitas });
    linhas.push({});
    linhas.push({ 'Discriminação': 'DESPESAS OPERACIONAIS' });
    dre.despesas.forEach((c) => {
      linhas.push({ 'Discriminação': `  ${c.codigo} - ${c.nome}`, Valor: -c.valor });
    });
    linhas.push({ 'Discriminação': 'TOTAL DE DESPESAS (-)', Valor: -dre.totalDespesas });
    linhas.push({});
    linhas.push({
      'Discriminação': dre.resultadoLiquido >= 0
        ? 'LUCRO LÍQUIDO DO EXERCÍCIO' : 'PREJUÍZO LÍQUIDO DO EXERCÍCIO',
      Valor: dre.resultadoLiquido
    });
    planilha(linhas, 'DRE', nomeArquivo('DRE', meta.empresa, 'xlsx'), [50, 20], [1]);
  }

  // ==================================================================== DFC
  const ROTULOS_DFC = {
    operacional: 'OPERACIONAIS',
    investimento: 'DE INVESTIMENTO',
    financiamento: 'DE FINANCIAMENTO'
  };

  function pdfDfc(meta, relatorio) {
    const doc = novoDocumento();
    desenharCabecalho(doc, meta);

    const fluxos = relatorio.fluxos || {};
    const corpo = [];

    ['operacional', 'investimento', 'financiamento'].forEach((chave, indice) => {
      const grupo = fluxos[chave] || { total: 0, itens: [] };
      const rotulo = ROTULOS_DFC[chave];
      corpo.push([`FLUXO DE CAIXA DAS ATIVIDADES ${rotulo}`, '']);
      if (!(grupo.itens || []).length) {
        corpo.push(['  Nenhuma movimentação nesta categoria', '']);
      }
      (grupo.itens || []).forEach((i) => {
        corpo.push([`  ${i.descricao || i.conta_nome}`, moeda(i.valor)]);
      });
      const nomeTotal = chave === 'operacional' ? 'Operacionais'
        : (chave === 'investimento' ? 'de Investimento' : 'de Financiamento');
      corpo.push([`Caixa Líquido das Atividades ${nomeTotal}`, moeda(grupo.total)]);
      if (indice < 2) corpo.push(['', '']);
    });

    corpo.push(['', '']);
    corpo.push(['AUMENTO / REDUÇÃO LÍQUIDA DE CAIXA NO PERÍODO', moeda(relatorio.fluxo_liquido)]);
    corpo.push(['SALDO INICIAL DE DISPONIBILIDADES', moeda(relatorio.saldo_inicial_caixa)]);
    corpo.push(['SALDO FINAL DE DISPONIBILIDADES', moeda(relatorio.saldo_final_calculado)]);

    tabela(doc, {
      startY: inicioTabela(meta, 34),
      head: [['Atividades e Movimentações Financeiras', 'Valor (R$)']],
      body: corpo,
      headStyles: {
        fillColor: COR_CABECALHO_TABELA, textColor: [255, 255, 255],
        fontSize: 9, fontStyle: 'bold'
      },
      bodyStyles: { fontSize: 8, textColor: COR_TEXTO_TABELA, cellPadding: 2.2 },
      columnStyles: {
        0: { cellWidth: 130 },
        1: { cellWidth: 52, halign: 'right' }
      },
      didParseCell: (d) => {
        const rotulo = d.row.raw && d.row.raw[0];
        if (!rotulo) return;
        if (rotulo.startsWith('FLUXO DE CAIXA') || rotulo.includes('SALDO FINAL') || rotulo.includes('LÍQUIDA DE CAIXA')) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = COR_DESTAQUE_FORTE;
        } else if (rotulo.startsWith('Caixa Líquido') || rotulo.includes('SALDO INICIAL')) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = COR_DESTAQUE_LEVE;
        }
      }
    });

    // Conciliação: o saldo calculado precisa bater com o contábil.
    const posY = (doc.lastAutoTable && doc.lastAutoTable.finalY) || 120;
    const ok = !!relatorio.conciliacao_ok;
    tabela(doc, {
      startY: posY + 6,
      head: [[{
        content: 'Conciliação do Caixa',
        colSpan: 2,
        styles: { halign: 'center', fillColor: COR_CABECALHO_TABELA, fontStyle: 'bold', fontSize: 8.5 }
      }]],
      body: [
        ['Saldo final calculado pelos fluxos', moeda(relatorio.saldo_final_calculado)],
        ['Saldo contábil das contas de caixa', moeda(relatorio.saldo_final_contabil)],
        ['Situação', ok ? 'CONCILIADO' : 'NÃO CONCILIADO']
      ],
      bodyStyles: { fontSize: 8, cellPadding: 2 },
      columnStyles: { 0: { cellWidth: 130 }, 1: { cellWidth: 52, halign: 'right', fontStyle: 'bold' } },
      didParseCell: (d) => {
        if (d.row.index === 2) {
          d.cell.styles.fillColor = ok ? COR_OK_FUNDO : COR_ERRO_FUNDO;
          d.cell.styles.textColor = ok ? COR_OK_TEXTO : COR_ERRO_TEXTO;
          d.cell.styles.fontStyle = 'bold';
        }
      }
    });

    finalizar(doc, 'DFC', meta);
  }

  function excelDfc(meta, relatorio) {
    const fluxos = relatorio.fluxos || {};
    const linhas = [];
    ['operacional', 'investimento', 'financiamento'].forEach((chave) => {
      const grupo = fluxos[chave] || { total: 0, itens: [] };
      linhas.push({ Atividade: `FLUXO DE CAIXA DAS ATIVIDADES ${ROTULOS_DFC[chave]}` });
      (grupo.itens || []).forEach((i) => {
        linhas.push({ Atividade: `  ${i.descricao || i.conta_nome}`, Valor: i.valor });
      });
      linhas.push({ Atividade: 'Caixa Líquido', Valor: grupo.total });
      linhas.push({});
    });
    linhas.push({ Atividade: 'AUMENTO / REDUÇÃO LÍQUIDA DE CAIXA NO PERÍODO', Valor: relatorio.fluxo_liquido });
    linhas.push({ Atividade: 'SALDO INICIAL DE DISPONIBILIDADES', Valor: relatorio.saldo_inicial_caixa });
    linhas.push({ Atividade: 'SALDO FINAL DE DISPONIBILIDADES', Valor: relatorio.saldo_final_calculado });
    planilha(linhas, 'DFC', nomeArquivo('DFC', meta.empresa, 'xlsx'), [55, 20], [1]);
  }

  // ======================================================= SALDOS INICIAIS
  function pdfSaldosIniciais(meta, relatorio) {
    const doc = novoDocumento();
    desenharCabecalho(doc, meta);

    const linhas = relatorio.linhas || [];
    const totais = relatorio.totais || { debitos: 0, creditos: 0 };
    const corpo = linhas.map((l) => [
      l.codigo, l.nome, moedaOuTraco(l.debito), moedaOuTraco(l.credito)
    ]);
    corpo.push(['', 'TOTAIS DA ABERTURA', moeda(totais.debitos), moeda(totais.creditos)]);
    const fecha = Math.abs((totais.debitos || 0) - (totais.creditos || 0)) < 0.01;

    tabela(doc, {
      startY: inicioTabela(meta, 34),
      head: [['Código', 'Nome da Conta Contábil', 'Débito (R$)', 'Crédito (R$)']],
      body: corpo,
      headStyles: {
        fillColor: COR_CABECALHO_TABELA, textColor: [255, 255, 255],
        fontSize: 8.5, fontStyle: 'bold'
      },
      bodyStyles: { fontSize: 8, textColor: COR_TEXTO_TABELA, cellPadding: 2.2 },
      columnStyles: {
        0: { cellWidth: 28, halign: 'center' },
        1: { cellWidth: 84 },
        2: { cellWidth: 35, halign: 'right' },
        3: { cellWidth: 35, halign: 'right' }
      },
      didParseCell: (d) => {
        if (d.row.index === corpo.length - 1) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = fecha ? COR_OK_FUNDO : COR_ERRO_FUNDO;
          d.cell.styles.textColor = fecha ? COR_OK_TEXTO : COR_ERRO_TEXTO;
        }
      }
    });

    finalizar(doc, 'SaldosIniciais', meta);
  }

  function excelSaldosIniciais(meta, relatorio) {
    const linhas = (relatorio.linhas || []).map((l) => ({
      Conta: `${l.codigo} - ${l.nome}`,
      'Débito': l.debito || 0,
      'Crédito': l.credito || 0
    }));
    const t = relatorio.totais || {};
    linhas.push({});
    linhas.push({ Conta: 'TOTAIS DA ABERTURA', 'Débito': t.debitos || 0, 'Crédito': t.creditos || 0 });
    planilha(linhas, 'Saldos Iniciais', nomeArquivo('SaldosIniciais', meta.empresa, 'xlsx'),
      [50, 18, 18], [1, 2]);
  }

  // ======================================================== PLANO DE CONTAS
  // A API devolve "ativo" como booleano, mas 0/1 também aparece em alguns
  // drivers; só tratamos como desativada quando o valor é explicitamente falso.
  function situacaoConta(conta) {
    return conta.ativo === false || conta.ativo === 0 ? 'Desativada' : 'Ativa';
  }

  function naturezaConta(conta) {
    if (conta.natureza === 'D') return 'Devedora';
    if (conta.natureza === 'C') return 'Credora';
    return conta.natureza || '-';
  }

  function pdfPlanoContas(meta, contas) {
    const doc = novoDocumento();
    desenharCabecalho(doc, meta);

    const lista = contas || [];
    const corpo = lista.map((c) => [
      c.codigo, c.nome, c.tipo || '-', c.subtipo || '-',
      naturezaConta(c), situacaoConta(c)
    ]);
    const ativas = lista.filter((c) => situacaoConta(c) === 'Ativa').length;
    corpo.push(['', `TOTAL: ${lista.length} conta(s) — ${ativas} ativa(s)`, '', '', '', '']);

    tabela(doc, {
      startY: inicioTabela(meta, 34),
      head: [['Código', 'Nome da Conta', 'Tipo', 'Subtipo', 'Natureza', 'Situação']],
      body: corpo,
      headStyles: {
        fillColor: COR_CABECALHO_TABELA, textColor: [255, 255, 255],
        fontSize: 8, fontStyle: 'bold'
      },
      bodyStyles: { fontSize: 7.5, textColor: COR_TEXTO_TABELA, cellPadding: 2 },
      // A soma precisa caber em 182 mm (A4 menos as margens de 14 mm).
      columnStyles: {
        0: { cellWidth: 20, halign: 'center' },
        1: { cellWidth: 58 },
        2: { cellWidth: 30 },
        3: { cellWidth: 34 },
        4: { cellWidth: 20, halign: 'center' },
        5: { cellWidth: 20, halign: 'center' }
      },
      didParseCell: (d) => {
        if (d.row.index === corpo.length - 1) {
          d.cell.styles.fontStyle = 'bold';
          d.cell.styles.fillColor = COR_TOTAL;
        }
      }
    });

    finalizar(doc, 'PlanoDeContas', meta);
  }

  function excelPlanoContas(meta, contas) {
    const linhas = (contas || []).map((c) => ({
      'Número': c.codigo,
      'Nome da Conta': c.nome,
      Tipo: c.tipo || '',
      Subtipo: c.subtipo || '',
      Natureza: naturezaConta(c),
      'Situação': situacaoConta(c)
    }));
    planilha(linhas, 'Plano de Contas', nomeArquivo('PlanoDeContas', meta.empresa, 'xlsx'),
      [14, 42, 22, 26, 14, 14], []);
  }

  // ---------------------------------------------------------------- fachada
  function protegido(fn) {
    return function () {
      try {
        fn.apply(null, arguments);
      } catch (erro) {
        console.error('Falha ao exportar relatório:', erro);
        alert(erro.message || 'Não foi possível exportar o relatório.');
      }
    };
  }

  global.RelatorioExport = {
    moeda,
    dataBr,
    pdfDiario: protegido(pdfDiario),
    excelDiario: protegido(excelDiario),
    pdfRazao: protegido(pdfRazao),
    excelRazao: protegido(excelRazao),
    pdfBalancete: protegido(pdfBalancete),
    excelBalancete: protegido(excelBalancete),
    pdfBalanco: protegido(pdfBalanco),
    excelBalanco: protegido(excelBalanco),
    pdfDre: protegido(pdfDre),
    excelDre: protegido(excelDre),
    pdfDfc: protegido(pdfDfc),
    excelDfc: protegido(excelDfc),
    pdfSaldosIniciais: protegido(pdfSaldosIniciais),
    excelSaldosIniciais: protegido(excelSaldosIniciais),
    pdfPlanoContas: protegido(pdfPlanoContas),
    excelPlanoContas: protegido(excelPlanoContas)
  };
})(window);
