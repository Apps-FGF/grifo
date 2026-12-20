/* G_rifo — app pessoal de conhecimento ("grifar = destacar o que importa"), by G./LAB. Mesma base do G/inga (apps-fgf/ginga, branch gh-pages).
 *
 * Duas formas de entrar:
 *  - Google: os dados ficam numa planilha "Grifo - dados" no Google Drive da pessoa.
 *    Permissão pedida: só drive.file = o app só enxerga os arquivos que ele mesmo criou.
 *  - Sem conta (neste aparelho): nome + PIN; os dados ficam só no navegador do aparelho,
 *    com backup/restauração por arquivo .json.
 * Não existe servidor nosso: o navegador conversa direto com o Google (ou com ninguém, no modo sem conta).
 *
 * Funciona sem internet: tudo é salvo primeiro no aparelho (fila de pendências)
 * e enviado para a planilha quando houver conexão.
 *
 * IMPORTANTE: o G/inga, o G+iro e o G_rifo moram no mesmo endereço (apps-fgf.github.io), então dividem o mesmo
 * localStorage. Por isso todas as chaves deste app começam com "grifo-".
 *
 * Para criar um módulo novo: adicione a aba em TABELAS (e em CHAVES),
 * e o app cria a aba nas planilhas que já existem na próxima sincronização.
 */
