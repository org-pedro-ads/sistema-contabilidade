// Constantes e regras compartilhadas pelos relatórios contábeis.
// Qualquer mudança aqui altera Balanço, DRE e DFC ao mesmo tempo.

// Contas consideradas equivalentes de caixa para a DFC.
// A lista é fixa na v1; para incluir outra conta, altere aqui e documente.
const CONTAS_CAIXA = ['1.0.1', '1.0.2'];

// Ordem de apresentação dos grupos do Balanço Patrimonial.
const GRUPOS_ATIVO = [
  'Circulante',
  'Ativo Realizável a Longo Prazo',
  'Ativo Investimento',
  'Ativo Imobilizado',
  'Ativo Intangível',
  'Outros'
];

const GRUPOS_PASSIVO = [
  'Passivo Circulante',
  'Passivo Não Circulante',
  'Outros'
];

// Normaliza subtipos aceitos pelo cadastro para os grupos do Balanço.
function normalizarSubtipoAtivo(subtipo) {
  if (!subtipo) return 'Outros';
  if (GRUPOS_ATIVO.includes(subtipo)) return subtipo;
  return 'Outros';
}

function normalizarSubtipoPassivo(subtipo) {
  if (!subtipo) return 'Outros';
  if (subtipo === 'Circulante') return 'Passivo Circulante';
  if (subtipo === 'Não Circulante') return 'Passivo Não Circulante';
  if (GRUPOS_PASSIVO.includes(subtipo)) return subtipo;
  return 'Outros';
}

// Mapa explícito das contas do plano padrão para as linhas da DRE.
// Contas fora do mapa caem em "outras receitas" ou "outras despesas" e geram alerta.
const MAPA_DRE = {
  '6.0.1': 'receita_bruta',
  '6.0.2': 'receita_bruta',
  '6.0.3': 'receita_financeira',
  '5.0.1': 'custos',
  '5.0.2': 'custos',
  '5.0.3': 'custos',
  '5.1.1': 'despesas_operacionais',
  '5.1.2': 'despesas_operacionais',
  '5.1.3': 'despesas_operacionais',
  '5.1.5': 'despesas_operacionais',
  '5.2.1': 'despesas_operacionais',
  '5.1.4': 'despesas_financeiras',
  '5.3.0': 'irpj'
};

function classificarContaDre(conta) {
  const chave = MAPA_DRE[conta.codigo];
  if (chave) return { chave, mapeada: true };

  if (conta.tipo === 'Receita') return { chave: 'outras_receitas', mapeada: false };
  if (conta.tipo === 'Despesa') return { chave: 'outras_despesas', mapeada: false };
  return null;
}

// Contas de empréstimo/financiamento são classificadas como financiamento
// mesmo quando estão no passivo circulante (ex.: 3.0.4 Empréstimos Bancários CP).
const CONTAS_FINANCIAMENTO = ['3.0.4', '3.1.1', '4.0.1', '4.0.2', '4.0.3'];

function classificarAtividadeDfc(conta) {
  if (CONTAS_FINANCIAMENTO.includes(conta.codigo)) return 'financiamento';
  if (/empr[eé]stimo|financiamento/i.test(conta.nome || '')) return 'financiamento';
  if (conta.tipo === 'Patrimônio Líquido') return 'financiamento';

  if (conta.tipo === 'Ativo') {
    const subtiposInvestimento = [
      'Ativo Investimento',
      'Ativo Imobilizado',
      'Ativo Intangível',
      'Ativo Realizável a Longo Prazo'
    ];
    if (subtiposInvestimento.includes(conta.subtipo)) return 'investimento';
  }

  return 'operacional';
}

module.exports = {
  CONTAS_CAIXA,
  GRUPOS_ATIVO,
  GRUPOS_PASSIVO,
  normalizarSubtipoAtivo,
  normalizarSubtipoPassivo,
  classificarContaDre,
  classificarAtividadeDfc
};
