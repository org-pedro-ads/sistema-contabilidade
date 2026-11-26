/* ==========================================================================
   app-shell.js — cabeçalho e navegação compartilhados
   Uso: <div id="app-header"></div>
        <script src="js/auth.js"></script>
        <script src="js/app-shell.js"></script>
   ========================================================================== */

(function () {
  const GRUPOS = [
    {
      id: 'cadastros',
      rotulo: 'Cadastros',
      itens: [
        { href: 'plano-contas.html', rotulo: 'Plano de Contas' },
        { href: 'produtos.html', rotulo: 'Produtos' },
        { href: 'fornecedores.html', rotulo: 'Fornecedores' },
        { href: 'clientes.html', rotulo: 'Clientes' },
        { href: 'ativos.html', rotulo: 'Ativos' },
        { href: 'empresas.html', rotulo: 'Empresas' }
      ]
    },
    {
      id: 'movimentos',
      rotulo: 'Movimentos',
      itens: [
        { href: 'saldos-iniciais.html', rotulo: 'Saldos Iniciais' },
        { href: 'lancamentos.html', rotulo: 'Lançamentos' },
        { href: 'estoque.html', rotulo: 'Estoque' },
        { href: 'compras.html', rotulo: 'Compras' },
        { href: 'vendas.html', rotulo: 'Vendas' }
      ]
    },
    {
      id: 'livros',
      rotulo: 'Livros',
      itens: [
        { href: 'livro-diario.html', rotulo: 'Livro Diário' },
        { href: 'livro-razao.html', rotulo: 'Livro Razão' }
      ]
    },
    {
      id: 'relatorios',
      rotulo: 'Relatórios',
      itens: [
        { href: 'balancete.html', rotulo: 'Balancete' },
        { href: 'balanco-patrimonial.html', rotulo: 'Balanço Patrimonial' },
        { href: 'dre.html', rotulo: 'DRE' },
        { href: 'dfc.html', rotulo: 'DFC' }
      ]
    }
  ];

  const container = document.getElementById('app-header');
  if (!container) return;

  // Todas as páginas internas exigem sessão.
  if (window.Auth && !window.Auth.exigirSessao()) return;

  const paginaAtual = (window.location.pathname.split('/').pop() || 'dashboard.html').toLowerCase();

  function grupoDaPagina() {
    const grupo = GRUPOS.find((g) => g.itens.some((item) => item.href === paginaAtual));
    return grupo ? grupo.id : null;
  }

  const grupoAtivo = grupoDaPagina();

  const linksGrupos = GRUPOS.map((grupo) => {
    const ativo = grupo.id === grupoAtivo;
    const itens = grupo.itens.map((item) => {
      const itemAtivo = item.href === paginaAtual;
      return `<a href="${item.href}" class="nav__submenu-item${itemAtivo ? ' is-ativo' : ''}"${itemAtivo ? ' aria-current="page"' : ''}>${item.rotulo}</a>`;
    }).join('');

    return `
      <div class="nav__grupo${ativo ? ' is-ativo' : ''}" data-grupo="${grupo.id}">
        <button type="button" class="nav__grupo-botao" aria-expanded="false" aria-haspopup="true">
          ${grupo.rotulo}
        </button>
        <div class="nav__submenu">${itens}</div>
      </div>`;
  }).join('');

  const inicioAtivo = paginaAtual === 'dashboard.html' || paginaAtual === 'index.html' || paginaAtual === '';

  const header = document.createElement('header');
  header.className = 'app-header no-print';
  header.innerHTML = `
    <div class="app-header__barra">
      <a href="dashboard.html" class="app-header__marca" aria-label="LL Finance — início">
        <img src="assets/logo-completa.png" alt="LL Finance" class="app-header__logo">
      </a>

      <div class="app-header__empresa">
        <div class="app-header__empresa-info">
          <span class="app-header__rotulo">Empresa ativa</span>
          <span id="nome-empresa-ativa" class="app-header__nome">Nenhuma selecionada</span>
        </div>
        <a href="empresas.html" class="app-header__trocar">Trocar</a>
      </div>

      <div class="app-header__usuario">
        <span id="nome-usuario" class="app-header__usuario-nome"></span>
        <button type="button" id="btn-sair" class="app-header__sair">Sair</button>
      </div>

      <button type="button" class="app-header__toggle" aria-label="Abrir menu" aria-expanded="false" aria-controls="nav-principal">
        <span class="app-header__toggle-icone" aria-hidden="true">☰</span>
      </button>
    </div>

    <nav class="nav" id="nav-principal" aria-label="Navegação principal">
      <a href="dashboard.html" class="nav__item${inicioAtivo ? ' is-ativo' : ''}"${inicioAtivo ? ' aria-current="page"' : ''}>Início</a>
      ${linksGrupos}
    </nav>`;

  container.replaceWith(header);

  const botaoMenu = header.querySelector('.app-header__toggle');
  const iconeMenu = header.querySelector('.app-header__toggle-icone');
  const botoesGrupo = [...header.querySelectorAll('.nav__grupo-botao')];

  function fecharGrupos(excepto) {
    botoesGrupo.forEach((botao) => {
      const grupo = botao.parentElement;
      if (grupo === excepto) return;
      grupo.classList.remove('is-aberto');
      botao.setAttribute('aria-expanded', 'false');
    });
  }

  botoesGrupo.forEach((botao) => {
    botao.addEventListener('click', (evento) => {
      evento.stopPropagation();
      const grupo = botao.parentElement;
      const aberto = grupo.classList.toggle('is-aberto');
      botao.setAttribute('aria-expanded', String(aberto));
      fecharGrupos(grupo);
    });
  });

  botaoMenu.addEventListener('click', () => {
    const aberto = header.classList.toggle('is-menu-aberto');
    botaoMenu.setAttribute('aria-expanded', String(aberto));
    botaoMenu.setAttribute('aria-label', aberto ? 'Fechar menu' : 'Abrir menu');
    iconeMenu.textContent = aberto ? '✕' : '☰';
    if (!aberto) fecharGrupos();
  });

  document.addEventListener('click', (evento) => {
    if (!header.contains(evento.target)) fecharGrupos();
  });

  document.addEventListener('keydown', (evento) => {
    if (evento.key !== 'Escape') return;
    fecharGrupos();
    if (header.classList.contains('is-menu-aberto')) botaoMenu.click();
  });

  header.querySelector('#btn-sair').addEventListener('click', () => {
    if (window.Auth) window.Auth.sair();
  });

  // Mantém empresa ativa e usuário sincronizados com a sessão.
  function atualizarCabecalho() {
    const elementoEmpresa = document.getElementById('nome-empresa-ativa');
    const trocar = header.querySelector('.app-header__trocar');
    const elementoUsuario = document.getElementById('nome-usuario');

    const usuario = window.Auth ? window.Auth.usuario() : null;
    if (elementoUsuario) elementoUsuario.textContent = usuario ? usuario.nome : '';

    if (!elementoEmpresa) return;

    const empresa = window.Auth ? window.Auth.empresaAtiva() : null;

    if (empresa && empresa.id) {
      elementoEmpresa.textContent = empresa.nome || `Empresa ${empresa.id}`;
      elementoEmpresa.classList.remove('texto-tenue');
      trocar.textContent = 'Trocar';
    } else {
      elementoEmpresa.textContent = 'Nenhuma selecionada';
      elementoEmpresa.classList.add('texto-tenue');
      trocar.textContent = 'Selecionar';
    }
  }

  atualizarCabecalho();

  window.addEventListener('storage', (evento) => {
    if (['empresa_ativa', 'll_usuario'].includes(evento.key)) atualizarCabecalho();
  });

  document.addEventListener('empresa-ativa-alterada', atualizarCabecalho);
  document.addEventListener('sessao-atualizada', atualizarCabecalho);
})();