(function () {
  'use strict';

  const VERSAO = '0.5.0';

  // app travado sem zoom (o iOS ignora user-scalable=no no Safari, então bloqueia o gesto de pinça aqui)
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((ev) => document.addEventListener(ev, (e) => e.preventDefault(), { passive: false }));
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || (e.scale !== undefined && e.scale !== 1)) e.preventDefault(); }, { passive: false });

  // ---------- Estrutura da planilha ----------
  const NOME_PLANILHA = 'Grifo - dados';
  const TABELAS = {
    // grifos: tipo = nota | citacao | link | ideia. fonte e colecao guardam o nome da época
    // (apagar ou renomear o cadastro depois não muda o passado). tags = "foco, hábitos". favorito = 1 ou 0.
    // criado_em não muda ao editar (é a data do grifo); registrado_em é a data da última alteração.
    // pasta_id/pasta (0.4.0) ficam no fim: colunas novas sempre entram no fim, para não desalinhar as linhas antigas
    Grifos: ['id', 'tipo', 'titulo', 'texto', 'fonte_id', 'fonte', 'pagina', 'link', 'colecao_id', 'colecao', 'tags', 'favorito', 'criado_em', 'registrado_em', 'pasta_id', 'pasta'],
    // fontes: de onde veio o grifo. tipo = livro | artigo | video | podcast | curso | site | outro
    Fontes: ['id', 'titulo', 'tipo', 'autor', 'link', 'registrado_em'],
    // coleções: para separar os assuntos
    Colecoes: ['id', 'nome', 'registrado_em', 'icone'],
    // pastas dentro das coleções (um nível só)
    Pastas: ['id', 'nome', 'colecao_id', 'icone', 'registrado_em'],
    // escolhas da pessoa (chave/valor; vale a linha mais recente de cada chave)
    Preferencias: ['id', 'chave', 'valor', 'registrado_em'],
  };
  // nome da lista no aparelho para cada aba
  const CHAVES = { Grifos: 'grifos', Fontes: 'fontes', Colecoes: 'colecoes', Pastas: 'pastas', Preferencias: 'prefs' };
  const NUMEROS = { Grifos: ['favorito'] };
  const TEXTOS = { Grifos: ['titulo', 'texto', 'pagina', 'tags'], Fontes: ['titulo', 'autor'], Colecoes: ['nome'], Pastas: ['nome'] }; // continuam texto mesmo que pareçam número

  const cfg = window.GRIFO_CONFIG || {};
  const temGoogle = !!cfg.googleClientId; // sem ID do Google, só existe a opção "sem conta"
  // Só o Drive, e só os arquivos criados pelo app. Sem openid/email: assim o Google mostra uma tela só.
  const ESCOPOS = 'https://www.googleapis.com/auth/drive.file';

  // ---------- Utilidades ----------
  const $ = (id) => document.getElementById(id);
  const dd = (n) => String(n).padStart(2, '0');
  const iso = (d) => d.getFullYear() + '-' + dd(d.getMonth() + 1) + '-' + dd(d.getDate());
  const hoje = () => iso(new Date());
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const nomeMes = (ym) => { const [a, m] = ym.split('-'); const t = MESES[Number(m) - 1]; return t.charAt(0).toUpperCase() + t.slice(1) + ' ' + a; };
  const novoId = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
  const base = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; };
  const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

  const guardar = {
    ler(k, padrao) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : padrao; } catch (e) { return padrao; } },
    gravar(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sem armazenamento */ } },
    apagar(k) { try { localStorage.removeItem(k); } catch (e) { /* */ } },
  };

  // aviso rápido (erros e dicas), logo acima do menu
  let avisoTimer;
  function avisar(txt) {
    const a = $('aviso'); a.textContent = txt; a.classList.add('ver');
    clearTimeout(avisoTimer); avisoTimer = setTimeout(() => a.classList.remove('ver'), 2600);
  }

  // ---------- Sessão: quem está usando e de que forma ----------
  // sessao = { modo: 'google' } | { modo: 'local', id }   (fica até a pessoa tocar em Sair)
  const CHAVE_TOKEN = 'grifo-token';
  const CHAVE_CONTA = 'grifo-conta';
  const CHAVE_LOCAIS = 'grifo-locais'; // usuários sem conta deste aparelho: [{ id, nome, sal, pin }]
  let sessao = guardar.ler('grifo-sessao', null);
  const ehGoogle = () => !!(sessao && sessao.modo === 'google');
  const ehLocal = () => !!(sessao && sessao.modo === 'local');
  let locais = guardar.ler(CHAVE_LOCAIS, []);
  const usuarioLocal = () => (ehLocal() ? locais.find((u) => u.id === sessao.id) : null);
  function definirSessao(s) { sessao = s; if (s) guardar.gravar('grifo-sessao', s); else guardar.apagar('grifo-sessao'); }

  // ---------- Dados no aparelho (cópia + fila de pendências para o Drive) ----------
  // Google: 'grifo-dados'. Sem conta: 'grifo-local-<id>' (um por usuário do aparelho).
  const chaveDados = () => (ehGoogle() ? 'grifo-dados' : ehLocal() ? 'grifo-local-' + sessao.id : null);
  const estadoVazio = () => { const e = { fila: [] }; Object.values(CHAVES).forEach((k) => { e[k] = []; }); return e; };
  let estado = estadoVazio();
  function carregarEstado() {
    estado = Object.assign(estadoVazio(), chaveDados() ? guardar.ler(chaveDados(), {}) : {});
    estado.fila = estado.fila.filter((f) => TABELAS[f.tabela]); // abas que deixaram de existir
  }
  const salvarEstado = () => { if (chaveDados()) guardar.gravar(chaveDados(), estado); };
  const listaDe = (tabela) => estado[CHAVES[tabela]];

  let emLote = false; // registrando muitos itens de uma vez: grava no aparelho só no fim
  function registrar(tabela, item) {
    listaDe(tabela).push(item);
    if (ehGoogle()) estado.fila.push({ op: 'add', tabela, item });
    if (!emLote) salvarEstado();
  }
  function emLoteDe(fn) { emLote = true; try { fn(); } finally { emLote = false; salvarEstado(); } }
  function remover(tabela, id) {
    estado[CHAVES[tabela]] = listaDe(tabela).filter((r) => r.id !== id);
    if (ehGoogle()) {
      const antes = estado.fila.length;
      // se ainda não tinha subido para a planilha, basta tirar da fila
      estado.fila = estado.fila.filter((f) => !(f.op === 'add' && f.item.id === id));
      if (estado.fila.length === antes) estado.fila.push({ op: 'del', tabela, id });
    }
    salvarEstado();
  }

  // troca vários itens (mesmo id) de uma vez: primeiro todos os "apagar", depois todos os "incluir"
  function substituirVarios(tabela, itens) {
    if (!itens.length) return;
    const ids = {}; itens.forEach((x) => { ids[x.id] = 1; });
    estado[CHAVES[tabela]] = listaDe(tabela).filter((r) => !ids[r.id]);
    if (ehGoogle()) {
      const naFila = {}; estado.fila.forEach((f) => { if (f.op === 'add' && ids[f.item.id]) naFila[f.item.id] = 1; });
      estado.fila = estado.fila.filter((f) => !(f.op === 'add' && ids[f.item.id]));
      itens.forEach((x) => { if (!naFila[x.id]) estado.fila.push({ op: 'del', tabela, id: x.id }); });
    }
    itens.forEach((x) => { listaDe(tabela).push(x); if (ehGoogle()) estado.fila.push({ op: 'add', tabela, item: x }); });
    salvarEstado();
  }

  // ---------- Preferências (aba Preferencias: vale a linha mais recente de cada chave) ----------
  function pref(chave, padrao) {
    const ps = estado.prefs.filter((x) => x.chave === chave).sort((a, b) => (a.registrado_em < b.registrado_em ? -1 : 1));
    return ps.length ? String(ps[ps.length - 1].valor) : padrao;
  }
  function definirPref(chave, valor) {
    estado.prefs.filter((x) => x.chave === chave).forEach((x) => remover('Preferencias', x.id));
    registrar('Preferencias', { id: novoId(), chave, valor: String(valor), registrado_em: new Date().toISOString() });
  }

  // ---------- Login com Google (redirecionamento, funciona no app da tela de início) ----------
  let token = guardar.ler(CHAVE_TOKEN, null);     // { valor, expira }
  let conta = guardar.ler(CHAVE_CONTA, null);     // { email }
  const tokenValido = () => token && token.expira > Date.now() + 60000;

  function irParaGoogle(silencioso) {
    const st = novoId();
    try { sessionStorage.setItem('grifo-state', st); } catch (e) { /* */ }
    const p = new URLSearchParams({
      client_id: cfg.googleClientId,
      redirect_uri: base(),
      response_type: 'token',
      scope: ESCOPOS,
      state: st,
    });
    if (conta && conta.email) p.set('login_hint', conta.email);
    if (silencioso) p.set('prompt', 'none');
    else if (!conta) p.set('prompt', 'select_account');
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + p.toString());
  }

  // Volta do Google: o token vem depois do "#" no endereço
  function lerRetornoDoGoogle() {
    if (!location.hash || location.hash.length < 2) return null;
    const h = new URLSearchParams(location.hash.slice(1));
    if (!h.has('access_token') && !h.has('error')) return null;
    history.replaceState(null, '', base());
    let esperado = null;
    try { esperado = sessionStorage.getItem('grifo-state'); sessionStorage.removeItem('grifo-state'); } catch (e) { /* */ }
    if (h.get('state') !== esperado) return { erro: 'state' };
    if (h.has('error')) return { erro: h.get('error') };
    if (!String(h.get('scope') || '').includes('drive.file')) return { erro: 'sem_drive' };
    token = { valor: h.get('access_token'), expira: Date.now() + Number(h.get('expires_in') || 3600) * 1000, escopos: h.get('scope') || '' };
    guardar.gravar(CHAVE_TOKEN, token);
    return { ok: true };
  }

  function sair() {
    if (ehGoogle()) {
      if (token) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(token.valor), { method: 'POST' }).catch(() => {});
      token = null; conta = null;
      [CHAVE_TOKEN, CHAVE_CONTA, chaveDados(), 'grifo-planilha', 'grifo-renovou', 'grifo-sinc'].forEach(guardar.apagar);
    }
    // sem conta: os dados continuam no aparelho, só fecha a sessão
    const eraLocal = ehLocal();
    definirSessao(null);
    estado = estadoVazio();
    mostrar('login');
    if (eraLocal) abrirLoginLocal();
  }

  // ---------- Google Drive / Sheets ----------
  class ErroGoogle extends Error { constructor(status, msg) { super(msg); this.status = status; } }

  async function google(url, opcoes) {
    opcoes = opcoes || {};
    const r = await fetch(url, {
      method: opcoes.method || 'GET',
      headers: Object.assign({ Authorization: 'Bearer ' + token.valor }, opcoes.body ? { 'Content-Type': 'application/json' } : {}),
      body: opcoes.body ? JSON.stringify(opcoes.body) : undefined,
    });
    if (!r.ok) {
      let msg = r.status + '';
      try { const j = await r.json(); msg = (j.error && (j.error.message || j.error)) || msg; } catch (e) { /* */ }
      throw new ErroGoogle(r.status, msg);
    }
    return r.status === 204 ? null : r.json();
  }
  const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets';
  const DRIVE = 'https://www.googleapis.com/drive/v3/files';
  const faixa = (aba, resto) => encodeURIComponent("'" + aba + "'" + (resto || ''));

  let planilha = guardar.ler('grifo-planilha', null); // { id, abas: {nome: sheetId} }

  async function achaOuCriaPlanilha() {
    if (planilha && planilha.id) {
      try { await carregaAbas(planilha.id); return; }
      catch (e) { if (e.status !== 404 && e.status !== 403) throw e; planilha = null; }
    }
    const q = "name='" + NOME_PLANILHA + "' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false";
    const r = await google(DRIVE + '?q=' + encodeURIComponent(q) + '&fields=files(id)&orderBy=createdTime&pageSize=1');
    if (r.files && r.files.length) { await carregaAbas(r.files[0].id); return; }

    const nova = await google(SHEETS, { method: 'POST', body: {
      properties: { title: NOME_PLANILHA, locale: 'pt_BR' },
      sheets: Object.keys(TABELAS).map((t) => ({ properties: { title: t, gridProperties: { frozenRowCount: 1 } } })),
    } });
    await google(SHEETS + '/' + nova.spreadsheetId + '/values:batchUpdate', { method: 'POST', body: {
      valueInputOption: 'RAW',
      data: Object.keys(TABELAS).map((t) => ({ range: "'" + t + "'!A1", values: [TABELAS[t]] })),
    } });
    await carregaAbas(nova.spreadsheetId);
  }

  async function carregaAbas(id) {
    const r = await google(SHEETS + '/' + id + '?fields=properties.title,sheets.properties(sheetId,title)');
    const abas = {};
    r.sheets.forEach((s) => { abas[s.properties.title] = s.properties.sheetId; });
    // módulo novo no app? cria a aba que falta
    const faltando = Object.keys(TABELAS).filter((t) => !(t in abas));
    if (faltando.length) {
      const add = await google(SHEETS + '/' + id + ':batchUpdate', { method: 'POST', body: {
        requests: faltando.map((t) => ({ addSheet: { properties: { title: t, gridProperties: { frozenRowCount: 1 } } } })),
      } });
      add.replies.forEach((rep) => { abas[rep.addSheet.properties.title] = rep.addSheet.properties.sheetId; });
      await google(SHEETS + '/' + id + '/values:batchUpdate', { method: 'POST', body: {
        valueInputOption: 'RAW', data: faltando.map((t) => ({ range: "'" + t + "'!A1", values: [TABELAS[t]] })),
      } });
    }
    // colunas novas em abas antigas: atualiza a linha de títulos (uma vez por versão do app)
    const versao = Object.keys(TABELAS).map((t) => t + ':' + TABELAS[t].length).join(',');
    if (!planilha || planilha.id !== id || planilha.cab !== versao) {
      const nomes = Object.keys(TABELAS).filter((t) => faltando.indexOf(t) < 0);
      if (nomes.length) {
        const r1 = await google(SHEETS + '/' + id + '/values:batchGet?' + nomes.map((t) => 'ranges=' + faixa(t, '!1:1')).join('&'));
        const corrigir = nomes.filter((t, i) => ((r1.valueRanges[i].values || [[]])[0] || []).join('|') !== TABELAS[t].join('|'));
        if (corrigir.length) {
          await google(SHEETS + '/' + id + '/values:batchUpdate', { method: 'POST', body: {
            valueInputOption: 'RAW', data: corrigir.map((t) => ({ range: "'" + t + "'!A1", values: [TABELAS[t]] })),
          } });
        }
      }
    }
    planilha = { id, abas, cab: versao, nome: (r.properties && r.properties.title) || NOME_PLANILHA };
    guardar.gravar('grifo-planilha', planilha);
  }

  const paraLinha = (tabela, item) => TABELAS[tabela].map((c) => (item[c] === undefined ? '' : item[c]));
  function deLinha(tabela, linha) {
    const o = {};
    TABELAS[tabela].forEach((c, i) => { o[c] = linha[i] === undefined ? '' : linha[i]; });
    // se alguém editou a planilha à mão, a data pode ter virado número de série
    if (typeof o.dia === 'number') o.dia = iso(new Date(Date.UTC(1899, 11, 30) + o.dia * 86400000 + 43200000));
    (NUMEROS[tabela] || []).forEach((c) => { if (o[c] !== '') o[c] = Number(String(o[c]).replace(',', '.')) || 0; });
    (TEXTOS[tabela] || []).forEach((c) => { o[c] = String(o[c]); });
    return o;
  }

  // Envia a fila para a planilha. Registros seguidos da mesma aba vão juntos numa chamada só.
  // Envio RAW: o que a pessoa escreveu vai como texto puro (um texto que começa com "=" não vira fórmula).
  async function enviarFila() {
    while (estado.fila.length) {
      const f = estado.fila[0];
      let n = 1;
      while (n < estado.fila.length && n < 300 && estado.fila[n].op === f.op && estado.fila[n].tabela === f.tabela) n++;
      const lote = estado.fila.slice(0, n);
      if (f.op === 'add') {
        await google(SHEETS + '/' + planilha.id + '/values/' + faixa(f.tabela, '!A1') + ':append?valueInputOption=RAW&insertDataOption=INSERT_ROWS',
          { method: 'POST', body: { values: lote.map((x) => paraLinha(x.tabela, x.item)) } });
      } else {
        const col = await google(SHEETS + '/' + planilha.id + '/values/' + faixa(f.tabela, '!A:A'));
        const ids = (col.values || []).map((l) => l[0]);
        const linhas = lote.map((x) => ids.lastIndexOf(x.id)).filter((i) => i > 0)
          .filter((i, k, arr) => arr.indexOf(i) === k).sort((x, y) => y - x); // de baixo para cima
        if (linhas.length) {
          await google(SHEETS + '/' + planilha.id + ':batchUpdate', { method: 'POST', body: {
            requests: linhas.map((i) => ({ deleteDimension: { range: { sheetId: planilha.abas[f.tabela], dimension: 'ROWS', startIndex: i, endIndex: i + 1 } } })),
          } });
        }
      }
      estado.fila.splice(0, n);
      salvarEstado();
    }
  }

  async function baixarTudo() {
    const nomes = Object.keys(TABELAS);
    const r = await google(SHEETS + '/' + planilha.id + '/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&' +
      nomes.map((t) => 'ranges=' + faixa(t, '!A2:' + String.fromCharCode(64 + TABELAS[t].length))).join('&'));
    const dados = {};
    nomes.forEach((t, i) => { dados[t] = (r.valueRanges[i].values || []).filter((l) => l[0]).map((l) => deLinha(t, l)); });
    // reaplica o que foi registrado enquanto baixava (ainda na fila)
    estado.fila.forEach((f) => {
      if (!dados[f.tabela]) return;
      if (f.op === 'add') dados[f.tabela].push(f.item);
      else dados[f.tabela] = dados[f.tabela].filter((x) => x.id !== f.id);
    });
    // mesmo id repetido (ex.: dois aparelhos criaram a mesma coleção pronta): fica só o último
    nomes.forEach((t) => {
      const vistos = {}; dados[t].forEach((x, k) => { vistos[x.id] = k; });
      estado[CHAVES[t]] = dados[t].filter((x, k) => vistos[x.id] === k);
    });
    salvarEstado();
  }

  // ---------- Sincronização ----------
  let sincronizando = false;
  let ultimoErro = '';
  async function sincronizar() {
    if (!ehGoogle() || sincronizando) return;
    if (!navigator.onLine) { atualizarStatus(); return; }
    if (!tokenValido()) {
      // renova o acesso sem perguntar nada (no máximo uma vez a cada 2 minutos)
      const ult = Number(guardar.ler('grifo-renovou', 0));
      if (Date.now() - ult > 120000) { guardar.gravar('grifo-renovou', Date.now()); irParaGoogle(true); }
      else { ultimoErro = 'Toque em "Sincronizar" para entrar de novo no Google.'; atualizarStatus(); }
      return;
    }
    sincronizando = true; atualizarStatus();
    try {
      if (!conta || !conta.email) {
        // e-mail e nome vêm do próprio Drive (não precisa pedir a permissão de e-mail ao Google)
        const u = await google('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress,displayName)');
        conta = { email: u.user.emailAddress, nome: u.user.displayName || '' }; guardar.gravar(CHAVE_CONTA, conta);
      }
      await achaOuCriaPlanilha();
      await enviarFila();
      await baixarTudo();
      continuarMigracao(); // veio do modo sem conta: junta os dados do aparelho aos do Drive
      semearColecoes();    // primeira vez desta conta: coleções prontas (sobem na próxima volta)
      ultimoErro = '';
      guardar.gravar('grifo-sinc', Date.now());
    } catch (e) {
      if (e.status === 401) { token = null; guardar.apagar(CHAVE_TOKEN); }
      ultimoErro = e.status === 403 ? 'O Google recusou o acesso à planilha.' : 'Não consegui sincronizar agora. Tento de novo depois.';
      console.error(e);
    } finally {
      sincronizando = false;
      concluirMigracao();
      desenhar(); atualizarStatus();
      if (!ultimoErro && estado.fila.length) setTimeout(sincronizar, 500);
    }
  }

  // ---------- Linha de status embaixo dos ícones do menu ----------
  let salvoTxt = '';
  let mostrandoSalvo = false;
  let salvoTimer = null;
  function salvou(txt) {
    salvoTxt = txt || ''; mostrandoSalvo = true;
    clearTimeout(salvoTimer); salvoTimer = null;
    if (!ehGoogle()) salvoTimer = setTimeout(esconderSalvo, 3200);
    desenhar(); atualizarStatus(); sincronizar();
  }
  function esconderSalvo() { mostrandoSalvo = false; salvoTimer = null; atualizarStatus(); }

  function atualizarStatus() {
    const st = $('menu-status');
    let txt = '', cls = '', acao = null;
    const pre = salvoTxt ? salvoTxt + ' · ' : '';
    if (ehGoogle()) {
      const pend = estado.fila.length;
      if (!navigator.onLine && pend) { txt = 'Sem internet · ' + pend + (pend === 1 ? ' registro guardado' : ' registros guardados') + ' no aparelho, vão para o Drive depois'; cls = 'pend'; }
      else if (ultimoErro) { txt = ultimoErro; cls = 'pend'; acao = ['Sincronizar', () => { guardar.apagar('grifo-renovou'); irParaGoogle(false); }]; }
      else if (mostrandoSalvo && (sincronizando || pend)) { txt = pre + 'Salvando no seu Google Drive…'; cls = 'salvando'; }
      else if (mostrandoSalvo) {
        txt = pre + '✓ Salvo no seu Google Drive'; cls = 'ok';
        if (!salvoTimer) salvoTimer = setTimeout(esconderSalvo, 3000);
      }
    } else if (ehLocal() && mostrandoSalvo) { txt = pre + '✓ Salvo neste aparelho'; cls = 'ok'; }
    st.innerHTML = '';
    st.className = 'menu-status' + (txt ? ' ver ' + cls : '');
    if (!txt) return;
    st.appendChild(el('span', '', txt));
    if (acao) { const b = el('button', 'link', acao[0]); b.type = 'button'; b.onclick = acao[1]; st.appendChild(b); }
  }

  // ---------- Telas e menu ----------
  function mostrar(tela) {
    $('tela-login').classList.toggle('escondido', tela !== 'login');
    $('tela-boas-vindas').classList.toggle('escondido', tela !== 'boas-vindas');
    $('tela-app').classList.toggle('escondido', tela !== 'app');
    window.scrollTo(0, 0); $('conteudo').scrollTop = 0;
  }
  $('btn-google').onclick = () => { $('msg-login').className = 'msg'; $('msg-login').textContent = 'Abrindo o Google…'; irParaGoogle(false); };
  $('btn-sair').onclick = () => {
    if (ehGoogle() && estado.fila.length && !confirm('Há ' + estado.fila.length + ' registro(s) que ainda não subiram para o Drive e serão perdidos. Sair mesmo assim?')) return;
    sair();
  };

  // nome: [título, ícone, tela pai (para o botão voltar), bloco da página]
  const SECOES = {
    home: ['Grifo', 'logo'],
    biblioteca: ['Biblioteca', 'biblio'],
    perfil: ['Perfil', 'perfil'],
    'cad-fonte': ['Fontes', 'fonte', 'home', 'cadastro'],
    'cad-colecao': ['Coleções', 'colecao', 'home', 'cadastro'],
    colecao: ['Coleção', 'colecao', 'biblioteca'],
    pasta: ['Pasta', 'colecao', 'colecao'],
  };
  // aba do menu que fica acesa em cada tela
  const MENU_DE = (n) => (SECOES[n][2] ? MENU_DE(SECOES[n][2]) : n);
  let secao = guardar.ler('grifo-secao', 'home');
  // coleção e pasta abertas na Biblioteca
  let colecaoAtual = guardar.ler('grifo-colecao-aberta', '');
  let pastaAtual = guardar.ler('grifo-pasta-aberta', '');
  function abrirColecao(id) { colecaoAtual = id; pastaAtual = ''; guardar.gravar('grifo-colecao-aberta', id); irPara('colecao'); }
  function abrirPastaTela(id) { pastaAtual = id; guardar.gravar('grifo-pasta-aberta', id); irPara('pasta'); }
  if (!SECOES[secao]) secao = 'home';

  function irPara(nome) {
    fecharFolha();
    secao = SECOES[nome] ? nome : 'home';
    guardar.gravar('grifo-secao', secao);
    const [titulo, icone, pai, bloco] = SECOES[secao];
    document.querySelectorAll('[data-secao]').forEach((s) => s.classList.toggle('escondido', s.dataset.secao !== (bloco || secao)));
    document.querySelectorAll('nav [data-ir]').forEach((b) => {
      const ativo = b.dataset.ir === MENU_DE(secao);
      b.classList.toggle('ativo', ativo);
      b.setAttribute('aria-current', ativo ? 'page' : 'false');
    });
    if (secao === 'home') $('titulo-secao').innerHTML = '<span class="wordmark">G<span class="simbolo">_</span>rifo</span>';
    else $('titulo-secao').textContent = titulo;
    $('ic-secao').innerHTML = '<svg' + (icone === 'logo' ? ' class="logo"' : '') + '><use href="#i-' + icone + '"/></svg>';
    // coleção e pasta: título e ícone são os da coleção/pasta aberta
    if (secao === 'colecao' || secao === 'pasta') {
      const c = colecaoPorId(colecaoAtual); const p = pastaPorId(pastaAtual);
      if (!c || (secao === 'pasta' && (!p || p.colecao_id !== c.id))) { irPara(c ? 'colecao' : 'biblioteca'); return; }
      const alvo = secao === 'pasta' ? p : c;
      $('titulo-secao').textContent = alvo.nome; document.title = alvo.nome + ' · Grifo';
      $('ic-secao').innerHTML = svgIcone(secao === 'pasta' ? iconePasta(p) : iconeColecao(c));
    }
    $('voltar').classList.toggle('escondido', !pai);
    if (secao !== 'colecao' && secao !== 'pasta') document.title = secao === 'home' ? 'Grifo' : titulo + ' · Grifo';
    $('conteudo').scrollTop = 0;
    desenhar();
  }
  document.querySelectorAll('[data-ir]').forEach((b) => { b.onclick = () => irPara(b.dataset.ir); });
  $('voltar').onclick = () => irPara(SECOES[secao][2] || 'home');

  // botões (i): mostram/escondem a explicação
  document.querySelectorAll('[data-info]').forEach((b) => {
    b.setAttribute('aria-expanded', 'false');
    b.onclick = () => {
      const t = $(b.dataset.info); const abrir = t.classList.contains('escondido');
      t.classList.toggle('escondido', !abrir); b.setAttribute('aria-expanded', String(abrir));
    };
  });

  // ---------- Folha que sobe de baixo (lançamento e cadastros) ----------
  let aoFecharFolha = null;
  function abrirFolha(titulo, montar, aoFechar) {
    $('folha-titulo').textContent = titulo;
    const c = $('folha-corpo'); c.innerHTML = ''; c.scrollTop = 0;
    aoFecharFolha = aoFechar || null;
    montar(c);
    $('folha').classList.remove('escondido');
  }
  function fecharFolha() {
    if ($('folha').classList.contains('escondido')) return;
    $('folha').classList.add('escondido'); $('folha-corpo').innerHTML = '';
    const f = aoFecharFolha; aoFecharFolha = null; if (f) f();
  }
  $('folha-fechar').onclick = fecharFolha;
  $('folha-fundo').onclick = fecharFolha;
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') fecharFolha(); });

  // campos de formulário
  function campo(form, rotulo, tag, attrs, valor) {
    const l = el('label', '', rotulo); const i = el(tag);
    Object.keys(attrs || {}).forEach((k) => { if (k === 'opcoes') return; i.setAttribute(k, attrs[k]); });
    if (tag === 'select') (attrs.opcoes || []).forEach((o) => { const op = el('option', '', Array.isArray(o) ? o[1] : o); op.value = Array.isArray(o) ? o[0] : o; i.appendChild(op); });
    if (valor !== undefined && valor !== null) i.value = valor;
    l.appendChild(i); form.appendChild(l);
    return i;
  }
  function segmentado(opcoes, valor, aoMudar) {
    const box = el('div', 'segmentado');
    opcoes.forEach(([v, txt]) => {
      const b = el('button', '', txt); b.type = 'button'; b.dataset.v = v;
      b.setAttribute('aria-pressed', String(v === valor));
      b.onclick = () => { box.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); aoMudar(v); };
      box.appendChild(b);
    });
    return box;
  }

  // ---------- Ícones de coleções e pastas (traço fino, como os ícones de projetos) ----------
  const ICONES = {
    pasta: '<path d="M3.5 6.5a1 1 0 0 1 1-1h4.8l2 2.2h8.2a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z"/>',
    livro: '<path d="M12 6.5C10 5 7.2 4.5 3.5 4.8v13.6c3.7-.3 6.5.2 8.5 1.6 2-1.4 4.8-1.9 8.5-1.6V4.8C16.8 4.5 14 5 12 6.5zM12 6.5V20"/>',
    estudos: '<path d="M2.5 9.5 12 5l9.5 4.5L12 14zM6.5 11.5V16c1.5 1.6 3.4 2.4 5.5 2.4s4-.8 5.5-2.4v-4.5M21.5 9.5v5"/>',
    trabalho: '<rect x="3.5" y="7.5" width="17" height="12" rx="1.8"/><path d="M9 7.5V5.8A1.3 1.3 0 0 1 10.3 4.5h3.4A1.3 1.3 0 0 1 15 5.8v1.7M3.5 12.5h17"/>',
    ideia: '<path d="M9 17.5h6M10 20.5h4M12 3.5a6 6 0 0 0-3.5 10.9c.4.3.5.7.5 1.1v.5h6v-.5c0-.4.1-.8.5-1.1A6 6 0 0 0 12 3.5z"/>',
    coracao: '<path d="M12 19.5s-7.5-4.4-7.5-10A4 4 0 0 1 12 7.3a4 4 0 0 1 7.5 2.2c0 5.6-7.5 10-7.5 10z"/>',
    estrela: '<path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/>',
    codigo: '<path d="m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5M13.5 5.5l-3 13"/>',
    ciencia: '<ellipse cx="12" cy="12" rx="8.5" ry="3.4"/><ellipse cx="12" cy="12" rx="8.5" ry="3.4" transform="rotate(60 12 12)"/><ellipse cx="12" cy="12" rx="8.5" ry="3.4" transform="rotate(120 12 12)"/>',
    globo: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.3 2.4 3.4 5.2 3.4 8.5S14.3 18.1 12 20.5c-2.3-2.4-3.4-5.2-3.4-8.5S9.7 5.9 12 3.5z"/>',
    musica: '<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.8" cy="17.5" r="2.3"/><circle cx="16.8" cy="15.5" r="2.3"/>',
    camera: '<path d="M4.5 8h3l1.5-2.5h6L16.5 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13" r="3.4"/>',
    foguete: '<path d="M14 4.5c3-.8 5.3-.6 5.5-.5.1.2.3 2.5-.5 5.5-1 3.5-4 6.2-7 7.5l-3-3c1.3-3 4-6 7.5-7z"/><circle cx="15" cy="9" r="1.5"/><path d="M9 13.5 6 14l-2 2.5 3.5.5M10.5 15l-.5 3 2.5-2-.5-3.5M5 19l2-2"/>',
    alvo: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>',
    caneta: '<path d="M15.5 4.5 19.5 8.5 9 19H5v-4z"/><path d="m13.5 6.5 4 4"/>',
    cafe: '<path d="M4.5 9.5h12v5a5 5 0 0 1-5 5h-2a5 5 0 0 1-5-5zM16.5 11h1.3a2.2 2.2 0 0 1 0 4.4h-1.6M8 3.5c-.6 1 .6 1.5 0 2.5M11.5 3.5c-.6 1 .6 1.5 0 2.5"/>',
    casa: '<path d="M3.5 10.8 12 3.8l8.5 7V20a1 1 0 0 1-1 1H15v-6.2H9V21H4.5a1 1 0 0 1-1-1z"/>',
    viagem: '<path d="M10.5 13.5 4 12l-1-1.5 2-.5 5 1 4-5c1-1.2 3.5-2 4.5-1.5.5 1-.3 3.5-1.5 4.5l-5 4 1 5-.5 2-1.5-1z"/>',
    conversa: '<path d="M4.5 5.5h15a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-9l-4.5 3.5v-3.5h-1.5a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1z"/>',
    grafico: '<path d="M4 20.5h16M6.5 17v-5M11 17V7M15.5 17v-7.5M20 17V4.5"/>',
    ferramenta: '<path d="M14.5 4a4.5 4.5 0 0 0-4.2 6.1L4 16.4 7.6 20l6.3-6.3A4.5 4.5 0 0 0 20 9.5l-2.8 2.8-2.9-.6-.6-2.9L16.5 6a4.5 4.5 0 0 0-2-2z"/>',
    planta: '<path d="M12 20.5V11M12 11c0-4 2.5-6.5 7-6.5 0 4.5-2.5 7-7 6.5zM12 14c0-3-2-5-5.5-5 0 3.5 2 5.5 5.5 5z"/>',
    arte: '<path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.2 0 1.8-.8 1.8-1.7 0-1.4-1.3-1.6-1.3-2.8 0-1 .8-1.6 1.8-1.6h2.2a4 4 0 0 0 4-4c0-3.8-3.8-6.9-8.5-6.9z"/><circle cx="7.8" cy="11" r="1.1"/><circle cx="10.5" cy="7.5" r="1.1"/><circle cx="15" cy="8" r="1.1"/>',
    calendario: '<rect x="3.5" y="5.5" width="17" height="15" rx="1.8"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4"/>',
    pessoas: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.5-3.2 2.8-5 6-5s5.5 1.8 6 5M16 5.6a3 3 0 0 1 0 5.8M17.5 14.7c2 .5 3.2 2.1 3.5 4.8"/>',
    saude: '<path d="M3.5 12h4l2-4.5 3.5 9 2-4.5h5.5"/>',
  };
  const NOMES_ICONE = { pasta: 'Pasta', livro: 'Livro', estudos: 'Estudos', trabalho: 'Trabalho', ideia: 'Ideia', coracao: 'Coração', estrela: 'Estrela', codigo: 'Código',
    ciencia: 'Ciência', globo: 'Mundo', musica: 'Música', camera: 'Fotos', foguete: 'Projeto', alvo: 'Metas', caneta: 'Escrita', cafe: 'Café', casa: 'Casa',
    viagem: 'Viagem', conversa: 'Conversa', grafico: 'Números', ferramenta: 'Ferramentas', planta: 'Natureza', arte: 'Arte', calendario: 'Agenda', pessoas: 'Pessoas', saude: 'Saúde' };
  const svgIcone = (nome) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONES[nome] || ICONES.pasta) + '</svg>';
  // ícone das coleções prontas, para quem já tinha a coleção antes de existir a coluna icone
  const ICONE_BASE = { 'col-estudos': 'estudos', 'col-trabalho': 'trabalho', 'col-leituras': 'livro', 'col-ideias': 'ideia', 'col-pessoal': 'coracao' };
  const iconeColecao = (c) => (c && ICONES[c.icone] ? c.icone : (c && ICONE_BASE[c.id]) || 'pasta');
  const iconePasta = (p) => (p && ICONES[p.icone] ? p.icone : 'pasta');
  // grade para escolher o ícone (devolve o valor escolhido por ler())
  function escolherIcone(form, atual) {
    let valor = ICONES[atual] ? atual : 'pasta';
    form.appendChild(el('div', 'rotulo-campo', 'Ícone'));
    const grade = el('div', 'grade-icones'); grade.setAttribute('role', 'radiogroup'); grade.setAttribute('aria-label', 'Ícone');
    Object.keys(ICONES).forEach((k) => {
      const b = el('button'); b.type = 'button'; b.innerHTML = svgIcone(k); b.title = NOMES_ICONE[k]; b.setAttribute('aria-label', NOMES_ICONE[k]);
      b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(k === valor));
      b.onclick = () => { valor = k; grade.querySelectorAll('button').forEach((x) => x.setAttribute('aria-checked', String(x === b))); };
      grade.appendChild(b);
    });
    form.appendChild(grade);
    return () => valor;
  }

  // ---------- Cadastros: fontes, coleções e pastas ----------
  const TIPOS_FONTE = [['livro', 'Livro'], ['artigo', 'Artigo'], ['video', 'Vídeo'], ['podcast', 'Podcast'], ['curso', 'Curso'], ['site', 'Site'], ['outro', 'Outro']];
  const nomeTipoFonte = (t) => (TIPOS_FONTE.find((x) => x[0] === t) || ['', 'Outro'])[1];
  const nomeFonte = (f) => f.titulo || 'Fonte';
  const detalheFonte = (f) => [f.autor, nomeTipoFonte(f.tipo)].filter(Boolean).join(' · ');

  // coleções que já vêm prontas (ids fixos: dois aparelhos criando ao mesmo tempo não duplicam)
  const COLECOES_BASE = ['Estudos', 'Trabalho', 'Leituras', 'Ideias', 'Pessoal'];
  const idBase = (prefixo, nome) => prefixo + semAcento(nome).replace(/[^a-z0-9]+/g, '-');
  function semearColecoes() {
    if (pref('base_colecoes', '')) return;
    const existe = {}; estado.colecoes.forEach((c) => { existe[c.id] = 1; });
    const agora = new Date().toISOString();
    emLoteDe(() => {
      COLECOES_BASE.forEach((nome) => { const id = idBase('col-', nome); if (!existe[id]) registrar('Colecoes', { id, nome, registrado_em: agora }); });
      definirPref('base_colecoes', '1');
    });
  }

  const usoDe = (campoId, id) => estado.grifos.filter((g) => g[campoId] === id).length;
  const ordenarNome = (a, b, f) => f(a).localeCompare(f(b), 'pt-BR');
  const primeiraMaiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

  const CADASTROS = {
    'cad-fonte': {
      tabela: 'Fontes', novo: 'Nova fonte', lista: 'Fontes', item: 'fonte', uso: 'fonte_id',
      legenda: 'Fonte é de onde veio o grifo: um livro, artigo, vídeo, podcast ou curso. Renomear ou apagar não muda os grifos que já usaram ela.',
      nome: nomeFonte, detalhe: detalheFonte, grupo: (f) => nomeTipoFonte(f.tipo),
      ordem: (a, b) => (TIPOS_FONTE.findIndex((x) => x[0] === a.tipo) - TIPOS_FONTE.findIndex((x) => x[0] === b.tipo)) || ordenarNome(a, b, nomeFonte),
      montar(f, i) {
        const tipo = campo(f, 'Tipo', 'select', { opcoes: TIPOS_FONTE }, i.tipo || 'livro');
        const tit = campo(f, 'Título', 'input', { maxlength: 120, placeholder: 'ex.: Hábitos Atômicos', required: '', autocomplete: 'off' }, i.titulo);
        const aut = campo(f, 'Autor (opcional)', 'input', { maxlength: 80, placeholder: 'ex.: James Clear', autocomplete: 'off' }, i.autor);
        const lk = campo(f, 'Link (opcional)', 'input', { type: 'url', inputmode: 'url', maxlength: 500, placeholder: 'https://…', autocomplete: 'off' }, i.link);
        return () => {
          const v = { tipo: tipo.value, titulo: tit.value.trim().replace(/\s+/g, ' '), autor: aut.value.trim().replace(/\s+/g, ' '), link: arrumarLink(lk.value) };
          if (!v.titulo) { tit.focus(); return 'Dê um título à fonte'; }
          if (lk.value.trim() && !v.link) { lk.focus(); return 'Esse link não parece um endereço da internet'; }
          return v;
        };
      },
    },
    'cad-colecao': {
      tabela: 'Colecoes', novo: 'Nova coleção', lista: 'Coleções', item: 'coleção', uso: 'colecao_id',
      legenda: 'Coleções separam os assuntos. Renomear ou apagar uma coleção não muda os grifos que já usaram ela.',
      nome: (c) => c.nome, icone: iconeColecao,
      detalhe: (c) => { const n = estado.pastas.filter((p) => p.colecao_id === c.id).length; return n ? n + (n === 1 ? ' pasta' : ' pastas') : ''; },
      ordem: (a, b) => ordenarNome(a, b, (c) => c.nome),
      // apagar a coleção apaga as pastas dela (os grifos continuam, com o nome gravado)
      aoApagar: (c) => estado.pastas.filter((p) => p.colecao_id === c.id).forEach((p) => remover('Pastas', p.id)),
      avisoApagar: (c) => { const n = estado.pastas.filter((p) => p.colecao_id === c.id).length; return n ? ' As ' + n + ' pasta(s) dela também serão apagadas.' : ''; },
      montar(f, i) {
        const nm = campo(f, 'Nome', 'input', { maxlength: 40, placeholder: 'ex.: Filosofia', required: '', autocomplete: 'off' }, i.nome);
        const ic = escolherIcone(f, iconeColecao(i.id ? i : null));
        return () => {
          const v = { nome: nm.value.trim().replace(/\s+/g, ' '), icone: ic() };
          if (!v.nome) { nm.focus(); return 'Dê um nome à coleção'; }
          if (estado.colecoes.some((c) => c.id !== i.id && semAcento(c.nome) === semAcento(v.nome))) { nm.focus(); return 'Essa coleção já existe'; }
          return v;
        };
      },
    },
  };
  // pasta: criada e editada dentro da tela da coleção
  const CAD_PASTA = {
    tabela: 'Pastas', novo: 'Nova pasta', item: 'pasta', uso: 'pasta_id', nome: (p) => p.nome,
    montar(f, i) {
      const nm = campo(f, 'Nome', 'input', { maxlength: 40, placeholder: 'ex.: Capítulo 1', required: '', autocomplete: 'off' }, i.nome);
      const col = campo(f, 'Coleção', 'select', { opcoes: estado.colecoes.slice().sort(CADASTROS['cad-colecao'].ordem).map((c) => [c.id, c.nome]) }, i.colecao_id || colecaoAtual);
      const ic = escolherIcone(f, iconePasta(i));
      return () => {
        const v = { nome: nm.value.trim().replace(/\s+/g, ' '), colecao_id: col.value, icone: ic() };
        if (!v.nome) { nm.focus(); return 'Dê um nome à pasta'; }
        if (!v.colecao_id) { col.focus(); return 'Escolha a coleção'; }
        if (estado.pastas.some((p) => p.id !== i.id && p.colecao_id === v.colecao_id && semAcento(p.nome) === semAcento(v.nome))) { nm.focus(); return 'Essa pasta já existe nesta coleção'; }
        return v;
      };
    },
    // mudou a pasta de coleção: os grifos dela vão junto
    depoisDeSalvar(p) {
      const c = colecaoPorId(p.colecao_id);
      const mudar = estado.grifos.filter((g) => g.pasta_id === p.id && (g.colecao_id !== p.colecao_id || g.pasta !== p.nome))
        .map((g) => Object.assign({}, g, { colecao_id: p.colecao_id, colecao: c ? c.nome : g.colecao, pasta: p.nome, registrado_em: new Date().toISOString() }));
      substituirVarios('Grifos', mudar);
      if (secao === 'pasta' || secao === 'colecao') colecaoAtual = p.colecao_id;
    },
  };

  function abrirCadastro(def, item) {
    const editar = !!item;
    abrirFolha(editar ? 'Editar ' + def.item : def.novo, (c) => {
      const f = el('form', 'formulario'); f.noValidate = true;
      const ler = def.montar(f, item || {});
      const botoes = el('div', 'form-botoes espaco-cima');
      if (editar) {
        const apagar = el('button', 'cinza perigo', 'Apagar'); apagar.type = 'button';
        apagar.onclick = () => {
          const n = usoDe(def.uso, item.id);
          if (!confirm('Apagar ' + def.item + ' "' + def.nome(item) + '"?' + (n ? ' ' + n + ' grifo(s) usam esta ' + def.item + ' e continuam com o nome gravado.' : '') + (def.avisoApagar ? def.avisoApagar(item) : ''))) return;
          if (def.aoApagar) emLoteDe(() => def.aoApagar(item));
          remover(def.tabela, item.id); fecharFolha();
          if (secao === 'pasta' && def === CAD_PASTA) irPara('colecao'); else if ((secao === 'colecao' || secao === 'pasta') && def.tabela === 'Colecoes') irPara('biblioteca');
          salvou(primeiraMaiuscula(def.item) + ' apagada');
        };
        botoes.appendChild(apagar);
      }
      const ok = el('button', 'primario', editar ? 'Salvar' : 'Cadastrar'); ok.type = 'submit'; botoes.appendChild(ok);
      f.appendChild(botoes);
      f.onsubmit = (e) => {
        e.preventDefault();
        const v = ler();
        if (typeof v === 'string') { avisar(v); return; }
        const novo = Object.assign({ id: editar ? item.id : novoId() }, v, { registrado_em: new Date().toISOString() });
        if (editar) substituirVarios(def.tabela, [novo]); else registrar(def.tabela, novo);
        if (def.depoisDeSalvar) def.depoisDeSalvar(novo);
        fecharFolha();
        if (secao === 'colecao' || secao === 'pasta') irPara(secao); // atualiza título e ícone
        salvou(editar ? 'Alteração salva' : primeiraMaiuscula(def.item) + ' cadastrada');
      };
      c.appendChild(f);
    });
  }
  $('cad-novo').onclick = () => abrirCadastro(CADASTROS[secao]);

  function desenharCadastro() {
    const def = CADASTROS[secao];
    const itens = listaDe(def.tabela).slice().sort(def.ordem);
    $('cad-novo-txt').textContent = def.novo;
    $('cad-rotulo-lista').textContent = def.lista + (itens.length ? ' (' + itens.length + ')' : '');
    $('cad-legenda').textContent = def.legenda;
    const ul = $('lista-cad'); ul.innerHTML = '';
    if (!itens.length) ul.appendChild(el('li', 'vazio', 'Nada cadastrado ainda.'));
    let g0 = null;
    itens.forEach((i) => {
      if (def.grupo && def.grupo(i) !== g0) { g0 = def.grupo(i); ul.appendChild(el('li', 'titulo-grupo', g0)); }
      const li = el('li', 'item-clica');
      if (def.icone) { const ic = el('span', 'ic-tipo'); ic.innerHTML = svgIcone(def.icone(i)); li.appendChild(ic); li.classList.add('com-ic'); }
      const t = el('div', 'item-txt'); t.appendChild(el('span', 'ml', def.nome(i)));
      const d = def.detalhe(i); if (d) t.appendChild(el('small', '', d));
      const n = usoDe(def.uso, i.id);
      li.appendChild(t); li.appendChild(el('span', 'marca-escolha', (n ? n + (n === 1 ? ' grifo ' : ' grifos ') : '') + '›'));
      li.onclick = () => abrirCadastro(def, i);
      ul.appendChild(li);
    });
  }

  // ---------- Grifos (notas, citações, links e ideias) ----------
  // [valor, nome, plural, ícone, rótulo do texto, exemplo do texto]
  const TIPOS = [
    ['nota', 'Nota', 'Notas', 'nota', 'Texto', 'O que você quer guardar?'],
    ['citacao', 'Citação', 'Citações', 'citacao', 'Trecho grifado', 'Copie aqui o trecho que chamou sua atenção'],
    ['link', 'Link', 'Links', 'link', 'Por que guardar (opcional)', 'ex.: ler com calma no fim de semana'],
    ['ideia', 'Ideia', 'Ideias', 'ideia', 'Ideia', 'Escreva a ideia antes que ela fuja'],
  ];
  const tipoDe = (t) => TIPOS.find((x) => x[0] === t) || TIPOS[0];
  const ehFavorito = (g) => String(g.favorito) === '1';
  const fontePorId = (id) => estado.fontes.find((f) => f.id === id);
  const colecaoPorId = (id) => estado.colecoes.find((c) => c.id === id);
  const nomeFonteDe = (g) => { const f = fontePorId(g.fonte_id); return f ? nomeFonte(f) : g.fonte || ''; };
  const nomeColecaoDe = (g) => { const c = colecaoPorId(g.colecao_id); return c ? c.nome : g.colecao || ''; };
  const pastaPorId = (id) => (id ? estado.pastas.find((p) => p.id === id) : null);
  const nomePastaDe = (g) => { const p = pastaPorId(g.pasta_id); return p ? p.nome : g.pasta_id ? g.pasta || '' : ''; };
  // "Estudos › Capítulo 1"
  const ondeEsta = (g) => [nomeColecaoDe(g), nomePastaDe(g)].filter(Boolean).join(' › ');
  const pastasDe = (colecaoId) => estado.pastas.filter((p) => p.colecao_id === colecaoId).sort((a, b) => ordenarNome(a, b, (p) => p.nome));
  const tagsDe = (g) => String(g.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
  // "#Leitura, foco;  hábitos" -> "leitura, foco, hábitos"
  function arrumarTags(txt) {
    const vistas = {}; const r = [];
    String(txt || '').split(/[,;#\n]+/).forEach((t) => {
      const x = t.trim().replace(/\s+/g, ' ').toLowerCase().slice(0, 30);
      if (x && !vistas[x]) { vistas[x] = 1; r.push(x); }
    });
    return r.join(', ');
  }
  // campo de tags em "chips": o espaço (ou vírgula, ou Enter) fecha a tag.
  // Tags antigas com espaço no meio continuam valendo. Guarda como "foco, hábitos".
  function campoTags(form, valor) {
    const l = el('div', 'campo-tags'); l.appendChild(el('span', '', 'Tags (opcional)')); // div, não label: o toque no rótulo não pode acionar o ×
    const caixa = el('div', 'caixa-tags'); l.appendChild(caixa);
    const entrada = el('input'); caixa.appendChild(entrada);
    Object.assign(entrada, { type: 'text', maxLength: 30, autocomplete: 'off', spellcheck: false });
    entrada.setAttribute('autocapitalize', 'none'); entrada.setAttribute('autocorrect', 'off');
    entrada.setAttribute('enterkeyhint', 'done'); entrada.setAttribute('aria-label', 'Nova tag');
    form.appendChild(l);
    const sugest = el('div', 'tags sugestoes-tags'); form.appendChild(sugest);
    let lista = tagsDe({ tags: arrumarTags(valor) });
    const usadas = todasAsTags().map(([t]) => t);
    const limpa = (t) => String(t || '').replace(/[#,;\s]+/g, '').toLowerCase().slice(0, 30);
    function incluir(t) { t = limpa(t); if (t && lista.indexOf(t) < 0) lista.push(t); }
    function desenhar() {
      // tira só os chips: o campo de digitação fica no lugar (não perde o foco nem fecha o teclado)
      Array.from(caixa.querySelectorAll('.chip-tag')).forEach((c) => c.remove());
      lista.forEach((t, i) => {
        const c = el('span', 'chip-tag', '#' + t);
        const x = el('button', '', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Tirar a tag ' + t);
        x.onclick = (e) => { e.preventDefault(); lista.splice(i, 1); desenhar(); entrada.focus(); };
        c.appendChild(x); caixa.insertBefore(c, entrada);
      });
      entrada.placeholder = lista.length ? '' : 'ex.: foco hábitos';
      // sugestões: as mais usadas que ainda não estão; filtra pelo que está sendo digitado
      sugest.innerHTML = '';
      const dig = semAcento(limpa(entrada.value));
      usadas.filter((t) => lista.indexOf(t) < 0 && (!dig || semAcento(t).indexOf(dig) === 0)).slice(0, 12).forEach((t) => {
        const b = el('button', '', '#' + t); b.type = 'button';
        b.onclick = () => { incluir(t); entrada.value = ''; desenhar(); };
        sugest.appendChild(b);
      });
      sugest.classList.toggle('escondido', !sugest.children.length);
    }
    function fechar() { if (limpa(entrada.value)) { incluir(entrada.value); entrada.value = ''; desenhar(); } }
    entrada.addEventListener('input', () => {
      const v = entrada.value;
      if (/[\s,;#]/.test(v.slice(1))) {
        const partes = v.split(/[\s,;#]+/); const resto = /[\s,;#]$/.test(v) ? '' : partes.pop();
        partes.forEach(incluir); entrada.value = resto; desenhar();
      } else desenhar(); // só atualiza as sugestões
    });
    entrada.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); fechar(); }
      else if (e.key === 'Backspace' && !entrada.value && lista.length) { e.preventDefault(); lista.pop(); desenhar(); }
    });
    entrada.addEventListener('blur', () => setTimeout(fechar, 150));
    caixa.addEventListener('click', (e) => { if (e.target === caixa) entrada.focus(); });
    desenhar();
    return { valor: () => { fechar(); return lista.join(', '); } };
  }
  // aceita "site.com/x" e devolve "https://site.com/x"; só http e https
  function arrumarLink(txt) {
    let t = String(txt || '').trim();
    if (!t) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t;
    try { const u = new URL(t); return /^https?:$/.test(u.protocol) && u.hostname.indexOf('.') > 0 ? u.href : ''; } catch (e) { return ''; }
  }
  const dominio = (link) => { try { return new URL(link).hostname.replace(/^www\./, ''); } catch (e) { return ''; } };
  function tituloDe(g) {
    if (g.titulo) return g.titulo;
    const t = plano(g.texto).split('\n')[0];
    if (t) return t.length > 90 ? t.slice(0, 88) + '…' : t;
    return g.link ? dominio(g.link) || g.link : 'Sem título';
  }
  // texto formatado (Markdown) -> texto simples, para títulos, prévias, busca e cópia
  const TR = window.GrifoTexto;
  const plano = (md) => (md ? TR.textoPlano(md) : '');
  const dataDe = (g) => String(g.criado_em || g.registrado_em || '');
  const ordemGrifo = (a, b) => (dataDe(a) < dataDe(b) ? 1 : dataDe(a) > dataDe(b) ? -1 : 0);
  const dataCurta = (isoTxt) => { const d = new Date(isoTxt); return isNaN(d) ? '' : d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' }).replace(/ de /g, ' ').replace('.', ''); };
  const todasAsTags = () => {
    const n = {}; estado.grifos.forEach((g) => tagsDe(g).forEach((t) => { n[t] = (n[t] || 0) + 1; }));
    return Object.keys(n).sort((a, b) => n[b] - n[a] || a.localeCompare(b, 'pt-BR')).map((t) => [t, n[t]]);
  };

  // pre: { colecao_id, pasta_id } para um grifo novo já dentro de uma coleção/pasta
  function abrirGrifo(tipoInicial, item, pre) {
    const editar = !!item;
    item = item || Object.assign({}, pre || {});
    let tipo = item.tipo || tipoInicial || 'nota';
    abrirFolha(editar ? 'Editar grifo' : 'Novo grifo', (c) => {
      const f = el('form', 'formulario'); f.noValidate = true;
      const seg = segmentado(TIPOS.map((x) => [x[0], x[1]]), tipo, (v) => { tipo = v; ajustar(); });
      seg.classList.add('quatro'); f.appendChild(seg);
      const link = campo(f, 'Link', 'input', { type: 'url', inputmode: 'url', maxlength: 500, placeholder: 'https://…', autocomplete: 'off' }, item.link);
      const tit = campo(f, 'Título (opcional)', 'input', { maxlength: 120, autocomplete: 'off' }, item.titulo);
      const duas = el('div', 'duas'); f.appendChild(duas);
      const fonte = campo(duas, 'Fonte', 'select', {});
      const pagina = campo(duas, 'Página ou minuto', 'input', { maxlength: 20, placeholder: 'ex.: 42', autocomplete: 'off' }, item.pagina);
      const duasCol = el('div', 'duas'); f.appendChild(duasCol);
      const colecao = campo(duasCol, 'Coleção', 'select', {});
      const pasta = campo(duasCol, 'Pasta', 'select', {});
      const tags = campoTags(f, item.tags);
      const fav = el('label', 'linha-chave'); fav.appendChild(el('span', '', 'Favorito'));
      const chave = el('input', 'chave'); chave.type = 'checkbox'; chave.checked = ehFavorito(item); fav.appendChild(chave); f.appendChild(fav);
      const dica = el('div', 'muted pequeno dica-campo'); f.appendChild(dica);
      // o texto fica por último
      const rotTexto = el('div', 'rotulo-campo', 'Texto'); f.appendChild(rotTexto);
      const editor = TR.montarEditor(item.texto || '', { rotulo: 'Texto', avisar });
      f.appendChild(editor.caixa);

      // fontes e coleções (mostra a apagada, se o grifo usava)
      function opcoes(sel, lista, nome, atualId, atualNome) {
        sel.innerHTML = '';
        sel.appendChild(Object.assign(el('option', '', '—'), { value: '' }));
        lista.forEach((x) => sel.appendChild(Object.assign(el('option', '', nome(x)), { value: x.id })));
        if (atualId && !lista.some((x) => x.id === atualId) && atualNome) sel.appendChild(Object.assign(el('option', '', atualNome + ' (apagada)'), { value: atualId }));
        sel.value = atualId || '';
      }
      opcoes(fonte, estado.fontes.slice().sort(CADASTROS['cad-fonte'].ordem), nomeFonte, item.fonte_id, item.fonte);
      opcoes(colecao, estado.colecoes.slice().sort(CADASTROS['cad-colecao'].ordem), (x) => x.nome, item.colecao_id, item.colecao);
      // pastas da coleção escolhida
      function opcoesPasta() {
        const lista = pastasDe(colecao.value);
        const atual = pasta.value || (colecao.value === item.colecao_id ? item.pasta_id : '');
        opcoes(pasta, lista, (x) => x.nome, lista.some((x) => x.id === atual) ? atual : '', '');
        pasta.options[0].textContent = lista.length ? 'Sem pasta' : 'Sem pastas';
        pasta.disabled = !lista.length;
      }
      colecao.addEventListener('change', () => { pasta.value = ''; opcoesPasta(); });
      opcoesPasta();


      function ajustar() {
        const d = tipoDe(tipo);
        rotTexto.textContent = d[4]; editor.definirRotulo(d[4]);
        editor.definirDica(d[5]);
        link.closest('label').firstChild.textContent = tipo === 'link' ? 'Link' : 'Link (opcional)';
        link.closest('label').classList.toggle('escondido', tipo !== 'link' && !link.value);
        tit.placeholder = tipo === 'citacao' ? 'ex.: Sobre pequenos hábitos' : tipo === 'link' ? 'ex.: Artigo sobre memória' : '';
        pagina.closest('label').classList.toggle('escondido', tipo !== 'citacao' && !pagina.value);
        dica.textContent = !estado.fontes.length && (tipo === 'citacao' || tipo === 'link') ? 'Dica: cadastre livros, artigos e vídeos no Início › Cadastro › Fontes para escolher aqui.' : '';
      }
      ajustar();

      const botoes = el('div', 'form-botoes espaco-cima');
      if (editar) {
        const apagar = el('button', 'cinza perigo', 'Apagar'); apagar.type = 'button';
        apagar.onclick = () => {
          if (!confirm('Apagar o grifo "' + tituloDe(item) + '"?')) return;
          remover('Grifos', item.id); fecharFolha(); salvou('Grifo apagado');
        };
        botoes.appendChild(apagar);
      }
      const ok = el('button', 'primario', editar ? 'Salvar' : 'Grifar'); ok.type = 'submit'; botoes.appendChild(ok);
      f.appendChild(botoes);

      f.onsubmit = (e) => {
        e.preventDefault();
        const lk = arrumarLink(link.value);
        if (link.value.trim() && !lk) { avisar('Esse link não parece um endereço da internet'); link.focus(); return; }
        if (tipo === 'link' && !lk) { avisar('Cole o link'); link.focus(); return; }
        const txt = editor.ler().replace(/\s+$/, '');
        if (!plano(txt) && !tit.value.trim() && !lk) { avisar(tipo === 'citacao' ? 'Copie o trecho grifado' : 'Escreva alguma coisa'); editor.focar(); return; }
        if (txt.length > 10000) { avisar('Texto muito longo (máximo de 10 mil caracteres)'); editor.focar(); return; }
        const ft = fontePorId(fonte.value); const cl = colecaoPorId(colecao.value); const ps = pastaPorId(pasta.value);
        const agora = new Date().toISOString();
        const novo = {
          id: editar ? item.id : novoId(), tipo, titulo: tit.value.trim().replace(/\s+/g, ' '), texto: txt,
          fonte_id: fonte.value, fonte: ft ? nomeFonte(ft) : (fonte.value && fonte.value === item.fonte_id ? item.fonte : ''),
          pagina: tipo === 'citacao' || pagina.value.trim() ? pagina.value.trim() : '', link: lk,
          colecao_id: colecao.value, colecao: cl ? cl.nome : (colecao.value && colecao.value === item.colecao_id ? item.colecao : ''),
          tags: tags.valor(), favorito: chave.checked ? 1 : 0,
          criado_em: item.criado_em || agora, registrado_em: agora,
          pasta_id: ps && ps.colecao_id === colecao.value ? ps.id : '', pasta: ps && ps.colecao_id === colecao.value ? ps.nome : '',
        };
        if (editar) substituirVarios('Grifos', [novo]); else registrar('Grifos', novo);
        fecharFolha();
        salvou(editar ? 'Grifo salvo' : { nota: 'Nota salva', citacao: 'Citação grifada', link: 'Link guardado', ideia: 'Ideia anotada' }[tipo]);
      };
      c.appendChild(f);
      if (!editar) setTimeout(() => (tipo === 'link' ? link.focus() : editor.focar()), 80);
    });
  }
  $('h-novo').onclick = () => abrirGrifo('nota');
  $('b-novo').onclick = () => abrirGrifo(['nota', 'citacao', 'link', 'ideia'].indexOf(filtroTipo) >= 0 ? filtroTipo : 'nota', null, filtroColecao && filtroColecao !== '-' ? { colecao_id: filtroColecao } : null);
  $('c-novo').onclick = () => abrirGrifo('nota', null, { colecao_id: colecaoAtual });
  $('p-novo').onclick = () => abrirGrifo('nota', null, { colecao_id: colecaoAtual, pasta_id: pastaAtual });
  $('c-nova-pasta').onclick = () => abrirCadastro(CAD_PASTA);
  $('c-editar').onclick = () => { const c = colecaoPorId(colecaoAtual); if (c) abrirCadastro(CADASTROS['cad-colecao'], c); };
  $('p-editar').onclick = () => { const p = pastaPorId(pastaAtual); if (p) abrirCadastro(CAD_PASTA, p); };

  // texto pronto para colar em outro lugar
  function textoParaCopiar(g) {
    const linhas = [];
    if (g.titulo) linhas.push(g.titulo);
    if (g.texto) linhas.push(g.tipo === 'citacao' ? '"' + plano(g.texto) + '"' : plano(g.texto));
    const fonte = nomeFonteDe(g); const ft = fontePorId(g.fonte_id);
    if (fonte) linhas.push('— ' + [ft && ft.autor ? ft.autor : '', fonte, g.pagina ? 'p. ' + g.pagina : ''].filter(Boolean).join(', '));
    if (g.link) linhas.push(g.link);
    return linhas.join('\n\n');
  }
  async function copiar(txt) {
    try { await navigator.clipboard.writeText(txt); avisar('Copiado'); }
    catch (e) {
      const t = el('textarea'); t.value = txt; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); avisar('Copiado'); } catch (e2) { avisar('Não consegui copiar'); }
      t.remove();
    }
  }

  // leitura de um grifo (toque num item da lista)
  function abrirLeitura(g) {
    const d = tipoDe(g.tipo);
    abrirFolha('Grifo', (c) => {
      const box = el('div', 'leitura');
      box.appendChild(el('div', 'tipo-rot', d[1] + (ehFavorito(g) ? ' · ★ favorito' : '')));
      if (g.titulo) box.appendChild(el('h2', '', g.titulo));
      if (g.texto) {
        const corpo = el(g.tipo === 'citacao' ? 'blockquote' : 'div', 'corpo corpo-rico');
        corpo.innerHTML = TR.paraHtml(g.texto); // paraHtml escapa tudo e só gera as tags do editor
        // tocar numa tarefa marca ou desmarca (e salva)
        corpo.addEventListener('click', (e) => {
          const li = e.target.closest('ul.tarefas > li'); if (!li) return;
          const novo = Object.assign({}, g, { texto: TR.alternarTarefa(g.texto, Number(li.dataset.n)), registrado_em: new Date().toISOString() });
          substituirVarios('Grifos', [novo]); g = novo;
          li.dataset.feito = li.dataset.feito === '1' ? '0' : '1';
          salvou(li.dataset.feito === '1' ? 'Tarefa feita' : 'Tarefa desmarcada');
        });
        box.appendChild(corpo);
      }
      const meta = el('div', 'meta');
      const ft = fontePorId(g.fonte_id); const fonte = nomeFonteDe(g);
      if (fonte) meta.appendChild(el('span', '', 'Fonte: ' + [fonte, ft && ft.autor ? ft.autor : '', g.pagina ? 'p. ' + g.pagina : ''].filter(Boolean).join(' · ')));
      if (g.link) { const a = el('a', '', g.link); a.href = g.link; a.target = '_blank'; a.rel = 'noopener noreferrer'; meta.appendChild(a); }
      const col = ondeEsta(g); if (col) meta.appendChild(el('span', '', 'Coleção: ' + col));
      meta.appendChild(el('span', '', 'Grifado em ' + dataCurta(dataDe(g))));
      box.appendChild(meta);
      const tg = tagsDe(g);
      if (tg.length) {
        const t = el('div', 'tags');
        tg.forEach((x) => { const b = el('button', '', '#' + x); b.type = 'button'; b.onclick = () => { limparFiltros(); filtroTag = x; irPara('biblioteca'); }; t.appendChild(b); });
        box.appendChild(t);
      }
      const botoes = el('div', 'form-botoes espaco-cima');
      const bf = el('button', 'cinza', ehFavorito(g) ? '★ Favorito' : '☆ Favoritar'); bf.type = 'button';
      bf.onclick = () => {
        const novo = Object.assign({}, g, { favorito: ehFavorito(g) ? 0 : 1, registrado_em: new Date().toISOString() });
        substituirVarios('Grifos', [novo]); fecharFolha(); salvou(ehFavorito(novo) ? 'Nos favoritos' : 'Fora dos favoritos');
      };
      const bc = el('button', 'cinza', 'Copiar'); bc.type = 'button'; bc.onclick = () => copiar(textoParaCopiar(g));
      const be = el('button', 'primario', 'Editar'); be.type = 'button'; be.onclick = () => { fecharFolha(); abrirGrifo(g.tipo, g); };
      [bf, bc, be].forEach((b) => botoes.appendChild(b));
      box.appendChild(botoes);
      c.appendChild(box);
    });
  }

  function itemGrifo(g) {
    const d = tipoDe(g.tipo);
    const li = el('li', 'item-clica grifo');
    const ic = el('span', 'ic-tipo'); ic.innerHTML = '<svg><use href="#i-' + d[3] + '"/></svg>'; li.appendChild(ic);
    const t = el('div', 'item-txt');
    t.appendChild(destacar(el('span', 'ml' + (g.tipo === 'citacao' && !g.titulo ? ' citacao' : '')), tituloDe(g)));
    if (g.titulo && plano(g.texto)) t.appendChild(destacar(el('span', 'resumo-txt'), trechoCom(plano(g.texto))));
    const det = [nomeFonteDe(g), g.tipo === 'link' && !nomeFonteDe(g) ? dominio(g.link) : '', ondeEsta(g), dataCurta(dataDe(g))].filter(Boolean).join(' · ');
    if (det) t.appendChild(el('small', '', det));
    const tg = tagsDe(g);
    if (tg.length) { const b = el('div', 'tags'); tg.slice(0, 4).forEach((x) => b.appendChild(el('span', x === filtroTag || buscaAtual.tags.indexOf(x) >= 0 ? 'tag-ativa' : '', '#' + x))); t.appendChild(b); }
    li.appendChild(t);
    if (ehFavorito(g)) li.appendChild(el('span', 'estrela-mini', '★'));
    li.onclick = () => abrirLeitura(g);
    return li;
  }

  // ---------- Início ----------
  let relembrarPasso = 0;
  function desenharHome() {
    const semana = Date.now() - 7 * 86400000;
    const box = $('h-resumo'); box.innerHTML = '';
    [['Grifos', estado.grifos.length, 'destaque-n'], ['Na semana', estado.grifos.filter((g) => Date.parse(dataDe(g)) >= semana).length, ''],
      ['Favoritos', estado.grifos.filter(ehFavorito).length, '']].forEach(([rot, n, cls]) => {
      const d = el('div', 'rm ' + cls); d.appendChild(el('small', '', rot)); d.appendChild(el('b', '', String(n))); box.appendChild(d);
    });
    // para relembrar: um grifo com texto, sorteado por dia (o mesmo o dia todo; "Outro" passa para o próximo)
    const comTexto = estado.grifos.filter((g) => plano(g.texto)).sort((a, b) => (a.id < b.id ? -1 : 1));
    const rb = $('h-relembrar');
    const mostrar = comTexto.length >= 3;
    $('h-rot-relembrar').classList.toggle('escondido', !mostrar); rb.classList.toggle('escondido', !mostrar);
    if (mostrar) {
      let h = 0; const sem = hoje(); for (let i = 0; i < sem.length; i++) h = (h * 31 + sem.charCodeAt(i)) >>> 0;
      const g = comTexto[(h + relembrarPasso) % comTexto.length];
      rb.innerHTML = '';
      const topo = el('div', 'relembrar-topo'); topo.appendChild(el('b', '', g.titulo || tipoDe(g.tipo)[1]));
      const outro = el('button', 'link', 'Outro'); outro.type = 'button';
      outro.onclick = (e) => { e.stopPropagation(); relembrarPasso++; desenharHome(); };
      topo.appendChild(outro); rb.appendChild(topo);
      const corpo = el('div', 'corpo corpo-rico' + (g.tipo === 'citacao' ? ' citacao' : '')); corpo.innerHTML = TR.paraHtml(g.texto); rb.appendChild(corpo);
      const fonte = nomeFonteDe(g); rb.appendChild(el('small', '', [fonte, dataCurta(dataDe(g))].filter(Boolean).join(' · ')));
      rb.onclick = () => abrirLeitura(g);
    }
    const ul = $('h-ultimos'); ul.innerHTML = '';
    const ult = estado.grifos.slice().sort(ordemGrifo).slice(0, 5);
    if (!ult.length) ul.appendChild(el('li', 'vazio', 'Nenhum grifo ainda. Toque em Novo grifo para começar.'));
    ult.forEach((g) => ul.appendChild(itemGrifo(g)));
  }

  // ---------- Biblioteca: busca e filtros ----------
  let busca = '';
  let filtroTipo = '';      // '' | nota | citacao | link | ideia | fav
  let filtroColecao = '';   // '' | id | '-' (sem coleção)
  let filtroTag = '';
  function limparFiltros() { busca = ''; filtroTipo = ''; filtroColecao = ''; filtroTag = ''; $('b-busca').value = ''; }
  let buscaTimer;
  $('b-busca').addEventListener('input', () => { clearTimeout(buscaTimer); buscaTimer = setTimeout(() => { busca = $('b-busca').value; desenhar(); }, 120); });
  $('b-colecao').onchange = () => { filtroColecao = $('b-colecao').value; desenhar(); };
  $('b-tag').onchange = () => { filtroTag = $('b-tag').value; desenhar(); };

  // lê a busca: palavras soltas, "frases entre aspas" e #tags. Tudo sem acento e em minúsculas.
  let buscaAtual = { termos: [], tags: [] };
  function lerBusca(txt) {
    const r = { termos: [], tags: [] };
    String(txt || '').replace(/"([^"]*)"?|(\S+)/g, (m, frase, palavra) => {
      if (frase !== undefined) { const f = semAcento(frase).trim().replace(/\s+/g, ' '); if (f) r.termos.push(f); }
      else if (palavra.charAt(0) === '#' && palavra.length > 1) r.tags.push(palavra.slice(1).toLowerCase());
      else r.termos.push(semAcento(palavra));
      return m;
    });
    return r;
  }
  // pinta (marca-texto) as palavras buscadas dentro de um texto simples
  function destacar(caixa, txt) {
    txt = String(txt || '');
    const termos = buscaAtual.termos;
    const chars = Array.from(txt);
    const norm = chars.map((c) => semAcento(c));
    if (!termos.length || norm.some((c) => c.length !== 1)) { caixa.textContent = txt; return caixa; }
    const n = norm.join('');
    const marcado = new Array(chars.length).fill(false);
    termos.forEach((t) => { let i = n.indexOf(t); while (t && i >= 0) { for (let k = i; k < i + t.length; k++) marcado[k] = true; i = n.indexOf(t, i + t.length); } });
    let i = 0;
    while (i < chars.length) {
      let j = i; while (j < chars.length && marcado[j] === marcado[i]) j++;
      const pedaco = chars.slice(i, j).join('');
      caixa.appendChild(marcado[i] ? el('mark', '', pedaco) : document.createTextNode(pedaco));
      i = j;
    }
    return caixa;
  }
  // prévia do texto: se a palavra buscada está mais para o fim, começa um pouco antes dela
  function trechoCom(txt) {
    const termos = buscaAtual.termos;
    if (!termos.length) return txt;
    const n = semAcento(txt);
    const pos = Math.min.apply(null, termos.map((t) => { const i = n.indexOf(t); return i < 0 ? Infinity : i; }));
    if (!isFinite(pos) || pos < 80 || n.length !== txt.length) return txt;
    const ini = txt.lastIndexOf(' ', pos - 30);
    return '…' + txt.slice(ini > 0 ? ini + 1 : pos - 30);
  }
  $('b-limpar').onclick = () => { limparFiltros(); desenhar(); };

  // cada palavra da busca precisa aparecer em algum lugar do grifo (sem diferenciar acentos e maiúsculas)
  function textoDeBusca(g) {
    const ft = fontePorId(g.fonte_id);
    return semAcento([g.titulo, plano(g.texto), nomeFonteDe(g), ft ? ft.autor : '', g.link, nomeColecaoDe(g), nomePastaDe(g), g.tags, tipoDe(g.tipo)[1]].join(' '));
  }
  function filtrados() {
    buscaAtual = lerBusca(busca);
    const termos = buscaAtual.termos;
    return estado.grifos.filter((g) => {
      // #tag na busca: a tag do grifo precisa começar com o que foi digitado
      if (buscaAtual.tags.length && !buscaAtual.tags.every((x) => tagsDe(g).some((t) => t.indexOf(x) === 0 || semAcento(t).indexOf(semAcento(x)) === 0))) return false;
      if (filtroTipo === 'fav' ? !ehFavorito(g) : filtroTipo && g.tipo !== filtroTipo) return false;
      if (filtroColecao === '-' ? g.colecao_id && colecaoPorId(g.colecao_id) : filtroColecao && g.colecao_id !== filtroColecao) return false;
      if (filtroTag && tagsDe(g).indexOf(filtroTag) < 0) return false;
      if (termos.length) { const t = textoDeBusca(g); if (!termos.every((x) => t.indexOf(x) >= 0)) return false; }
      return true;
    }).sort(ordemGrifo);
  }

  function desenharBiblioteca() {
    if ($('b-busca').value !== busca) $('b-busca').value = busca;
    // tipos
    const tb = $('b-tipos'); tb.innerHTML = '';
    [['', 'Todos']].concat(TIPOS.map((x) => [x[0], x[2]]), [['fav', '★ Favoritos']]).forEach(([v, txt]) => {
      const b = el('button', '', txt); b.type = 'button'; b.setAttribute('aria-pressed', String(filtroTipo === v));
      b.onclick = () => { filtroTipo = v; desenhar(); };
      tb.appendChild(b);
    });
    // coleções
    const sel = $('b-colecao'); sel.innerHTML = '';
    sel.appendChild(Object.assign(el('option', '', 'Todas as coleções'), { value: '' }));
    estado.colecoes.slice().sort(CADASTROS['cad-colecao'].ordem).forEach((c) => sel.appendChild(Object.assign(el('option', '', c.nome), { value: c.id })));
    sel.appendChild(Object.assign(el('option', '', 'Sem coleção'), { value: '-' }));
    if (filtroColecao && filtroColecao !== '-' && !colecaoPorId(filtroColecao)) filtroColecao = '';
    sel.value = filtroColecao;
    // tags (as mais usadas primeiro)
    const tagsTodas = todasAsTags();
    if (filtroTag && !tagsTodas.some(([t]) => t === filtroTag)) filtroTag = '';
    const st = $('b-tag'); st.innerHTML = '';
    st.appendChild(Object.assign(el('option', '', tagsTodas.length ? 'Todas as tags' : 'Sem tags'), { value: '' }));
    tagsTodas.forEach(([t, n]) => st.appendChild(Object.assign(el('option', '', '#' + t + ' (' + n + ')'), { value: t })));
    st.value = filtroTag; st.disabled = !tagsTodas.length;
    const algumFiltro = !!(busca.trim() || filtroTipo || filtroColecao || filtroTag);
    desenharColecoesBiblioteca(!algumFiltro && estado.colecoes.length > 0);
    $('b-limpar').classList.toggle('escondido', !algumFiltro);

    const lista = filtrados();
    const MAX = 200;
    $('b-contagem').textContent = !estado.grifos.length ? '' : lista.length === 1 ? '1 grifo' : lista.length + ' grifos' +
      (filtroTag ? ' com #' + filtroTag : '') + (lista.length > MAX ? ' (mostrando os ' + MAX + ' mais recentes)' : '');
    const box = $('b-lista'); box.innerHTML = '';
    if (!lista.length) {
      box.appendChild(el('section', 'card vazio-card', !estado.grifos.length ? 'Seu acervo está vazio. Toque em Novo grifo para começar.' : 'Nada encontrado com esses filtros.'));
    }
    let m0 = null, ul = null;
    lista.slice(0, MAX).forEach((g) => {
      const m = dataDe(g).slice(0, 7);
      if (m !== m0) {
        m0 = m;
        const r = el('div', 'rotulo'); r.appendChild(el('span', '', /^\d{4}-\d{2}$/.test(m) ? nomeMes(m) : 'Sem data'));
        box.appendChild(r);
        const s = el('section', 'card card-lista'); ul = el('ul'); s.appendChild(ul); box.appendChild(s);
      }
      ul.appendChild(itemGrifo(g));
    });
    // nuvem de tags
    const tags = tagsTodas;
    $('b-rot-tags').classList.toggle('escondido', !tags.length); $('b-tags').classList.toggle('escondido', !tags.length);
    const nb = $('b-tags'); nb.innerHTML = '';
    tags.slice(0, 40).forEach(([t, n]) => {
      const b = el('button', '', '#' + t + ' ' + n); b.type = 'button'; b.setAttribute('aria-pressed', String(filtroTag === t));
      b.onclick = () => { filtroTag = filtroTag === t ? '' : t; desenhar(); $('conteudo').scrollTop = 0; window.scrollTo(0, 0); };
      nb.appendChild(b);
    });
  }

  // ---------- Coleções e pastas (dentro da Biblioteca) ----------
  // cartão de coleção ou pasta: ícone, nome e quantos grifos tem
  function cartaoPasta(icone, nome, detalhe, aoTocar) {
    const b = el('button', 'cartao-pasta'); b.type = 'button';
    const ic = el('span', 'cp-ic'); ic.innerHTML = svgIcone(icone); b.appendChild(ic);
    b.appendChild(el('span', 'cp-nome', nome));
    b.appendChild(el('small', '', detalhe));
    b.onclick = aoTocar;
    return b;
  }
  const qtdGrifos = (n) => (n === 1 ? '1 grifo' : n + ' grifos');
  function desenharColecoesBiblioteca(mostrar) {
    const grade = $('b-colecoes');
    $('b-rot-colecoes').classList.toggle('escondido', !mostrar); grade.classList.toggle('escondido', !mostrar);
    if (!mostrar) return;
    grade.innerHTML = '';
    estado.colecoes.slice().sort(CADASTROS['cad-colecao'].ordem).forEach((c) => {
      const n = estado.grifos.filter((g) => g.colecao_id === c.id).length; const np = pastasDe(c.id).length;
      grade.appendChild(cartaoPasta(iconeColecao(c), c.nome, qtdGrifos(n) + (np ? ' · ' + np + (np === 1 ? ' pasta' : ' pastas') : ''), () => abrirColecao(c.id)));
    });
    const nova = el('button', 'cartao-pasta novo'); nova.type = 'button';
    const ic = el('span', 'cp-ic'); ic.innerHTML = '<svg><use href="#i-mais"/></svg>'; nova.appendChild(ic); nova.appendChild(el('span', 'cp-nome', 'Nova coleção'));
    nova.onclick = () => abrirCadastro(CADASTROS['cad-colecao']);
    grade.appendChild(nova);
  }
  function listaDeGrifos(box, lista, vazio) {
    box.innerHTML = '';
    if (!lista.length) { box.appendChild(el('section', 'card vazio-card', vazio)); return; }
    const s = el('section', 'card card-lista'); const ul = el('ul'); s.appendChild(ul); box.appendChild(s);
    lista.slice().sort(ordemGrifo).forEach((g) => ul.appendChild(itemGrifo(g)));
  }
  function desenharColecao() {
    const c = colecaoPorId(colecaoAtual); if (!c) return;
    buscaAtual = { termos: [], tags: [] };
    const pastas = pastasDe(c.id);
    const grade = $('c-pastas'); grade.innerHTML = '';
    pastas.forEach((p) => grade.appendChild(cartaoPasta(iconePasta(p), p.nome, qtdGrifos(estado.grifos.filter((g) => g.pasta_id === p.id).length), () => abrirPastaTela(p.id))));
    const nova = el('button', 'cartao-pasta novo'); nova.type = 'button';
    const ic = el('span', 'cp-ic'); ic.innerHTML = '<svg><use href="#i-mais"/></svg>'; nova.appendChild(ic); nova.appendChild(el('span', 'cp-nome', 'Nova pasta'));
    nova.onclick = () => abrirCadastro(CAD_PASTA);
    grade.appendChild(nova);
    const ids = {}; pastas.forEach((p) => { ids[p.id] = 1; });
    const soltos = estado.grifos.filter((g) => g.colecao_id === c.id && !ids[g.pasta_id]);
    $('c-rot-lista').textContent = pastas.length ? 'Fora das pastas' : 'Grifos';
    listaDeGrifos($('c-lista'), soltos, pastas.length ? 'Todos os grifos desta coleção estão nas pastas.' : 'Nenhum grifo nesta coleção ainda.');
  }
  function desenharPasta() {
    const p = pastaPorId(pastaAtual); if (!p) return;
    buscaAtual = { termos: [], tags: [] };
    const c = colecaoPorId(p.colecao_id);
    $('p-caminho').textContent = (c ? c.nome : '') + ' › ' + p.nome;
    listaDeGrifos($('p-lista'), estado.grifos.filter((g) => g.pasta_id === p.id), 'Nenhum grifo nesta pasta ainda.');
  }

  // ---------- Perfil ----------
  function desenharPerfil() {
    const u = usuarioLocal();
    if (ehGoogle()) {
      $('conta-email').textContent = (conta && conta.email) || 'Conta Google';
      $('conta-onde').textContent = 'Seus dados ficam na planilha "' + (planilha && planilha.nome ? planilha.nome : NOME_PLANILHA) + '" do seu Google Drive.';
      $('btn-backup').textContent = 'Baixar cópia dos dados (.csv)';
      $('backup-info').textContent = 'Os dados já ficam salvos no seu Drive. A cópia abre no Excel ou no Google Planilhas.';
    } else {
      $('conta-email').textContent = (u ? u.nome : 'Usuário') + ' · sem conta';
      $('conta-onde').textContent = 'Seus dados ficam só neste aparelho. Se apagar o app ou os dados do navegador, eles se perdem: faça backup.';
      $('btn-backup').textContent = 'Fazer backup (.json)';
      const ult = Number(guardar.ler('grifo-backup-' + sessao.id, 0));
      $('backup-info').textContent = ult ? 'Último backup: ' + new Date(ult).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) + '.'
        : 'Você ainda não fez backup. Guarde o arquivo no iCloud, Google Drive ou mande para o seu e-mail.';
    }
    $('btn-restaurar').classList.toggle('escondido', !ehLocal());
    $('btn-apagar-local').classList.toggle('escondido', !ehLocal());
    $('btn-sair').textContent = ehLocal() ? 'Sair (trocar de usuário)' : 'Sair';
    $('versao-app').textContent = 'Versão ' + VERSAO;
    dicaInstalar($('perfil-instalar'), ehLocal());
  }

  // ---------- Backup ----------
  // Google: os dados já estão no Drive; o botão baixa uma cópia .csv (separada por ";" para abrir no Excel em português).
  // Sem conta: backup completo em .json, que pode ser restaurado aqui ou em outro aparelho.
  function montarCsv() {
    const cel = (v) => { const t = v === undefined || v === null ? '' : String(v); return /[;"\n\r]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
    const linhas = ['Grifo - backup de ' + new Date().toLocaleString('pt-BR')];
    Object.keys(TABELAS).forEach((t) => {
      linhas.push('', '[' + t + ']', TABELAS[t].map(cel).join(';'));
      listaDe(t).forEach((i) => linhas.push(TABELAS[t].map((c) => cel(typeof i[c] === 'number' ? String(i[c]).replace('.', ',') : i[c])).join(';')));
    });
    return '﻿' + linhas.join('\r\n');
  }
  function montarJson() {
    const dados = {};
    Object.keys(TABELAS).forEach((t) => { dados[t] = listaDe(t); });
    const u = usuarioLocal();
    return JSON.stringify({ app: 'Grifo', formato: 1, versao: VERSAO, criado_em: new Date().toISOString(), nome: u ? u.nome : '', dados });
  }
  // lê um backup .json e devolve o estado (ou null se o arquivo não for do app)
  function lerBackup(txt) {
    let o; try { o = JSON.parse(txt); } catch (e) { return null; }
    if (!o || o.app !== 'Grifo' || !o.dados || typeof o.dados !== 'object') return null;
    const e = estadoVazio();
    Object.keys(TABELAS).forEach((t) => {
      const l = o.dados[t];
      if (Array.isArray(l)) e[CHAVES[t]] = l.filter((x) => x && typeof x === 'object' && x.id).map((x) => {
        const r = {}; TABELAS[t].forEach((c) => { r[c] = x[c] === undefined || x[c] === null ? '' : x[c]; }); return r;
      });
    });
    return { nome: String(o.nome || '').slice(0, 40), estado: e };
  }

  async function compartilharArquivo(conteudo, nome, tipo) {
    const arq = new File([conteudo], nome, { type: tipo });
    if (navigator.canShare && navigator.canShare({ files: [arq] })) {
      try { await navigator.share({ files: [arq], title: 'Backup Grifo' }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
    }
    const a = el('a'); a.href = URL.createObjectURL(arq); a.download = arq.name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return true;
  }

  async function fazerBackup() {
    if (ehGoogle()) {
      if (await compartilharArquivo(montarCsv(), 'grifo-dados-' + hoje() + '.csv', 'text/csv')) avisar('Cópia dos dados pronta');
      return;
    }
    const ok = await compartilharArquivo(montarJson(), 'grifo-backup-' + hoje() + '.json', 'application/json');
    if (ok) { guardar.gravar('grifo-backup-' + sessao.id, Date.now()); avisar('Backup pronto'); desenhar(); atualizarStatus(); }
  }
  $('btn-backup').onclick = fazerBackup;

  // restaurar: no Perfil (troca os dados do usuário atual) ou na tela de entrar (cria um usuário com os dados)
  let destinoImportar = null;
  function escolherArquivo(destino) { destinoImportar = destino; $('arq-importar').value = ''; $('arq-importar').click(); }
  $('arq-importar').addEventListener('change', async () => {
    const f = $('arq-importar').files[0]; if (!f) return;
    const b = lerBackup(await f.text());
    if (!b) { avisar('Esse arquivo não é um backup do Grifo'); return; }
    if (destinoImportar === 'login') { prepararImportacaoNoLogin(b); return; }
    const n = Object.keys(CHAVES).reduce((t, k) => t + b.estado[CHAVES[k]].length, 0);
    if (!confirm('Restaurar este backup (' + n + ' registros)? Os dados atuais deste usuário serão substituídos.')) return;
    estado = b.estado; salvarEstado();
    desenhar(); atualizarStatus(); avisar('Backup restaurado');
  });
  $('btn-restaurar').onclick = () => escolherArquivo('perfil');
  $('btn-apagar-local').onclick = () => {
    const u = usuarioLocal(); if (!u) return;
    if (!confirm('Apagar TODOS os dados de ' + u.nome + ' deste aparelho? Isso não pode ser desfeito.')) return;
    if (!confirm('Tem certeza? Se não tiver backup, os dados serão perdidos.')) return;
    guardar.apagar(chaveDados()); guardar.apagar('grifo-backup-' + u.id);
    locais = locais.filter((x) => x.id !== u.id); guardar.gravar(CHAVE_LOCAIS, locais);
    sair(); avisar('Dados apagados deste aparelho');
  };

  // ---------- Modo sem conta: lembrete de backup e dica de instalar ----------
  function desenharAlertaBackup() {
    const box = $('alerta-backup');
    let atrasado = false, ult = 0;
    if (ehLocal() && secao === 'home') {
      ult = Number(guardar.ler('grifo-backup-' + sessao.id, 0));
      const u = usuarioLocal();
      const desde = ult || (u && u.criado_em ? Date.parse(u.criado_em) : Date.now());
      atrasado = Date.now() - desde > 7 * 86400000;
    }
    box.classList.toggle('escondido', !atrasado);
    if (!atrasado) return;
    box.innerHTML = '';
    box.appendChild(el('span', '', ult ? 'Seu último backup tem mais de 7 dias.' : 'Você ainda não fez backup dos seus dados.'));
    const b = el('button', 'link', 'Fazer backup'); b.type = 'button'; b.onclick = fazerBackup; box.appendChild(b);
  }
  const instalado = () => !!(navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));
  function dicaInstalar(box, mostrarSe) {
    if (!mostrarSe || instalado()) { box.classList.add('escondido'); return; }
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    box.innerHTML = '<b>Instale o app na tela de início.</b> Assim ele abre como um app e o aparelho guarda seus dados com mais segurança. ' +
      (ios ? 'No Safari, toque em <b>Compartilhar</b> e depois em <b>Adicionar à Tela de Início</b>.'
        : 'No Chrome, abra o menu <b>⋮</b> e toque em <b>Instalar app</b> (ou <b>Adicionar à tela inicial</b>).');
    box.classList.remove('escondido');
  }

  // ---------- Desenho geral ----------
  function desenhar() {
    if ($('tela-app').classList.contains('escondido')) return;
    desenharAlertaBackup();
    if (secao === 'home') desenharHome();
    else if (secao === 'biblioteca') desenharBiblioteca();
    else if (secao === 'perfil') desenharPerfil();
    else if (CADASTROS[secao]) desenharCadastro();
    else if (secao === 'colecao') desenharColecao();
    else if (secao === 'pasta') desenharPasta();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden || $('tela-app').classList.contains('escondido')) return;
    desenhar(); sincronizar();
  });
  window.addEventListener('online', sincronizar);
  window.addEventListener('offline', atualizarStatus);

  // ---------- Entrar sem conta (nome + PIN, dados só neste aparelho) ----------
  // O PIN só tranca a entrada neste aparelho (não criptografa os dados). Guardamos um resumo (hash) dele, nunca o PIN.
  async function resumoPin(sal, pin) {
    const txt = 'grifo:' + sal + ':' + pin;
    if (window.crypto && crypto.subtle) {
      const b = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt)));
      return Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
    }
    let h = 5381; for (let i = 0; i < txt.length; i++) h = ((h * 33) ^ txt.charCodeAt(i)) >>> 0;
    return 'x' + h.toString(16);
  }
  let llModo = 'criar';       // 'criar' | 'entrar'
  let llEscolhido = null;     // usuário escolhido para entrar
  let importando = null;      // backup carregado na tela de entrar, esperando nome + PIN
  const msgLocal = (t, erro) => { $('msg-local').className = 'msg' + (erro ? ' erro' : ''); $('msg-local').textContent = t || ''; };

  function abrirLoginLocal(modo) {
    $('login-escolha').classList.add('escondido'); $('login-local').classList.remove('escondido');
    llModo = modo || (locais.length ? 'entrar' : 'criar');
    if (llModo === 'entrar' && !llEscolhido && locais.length === 1) llEscolhido = locais[0];
    desenharLoginLocal();
  }
  function desenharLoginLocal() {
    const criar = llModo === 'criar';
    $('ll-titulo').textContent = importando ? 'Restaurar backup' : criar ? 'Criar usuário neste aparelho' : 'Quem está usando?';
    const box = $('ll-contas'); box.innerHTML = '';
    box.classList.toggle('escondido', criar);
    if (!criar) locais.forEach((u) => {
      const b = el('button', '', u.nome); b.type = 'button'; b.setAttribute('aria-pressed', String(!!llEscolhido && llEscolhido.id === u.id));
      b.onclick = () => { llEscolhido = u; desenharLoginLocal(); $('ll-pin').focus(); };
      box.appendChild(b);
    });
    $('ll-rot-nome').classList.toggle('escondido', !criar);
    $('ll-rot-pin2').classList.toggle('escondido', !criar);
    $('ll-pin').closest('label').classList.toggle('escondido', !criar && !llEscolhido);
    $('ll-entrar').classList.toggle('escondido', !criar && !llEscolhido);
    $('ll-entrar').textContent = criar ? (importando ? 'Restaurar e entrar' : 'Criar e entrar') : 'Entrar';
    $('ll-alternar').classList.toggle('escondido', !!importando || (criar && !locais.length));
    $('ll-alternar').textContent = criar ? 'Já tenho usuário neste aparelho' : 'Criar outro usuário';
    $('ll-importar').classList.toggle('escondido', !!importando);
    $('ll-pin').value = ''; $('ll-pin2').value = '';
    dicaInstalar($('ll-instalar'), true);
  }
  function prepararImportacaoNoLogin(b) {
    importando = b; llModo = 'criar'; desenharLoginLocal();
    $('ll-nome').value = b.nome;
    msgLocal('Backup carregado' + (b.nome ? ' (' + b.nome + ')' : '') + '. Confirme o nome e crie um PIN para entrar.');
  }
  $('btn-local').onclick = () => { msgLocal(''); abrirLoginLocal(); };
  $('ll-alternar').onclick = () => { msgLocal(''); llEscolhido = null; abrirLoginLocal(llModo === 'criar' ? 'entrar' : 'criar'); };
  $('ll-importar').onclick = () => escolherArquivo('login');
  $('ll-voltar').onclick = () => {
    importando = null; llEscolhido = null; msgLocal('');
    $('login-local').classList.add('escondido'); $('login-escolha').classList.remove('escondido');
  };
  $('form-local').addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = $('ll-pin').value.trim();
    if (!/^\d{4,6}$/.test(pin)) { msgLocal('O PIN deve ter de 4 a 6 números.', true); $('ll-pin').focus(); return; }
    if (llModo === 'entrar') {
      if (!llEscolhido) return;
      if (await resumoPin(llEscolhido.sal, pin) !== llEscolhido.pin) { msgLocal('PIN incorreto.', true); $('ll-pin').value = ''; $('ll-pin').focus(); return; }
      entrarLocal(llEscolhido); return;
    }
    const nome = $('ll-nome').value.trim().replace(/\s+/g, ' ');
    if (nome.length < 2) { msgLocal('Digite seu nome.', true); $('ll-nome').focus(); return; }
    if (locais.some((u) => u.nome.toLowerCase() === nome.toLowerCase())) { msgLocal('Já existe um usuário com esse nome neste aparelho.', true); return; }
    if (pin !== $('ll-pin2').value.trim()) { msgLocal('Os dois PINs não são iguais.', true); $('ll-pin2').focus(); return; }
    const u = { id: novoId(), nome, sal: novoId(), criado_em: new Date().toISOString() };
    u.pin = await resumoPin(u.sal, pin);
    locais.push(u); guardar.gravar(CHAVE_LOCAIS, locais);
    if (importando) guardar.gravar('grifo-local-' + u.id, importando.estado);
    importando = null;
    entrarLocal(u);
  });
  function entrarLocal(u) {
    definirSessao({ modo: 'local', id: u.id });
    llEscolhido = null; msgLocal(''); $('ll-nome').value = '';
    // pede ao navegador para não apagar os dados do app quando faltar espaço
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* */ }
    abrirApp();
  }

  // ---------- Mudar a forma de acesso (sem conta ↔ Google), a qualquer momento ----------
  // Sem conta → Google: confirma o PIN, entra no Google e o app junta os dados do aparelho aos do Drive.
  //   Depois que tudo subiu para o Drive, o usuário sem conta é apagado do aparelho.
  // Google → sem conta: o acesso ao Google tem de estar válido e sincronizado; a pessoa cria nome + PIN,
  //   os dados são copiados para o aparelho e o app sai do Google. A planilha continua no Drive.
  const CHAVE_MIGRAR = 'grifo-migrar'; // { de: 'local', id, fase: 'copiar'|'enviar' } | { de: 'google', fase: 'confirmar' }
  const migracao = () => guardar.ler(CHAVE_MIGRAR, null);

  function continuarMigracao() {
    const m = migracao();
    if (!m || m.de !== 'local' || m.fase !== 'copiar' || !ehGoogle()) return;
    const dados = guardar.ler('grifo-local-' + m.id, null);
    if (dados) {
      // junta por id: o que só existe no aparelho sobe; o que existe nos dois fica com a versão mais recente
      emLoteDe(() => Object.keys(TABELAS).forEach((t) => {
        const lista = dados[CHAVES[t]] || [];
        const atuais = {}; listaDe(t).forEach((x) => { atuais[x.id] = x; });
        const trocar = [];
        lista.forEach((x) => {
          if (!x || !x.id) return;
          const y = atuais[x.id];
          if (!y) registrar(t, x);
          else if (String(x.registrado_em || '') > String(y.registrado_em || '')) trocar.push(x);
        });
        if (trocar.length) substituirVarios(t, trocar);
      }));
    }
    guardar.gravar(CHAVE_MIGRAR, Object.assign({}, m, { fase: 'enviar' }));
  }
  // chamado depois de cada sincronização: quando a fila esvazia, os dados do aparelho já estão no Drive
  function concluirMigracao() {
    const m = migracao();
    if (!m || m.de !== 'local' || m.fase !== 'enviar' || !ehGoogle() || ultimoErro || estado.fila.length) return;
    guardar.apagar('grifo-local-' + m.id); guardar.apagar('grifo-backup-' + m.id);
    locais = locais.filter((x) => x.id !== m.id); guardar.gravar(CHAVE_LOCAIS, locais);
    guardar.apagar(CHAVE_MIGRAR);
    avisar('Pronto! Seus dados agora ficam no seu Google Drive.');
  }

  function abrirTrocaAcesso() {
    abrirFolha('Forma de acesso', (c) => {
      const u = usuarioLocal();
      const atual = el('div', 'acesso-atual');
      atual.appendChild(el('small', 'muted', 'Hoje você usa'));
      atual.appendChild(el('b', '', ehGoogle() ? 'Conta Google' + (conta && conta.email ? ' · ' + conta.email : '') : 'Sem conta, neste aparelho' + (u ? ' · ' + u.nome : '')));
      atual.appendChild(el('small', 'muted', ehGoogle() ? 'Dados na planilha do seu Google Drive, em qualquer aparelho.' : 'Dados só neste aparelho, protegidos pelo seu PIN.'));
      c.appendChild(atual);
      if (ehLocal()) montarLocalParaGoogle(c, u); else montarGoogleParaLocal(c);
      if (emBoasVindas) {
        // ainda no primeiro acesso: dá para desistir e voltar à tela de entrar
        const v = el('button', 'link centro-bloco espaco-cima', ehLocal() ? 'Desistir deste usuário e voltar à tela de entrar' : 'Sair e voltar à tela de entrar'); v.type = 'button';
        v.onclick = () => {
          if (ehLocal()) {
            if (!confirm('Apagar o usuário ' + (u ? u.nome : '') + ' que você acabou de criar e voltar à tela de entrar?')) return;
            guardar.apagar(chaveDados()); locais = locais.filter((x) => !u || x.id !== u.id); guardar.gravar(CHAVE_LOCAIS, locais);
          }
          fecharFolha(); emBoasVindas = false; sair();
        };
        c.appendChild(v);
      }
    });
  }

  const ICONE_GOOGLE = '<svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.4 30.2 0 24 0 14.6 0 6.6 5.4 2.6 13.3l7.8 6C12.3 13.6 17.6 9.5 24 9.5z"/><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 7l7.5 5.8c4.4-4 6.8-10 6.8-17.3z"/><path fill="#FBBC05" d="M10.4 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6C1 16.6 0 20.2 0 24s1 7.4 2.6 10.7l7.8-6z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.4 0-11.7-4.1-13.6-9.8l-7.8 6C6.6 42.6 14.6 48 24 48z"/></svg>';

  function montarLocalParaGoogle(c, u) {
    c.appendChild(el('div', 'sub-rotulo', 'Passar para a conta Google'));
    if (!temGoogle) { c.appendChild(el('p', 'muted pequeno', 'Esta instalação do app não tem a entrada com Google configurada.')); return; }
    c.appendChild(el('p', 'muted pequeno', 'Seus dados vão para uma planilha no seu Google Drive e você passa a entrar de qualquer aparelho. ' +
      'O que você já registrou aqui é levado junto; depois que tudo chegar ao Drive, o usuário sem conta sai deste aparelho.'));
    const f = el('form', 'formulario');
    const l = el('label', '', 'Para confirmar, digite seu PIN'); const i = el('input'); i.type = 'password'; i.inputMode = 'numeric'; i.maxLength = 6; i.autocomplete = 'off'; i.placeholder = '••••';
    l.appendChild(i); f.appendChild(l);
    const msg = el('p', 'msg erro'); f.appendChild(msg);
    const b = el('button', 'google'); b.type = 'submit';
    b.innerHTML = ICONE_GOOGLE + ' Confirmar e entrar com Google';
    f.appendChild(b);
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!u) return;
      if (!navigator.onLine) { msg.textContent = 'Precisa de internet para entrar no Google.'; return; }
      if (await resumoPin(u.sal, i.value.trim()) !== u.pin) { msg.textContent = 'PIN incorreto.'; i.value = ''; i.focus(); return; }
      salvarEstado();
      guardar.gravar(CHAVE_MIGRAR, { de: 'local', id: u.id, fase: 'copiar', em: Date.now() });
      // começa limpo do lado do Google neste aparelho
      token = null; conta = null; [CHAVE_TOKEN, CHAVE_CONTA, 'grifo-dados', 'grifo-planilha', 'grifo-renovou', 'grifo-sinc'].forEach(guardar.apagar);
      msg.className = 'msg'; msg.textContent = 'Abrindo o Google…';
      irParaGoogle(false);
    };
    c.appendChild(f);
    setTimeout(() => i.focus(), 80);
  }

  function montarGoogleParaLocal(c) {
    c.appendChild(el('div', 'sub-rotulo', 'Passar a usar sem conta, só neste aparelho'));
    c.appendChild(el('p', 'muted pequeno', 'Seus dados são copiados para este aparelho e o app sai da sua conta Google. ' +
      'A planilha continua no seu Drive (você pode apagá-la lá, se quiser). Sem conta, os dados ficam só neste aparelho: faça backups.'));
    const box = el('div'); c.appendChild(box);
    const pronto = () => ehGoogle() && tokenValido() && navigator.onLine && !estado.fila.length && !ultimoErro && !sincronizando;
    function desenharPasso() {
      box.innerHTML = '';
      if (!navigator.onLine) { box.appendChild(el('p', 'msg erro', 'Conecte-se à internet: antes de trocar, o app confere que tudo está no Drive.')); return; }
      if (!tokenValido()) {
        box.appendChild(el('p', 'muted pequeno', 'Para sua segurança, confirme que é você entrando no Google de novo.'));
        const b = el('button', 'google', 'Confirmar no Google'); b.type = 'button';
        b.onclick = () => { guardar.gravar(CHAVE_MIGRAR, { de: 'google', fase: 'confirmar', em: Date.now() }); guardar.apagar('grifo-renovou'); irParaGoogle(false); };
        box.appendChild(b); return;
      }
      if (!pronto()) {
        const aberta = () => !$('folha').classList.contains('escondido') && box.isConnected;
        if (ultimoErro && !sincronizando) {
          box.appendChild(el('p', 'msg erro', ultimoErro));
          const b = el('button', 'cinza largo', 'Tentar de novo'); b.type = 'button';
          b.onclick = () => { ultimoErro = ''; box.innerHTML = ''; box.appendChild(el('p', 'muted pequeno', 'Conferindo se está tudo salvo no Drive…')); sincronizar().then(() => { if (aberta()) desenharPasso(); }); };
          box.appendChild(b); return;
        }
        box.appendChild(el('p', 'muted pequeno', 'Conferindo se está tudo salvo no Drive…'));
        if (sincronizando) setTimeout(() => { if (aberta()) desenharPasso(); }, 700);
        else sincronizar().then(() => { if (aberta()) desenharPasso(); });
        return;
      }
      const f = el('form', 'formulario');
      const ln = el('label', '', 'Seu nome'); const n = el('input'); n.maxLength = 40; n.value = ((conta && conta.nome) || '').split(' ')[0]; n.autocomplete = 'off'; ln.appendChild(n); f.appendChild(ln);
      const lp = el('label', '', 'Crie um PIN (4 a 6 números)'); const p1 = el('input'); p1.type = 'password'; p1.inputMode = 'numeric'; p1.maxLength = 6; p1.autocomplete = 'off'; p1.placeholder = '••••'; lp.appendChild(p1); f.appendChild(lp);
      const lp2 = el('label', '', 'Repita o PIN'); const p2 = el('input'); p2.type = 'password'; p2.inputMode = 'numeric'; p2.maxLength = 6; p2.autocomplete = 'off'; p2.placeholder = '••••'; lp2.appendChild(p2); f.appendChild(lp2);
      const msg = el('p', 'msg erro'); f.appendChild(msg);
      const b = el('button', 'primario largo', 'Copiar para este aparelho e sair do Google'); b.type = 'submit'; f.appendChild(b);
      f.onsubmit = async (e) => {
        e.preventDefault();
        const nome = n.value.trim().replace(/\s+/g, ' ');
        if (nome.length < 2) { msg.textContent = 'Digite seu nome.'; n.focus(); return; }
        if (locais.some((x) => x.nome.toLowerCase() === nome.toLowerCase())) { msg.textContent = 'Já existe um usuário com esse nome neste aparelho.'; n.focus(); return; }
        if (!/^\d{4,6}$/.test(p1.value.trim())) { msg.textContent = 'O PIN deve ter de 4 a 6 números.'; p1.focus(); return; }
        if (p1.value.trim() !== p2.value.trim()) { msg.textContent = 'Os dois PINs não são iguais.'; p2.focus(); return; }
        if (!pronto()) { desenharPasso(); return; }
        const u = { id: novoId(), nome, sal: novoId(), criado_em: new Date().toISOString() };
        u.pin = await resumoPin(u.sal, p1.value.trim());
        const copia = estadoVazio();
        Object.values(CHAVES).forEach((k) => { copia[k] = JSON.parse(JSON.stringify(estado[k] || [])); });
        guardar.gravar('grifo-local-' + u.id, copia);
        locais.push(u); guardar.gravar(CHAVE_LOCAIS, locais);
        // sai do Google (revoga o acesso e apaga a cópia do Google deste aparelho)
        if (token) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(token.valor), { method: 'POST' }).catch(() => {});
        token = null; conta = null; planilha = null;
        [CHAVE_TOKEN, CHAVE_CONTA, 'grifo-dados', 'grifo-planilha', 'grifo-renovou', 'grifo-sinc', CHAVE_MIGRAR].forEach(guardar.apagar);
        fecharFolha(); emBoasVindas = false;
        entrarLocal(u);
        avisar('Pronto! Agora seus dados ficam só neste aparelho.');
      };
      box.appendChild(f);
    }
    desenharPasso();
  }
  $('btn-acesso').onclick = abrirTrocaAcesso;
  $('bv-acesso').onclick = abrirTrocaAcesso;

  // ---------- Boas-vindas (só no primeiro acesso) ----------
  let emBoasVindas = false;
  function abrirBoasVindas() {
    emBoasVindas = true;
    const u = usuarioLocal();
    const nome = ((u ? u.nome : (conta && conta.nome)) || '').split(' ')[0];
    $('bv-ola').textContent = nome ? 'Boas-vindas, ' + nome + '!' : 'Boas-vindas!';
    mostrar('boas-vindas');
  }
  $('bv-continuar').onclick = () => {
    definirPref('boas_vindas', new Date().toISOString());
    emBoasVindas = false;
    secao = 'home';
    entrarNoApp();
    avisar('Tudo pronto!');
  };

  // ---------- Abrir o app ----------
  async function abrirApp() {
    carregarEstado();
    const t = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'short' });
    $('data-hoje').textContent = t.charAt(0).toUpperCase() + t.slice(1);
    $('tela-app').classList.remove('carregando');
    // Google, primeira vez neste aparelho: traz os dados do Drive antes (a pessoa pode já ter usado em outro aparelho)
    const m = migracao();
    if (ehGoogle() && ((!pref('boas_vindas', '') && !guardar.ler('grifo-sinc', 0)) || (m && m.de === 'local' && m.fase === 'copiar')) && navigator.onLine && tokenValido()) {
      mostrar('login');
      $('login-escolha').classList.remove('escondido'); $('login-local').classList.add('escondido');
      $('msg-login').className = 'msg'; $('msg-login').textContent = 'Carregando seus dados do Drive…';
      await sincronizar();
      $('msg-login').textContent = '';
    }
    if (!pref('boas_vindas', '')) { abrirBoasVindas(); return; }
    entrarNoApp();
    // voltou do Google para confirmar a troca para "sem conta": continua de onde parou
    if (ehGoogle() && m && m.de === 'google') { guardar.apagar(CHAVE_MIGRAR); irPara('perfil'); abrirTrocaAcesso(); }
  }
  function entrarNoApp() {
    if (ehLocal()) semearColecoes();
    mostrar('app');
    irPara(secao); atualizarStatus(); sincronizar();
  }

  // ---------- Início ----------
  (function iniciar() {
    if (!temGoogle) { ['btn-google', 'txt-google', 'ou-google'].forEach((id) => $(id).classList.add('escondido')); }
    const ret = temGoogle ? lerRetornoDoGoogle() : null;
    if (ret && ret.ok) { definirSessao({ modo: 'google' }); guardar.apagar('grifo-renovou'); }
    if (ret && ret.erro) {
      const mg = migracao();
      if (mg && mg.de === 'local' && locais.some((x) => x.id === mg.id)) {
        // desistiu de passar para o Google: continua sem conta, como estava
        guardar.apagar(CHAVE_MIGRAR); definirSessao({ modo: 'local', id: mg.id }); abrirApp();
        avisar('Você continua sem conta, neste aparelho.'); return;
      }
      if (mg && mg.de === 'google') guardar.apagar(CHAVE_MIGRAR);
      const jaEntrou = ehGoogle() && !!conta;
      if (jaEntrou && (ret.erro === 'interaction_required' || ret.erro === 'login_required' || ret.erro === 'consent_required')) {
        ultimoErro = 'Toque em "Sincronizar" para entrar de novo no Google.';
        abrirApp(); return;
      }
      if (jaEntrou && ret.erro === 'access_denied') { abrirApp(); return; }
      if (!jaEntrou) definirSessao(null);
      mostrar('login');
      $('msg-login').className = 'msg erro';
      $('msg-login').textContent = ret.erro === 'access_denied' ? 'Você cancelou a entrada com o Google.'
        : ret.erro === 'sem_drive' ? 'Para guardar seus dados, marque a permissão do Google Drive ao entrar.'
        : 'Não foi possível entrar (' + ret.erro + '). Tente de novo.';
      return;
    }
    if (ehLocal() && !usuarioLocal()) definirSessao(null); // usuário apagado
    if (ehGoogle() && !temGoogle) definirSessao(null);
    if (ehLocal() || (ehGoogle() && (tokenValido() || conta))) { abrirApp(); return; }
    definirSessao(null);
    mostrar('login');
  })();

  // Menu de baixo: é um componente só, fora da área que rola, com a mesma altura em todas as páginas.
  // No app instalado do iPhone, o iOS às vezes deixa uma faixa no fim da tela fora da página.
  // Quando a faixa existe, o menu tira o espaço extra de baixo (conta feita só ao abrir ou girar a tela).
  function colarMenu() {
    const menu = document.querySelector('.menu');
    if (!menu) return;
    let faixa = 0;
    if (navigator.standalone && window.innerWidth < 820) {
      const retrato = window.matchMedia('(orientation: portrait)').matches;
      faixa = Math.round((retrato ? screen.height : screen.width) - window.innerHeight);
    }
    menu.classList.toggle('sem-folga', faixa > 1 && faixa < 120);
  }
  ['resize', 'orientationchange', 'pageshow', 'load'].forEach((ev) => window.addEventListener(ev, () => setTimeout(colarMenu, 60)));
  colarMenu();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Atualização automática: procura versão nova ao abrir/voltar para o app e a cada 30 min.
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((reg) => {
      const procurar = () => reg.update().catch(() => {});
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') procurar(); });
      window.addEventListener('focus', procurar);
      setInterval(procurar, 30 * 60 * 1000);
    }).catch(() => {});
    let jaTinhaVersao = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (jaTinhaVersao) $('nova-versao').classList.remove('escondido');
      jaTinhaVersao = true;
    });
    $('nv-atualizar').addEventListener('click', () => location.reload());
  }
})();
