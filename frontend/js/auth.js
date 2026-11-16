/* ==========================================================================
   auth.js — sessão, chamadas autenticadas e empresa ativa
   Uso: carregar antes de js/app-shell.js nas páginas internas.
   ========================================================================== */

(function () {
  const CHAVE_TOKEN = 'll_token';
  const CHAVE_USUARIO = 'll_usuario';
  const CHAVE_EMPRESAS = 'll_empresas';
  const CHAVE_EMPRESA_ATIVA = 'empresa_ativa';

  function apiBase() {
    if (window.API_BASE) return String(window.API_BASE).replace(/\/$/, '');
    if (window.location.protocol === 'file:') return 'http://localhost:3000/api/v1';

    const porta = window.location.port;
    const hostLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

    if (hostLocal && porta && porta !== '3000') {
      return 'http://localhost:3000/api/v1';
    }

    return `${window.location.origin}/api/v1`;
  }

  function lerJson(chave) {
    try {
      const valor = localStorage.getItem(chave);
      return valor ? JSON.parse(valor) : null;
    } catch (erro) {
      return null;
    }
  }

  const Auth = {
    apiBase,

    token() {
      return localStorage.getItem(CHAVE_TOKEN) || '';
    },

    usuario() {
      return lerJson(CHAVE_USUARIO);
    },

    empresas() {
      const empresas = lerJson(CHAVE_EMPRESAS);
      return Array.isArray(empresas) ? empresas : [];
    },

    temSessao() {
      return Boolean(this.token());
    },

    salvarSessao(dados) {
      localStorage.setItem(CHAVE_TOKEN, dados.token);
      localStorage.setItem(CHAVE_USUARIO, JSON.stringify(dados.usuario));
      localStorage.setItem(CHAVE_EMPRESAS, JSON.stringify(dados.empresas || []));

      const ativa = this.empresaAtiva();
      if (!ativa || !(dados.empresas || []).some((empresa) => empresa.id === ativa.id)) {
        localStorage.removeItem(CHAVE_EMPRESA_ATIVA);
      }
    },

    limparSessao() {
      localStorage.removeItem(CHAVE_TOKEN);
      localStorage.removeItem(CHAVE_USUARIO);
      localStorage.removeItem(CHAVE_EMPRESAS);
      localStorage.removeItem(CHAVE_EMPRESA_ATIVA);
    },

    async apiFetch(caminho, opcoes = {}) {
      const url = /^https?:\/\//i.test(caminho) ? caminho : `${apiBase()}${caminho.startsWith('/') ? '' : '/'}${caminho}`;
      const headers = { ...(opcoes.headers || {}) };
      const token = this.token();

      if (token) headers.Authorization = `Bearer ${token}`;
      if (opcoes.body && !headers['Content-Type']) headers['Content-Type'] = 'application/json';

      const resposta = await fetch(url, { ...opcoes, headers });

      // 401 no login/registro é credencial inválida, não sessão expirada.
      const ehRotaDeAcesso = /\/auth\/(login|registro)(\/|$)/.test(caminho);

      if (resposta.status === 401 && !ehRotaDeAcesso) {
        this.limparSessao();
        if (!window.location.pathname.endsWith('index.html') && window.location.pathname !== '/') {
          window.location.replace('index.html?expirado=1');
        }
        throw new Error('Sua sessão expirou. Entre novamente.');
      }

      const texto = await resposta.text();
      let dados = null;

      if (texto) {
        try {
          dados = JSON.parse(texto);
        } catch (erro) {
          dados = texto;
        }
      }

      if (!resposta.ok) {
        const mensagem = (dados && dados.error) || 'Não foi possível concluir a operação.';
        const erro = new Error(mensagem);
        erro.status = resposta.status;
        erro.dados = dados;
        throw erro;
      }

      return dados;
    },

    async login(email, senha) {
      const dados = await this.apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, senha })
      });
      this.salvarSessao(dados);
      return dados;
    },

    async registrar(payload) {
      const dados = await this.apiFetch('/auth/registro', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      this.salvarSessao(dados);
      return dados;
    },

    async carregarSessao() {
      const dados = await this.apiFetch('/auth/me');
      localStorage.setItem(CHAVE_USUARIO, JSON.stringify(dados.usuario));
      localStorage.setItem(CHAVE_EMPRESAS, JSON.stringify(dados.empresas || []));
      return dados;
    },

    async sair() {
      try {
        await this.apiFetch('/auth/logout', { method: 'POST' });
      } catch (erro) {
        // Sessão local é descartada mesmo que o servidor esteja indisponível.
      }
      this.limparSessao();
      window.location.replace('index.html');
    },

    // Redireciona visitantes já autenticados que abrirem a tela de login.
    async redirecionarSeAutenticado() {
      if (!this.temSessao()) return false;

      try {
        await this.carregarSessao();
        window.location.replace('dashboard.html');
        return true;
      } catch (erro) {
        this.limparSessao();
        return false;
      }
    },

    // Guard das páginas internas.
    exigirSessao() {
      if (!this.temSessao()) {
        window.location.replace('index.html');
        return false;
      }
      return true;
    },

    empresaAtiva() {
      const ativa = lerJson(CHAVE_EMPRESA_ATIVA);
      return ativa && ativa.id ? ativa : null;
    },

    definirEmpresaAtiva(id) {
      const empresa = this.empresas().find((item) => Number(item.id) === Number(id));
      if (!empresa) return null;

      const ativa = {
        id: Number(empresa.id),
        nome: empresa.nome,
        cnpj: empresa.cnpj || null,
        papel: empresa.papel || 'owner'
      };

      localStorage.setItem(CHAVE_EMPRESA_ATIVA, JSON.stringify(ativa));
      document.dispatchEvent(new CustomEvent('empresa-ativa-alterada'));
      return ativa;
    },

    // Escolhe automaticamente a primeira empresa quando não há uma ativa válida.
    garantirEmpresaAtiva() {
      const empresas = this.empresas();
      const ativa = this.empresaAtiva();

      if (ativa && empresas.some((empresa) => Number(empresa.id) === ativa.id)) {
        return this.definirEmpresaAtiva(ativa.id);
      }

      if (empresas.length > 0) {
        return this.definirEmpresaAtiva(empresas[0].id);
      }

      localStorage.removeItem(CHAVE_EMPRESA_ATIVA);
      return null;
    }
  };

  window.Auth = Auth;

  // Mantém as telas existentes funcionando sem alterar cada chamada: qualquer
  // requisição para a API recebe o token da sessão automaticamente.
  const fetchOriginal = window.fetch.bind(window);

  function urlDaApi(recurso) {
    try {
      const url = new URL(typeof recurso === 'string' ? recurso : recurso.url, window.location.href);
      const base = new URL(apiBase(), window.location.href);
      return url.origin === base.origin && url.pathname.startsWith('/api/v1/');
    } catch (erro) {
      return false;
    }
  }

  window.fetch = function (recurso, opcoes = {}) {
    const headers = new Headers(opcoes.headers || {});
    const token = Auth.token();

    if (token && urlDaApi(recurso) && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    return fetchOriginal(recurso, { ...opcoes, headers });
  };
})();

