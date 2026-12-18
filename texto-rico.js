/* G_rifo — texto formatado dos grifos.
 *
 * O texto é guardado em Markdown (legível na planilha) e mostrado já formatado.
 * Sintaxe usada pelo app:
 *   **negrito**   *itálico*   ++sublinhado++   ==marca-texto==   `código`   [texto](https://link)
 *   {azul}texto colorido{/azul}   (cores: azul, celeste, cinza, vermelho)
 *   # Título   ## Subtítulo   - item   1. item   - [ ] tarefa   - [x] feita   > citação   ---   ```bloco de código```
 * Cada linha do editor vira uma linha do texto; linhas em branco são mantidas.
 *
 * window.GrifoTexto = { paraHtml(md), textoPlano(md), montarEditor(md) -> { caixa, ler(), focar() }, alternarTarefa(md, n), CORES }
 */
(function () {
  'use strict';

  const CORES = { azul: '#4a7bf7', celeste: '#8fb0ff', cinza: '#8e8e93', vermelho: '#ff6b6b' };
  const NOMES_COR = { azul: 'Azul', celeste: 'Celeste', cinza: 'Cinza', vermelho: 'Vermelho' };
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  // ---------- Markdown -> HTML (sempre escapa o texto; só gera as tags conhecidas) ----------
  function linkSeguro(u) {
    try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : ''; } catch (e) { return ''; }
  }
  function inline(txt) {
    const guard = [];
    const guardar = (html) => { guard.push(html); return '\u0000' + (guard.length - 1) + '\u0000'; };
    let t = String(txt);
    t = t.replace(/\\([\\*`[\]{}~=+#>\-_.!])/g, (m, c) => guardar(esc(c)));          // caracteres escapados
    t = t.replace(/`([^`]+)`/g, (m, c) => guardar('<code>' + esc(c) + '</code>'));     // código
    t = esc(t);
    t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, a, u) => {
      const h = linkSeguro(u.replace(/&amp;/g, '&'));
      return h ? guardar('<a href="' + esc(h) + '" target="_blank" rel="noopener noreferrer">') + a + guardar('</a>') : m;
    });
    t = t.replace(/\*\*([^*]+?)\*\*/g, '<b>$1</b>');
    t = t.replace(/\*([^*]+?)\*/g, '<i>$1</i>');
    t = t.replace(/\+\+([^+]+?)\+\+/g, '<u>$1</u>');
    t = t.replace(/~~([^~]+?)~~/g, '<s>$1</s>');
    t = t.replace(/==([^=]+?)==/g, '<mark>$1</mark>');
    t = t.replace(/\{(azul|celeste|cinza|vermelho)\}([\s\S]*?)\{\/\1\}/g, (m, c, x) => '<span class="cor-' + c + '" style="color:' + CORES[c] + '">' + x + '</span>');
    return t.replace(/\u0000(\d+)\u0000/g, (m, i) => guard[Number(i)]);
  }

  // divide o texto em blocos: [{ tipo, linhas }]
  function blocos(md) {
    const ls = String(md || '').replace(/\r\n?/g, '\n').split('\n');
    const r = [];
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      if (/^```/.test(l)) {
        const cod = []; i++;
        while (i < ls.length && !/^```\s*$/.test(ls[i])) { cod.push(ls[i]); i++; }
        r.push({ tipo: 'codigo', linhas: cod }); continue;
      }
      let tipo = 'linha', conteudo = l, extra = null;
      let m;
      if (/^ {0,3}(-{3,}|\*{3,})\s*$/.test(l)) tipo = 'hr';
      else if ((m = /^(#{1,2})\s+(.*)$/.exec(l))) { tipo = m[1].length === 1 ? 'h1' : 'h2'; conteudo = m[2]; }
      else if ((m = /^\s*[-*]\s+\[( |x|X)\]\s?(.*)$/.exec(l))) { tipo = 'check'; extra = m[1] !== ' '; conteudo = m[2]; }
      else if ((m = /^\s*[-*]\s+(.*)$/.exec(l))) { tipo = 'ul'; conteudo = m[1]; }
      else if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(l))) { tipo = 'ol'; conteudo = m[1]; }
      else if ((m = /^>\s?(.*)$/.exec(l))) { tipo = 'quote'; conteudo = m[1]; }
      const ult = r[r.length - 1];
      const agrupa = ['check', 'ul', 'ol', 'quote'].indexOf(tipo) >= 0;
      if (agrupa && ult && ult.tipo === tipo) ult.linhas.push(extra === null ? conteudo : { feito: extra, txt: conteudo });
      else r.push({ tipo, linhas: [extra === null ? conteudo : { feito: extra, txt: conteudo }] });
    }
    return r;
  }

  function paraHtml(md) {
    let nTarefa = 0;
    const linhaHtml = (t) => (t.trim() ? inline(t) : '<br>');
    return blocos(md).map((b) => {
      switch (b.tipo) {
        case 'codigo': return '<pre>' + (b.linhas.map(esc).join('\n') || '<br>') + '</pre>';
        case 'hr': return '<hr>';
        case 'h1': return '<h2>' + inline(b.linhas[0]) + '</h2>';
        case 'h2': return '<h3>' + inline(b.linhas[0]) + '</h3>';
        case 'ul': return '<ul>' + b.linhas.map((x) => '<li>' + linhaHtml(x) + '</li>').join('') + '</ul>';
        case 'ol': return '<ol>' + b.linhas.map((x) => '<li>' + linhaHtml(x) + '</li>').join('') + '</ol>';
        case 'check': return '<ul class="tarefas">' + b.linhas.map((x) => '<li data-n="' + (nTarefa++) + '" data-feito="' + (x.feito ? '1' : '0') + '">' + linhaHtml(x.txt) + '</li>').join('') + '</ul>';
        case 'quote': return '<blockquote>' + b.linhas.map((x) => '<div>' + linhaHtml(x) + '</div>').join('') + '</blockquote>';
        default: return '<div>' + linhaHtml(b.linhas[0]) + '</div>';
      }
    }).join('');
  }

  // texto sem marcação (busca, títulos, prévias e "Copiar")
  function textoPlano(md) {
    return blocos(md).map((b) => {
      if (b.tipo === 'hr') return '';
      if (b.tipo === 'codigo') return b.linhas.join('\n');
      return b.linhas.map((x, i) => {
        const t = typeof x === 'string' ? x : x.txt;
        const pre = b.tipo === 'ul' ? '• ' : b.tipo === 'ol' ? (i + 1) + '. ' : b.tipo === 'check' ? (x.feito ? '☑ ' : '☐ ') : '';
        return pre + t.replace(/\\(.)/g, '$1').replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/\{\/?(azul|celeste|cinza|vermelho)\}/g, '')
          .replace(/(\*\*|\+\+|~~|==|\*|`)/g, '');
      }).join('\n');
    }).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  // marca ou desmarca a tarefa número n (contando de 0, na ordem do texto)
  function alternarTarefa(md, n) {
    let k = -1;
    return String(md || '').split('\n').map((l) => {
      const m = /^(\s*[-*]\s+\[)( |x|X)(\].*)$/.exec(l);
      if (!m) return l;
      k++;
      return k === n ? m[1] + (m[2] === ' ' ? 'x' : ' ') + m[3] : l;
    }).join('\n');
  }

  // ---------- HTML do editor -> Markdown ----------
  const escMd = (t) => t.replace(/([\\*`[\]{}])/g, '\\$1').replace(/~~/g, '\\~\\~').replace(/==/g, '\\=\\=').replace(/\+\+/g, '\\+\\+');
  function corDe(css) {
    if (!css) return '';
    const d = document.createElement('div'); d.style.color = css; const alvo = d.style.color;
    for (const k in CORES) { d.style.color = CORES[k]; if (d.style.color === alvo) return k; }
    return '';
  }
  function envolver(txt, a, b) {
    if (!txt.trim()) return txt;
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(txt);
    return m[1] + a + m[2] + (b === undefined ? a : b) + m[3];
  }
  function inlineMd(no) {
    let r = '';
    no.childNodes.forEach((n) => {
      if (n.nodeType === 3) { r += escMd(n.nodeValue.replace(/\u00a0/g, ' ').replace(/\n/g, ' ')); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName.toLowerCase();
      if (tag === 'br') { r += '\n'; return; }
      if (tag === 'code') { r += n.textContent ? '`' + n.textContent.replace(/`/g, "'") + '`' : ''; return; }
      let t = inlineMd(n);
      const st = n.style || {};
      const peso = st.fontWeight;
      if (tag === 'a') { const h = linkSeguro(n.getAttribute('href') || ''); t = h && t.trim() ? '[' + t + '](' + h + ')' : t; }
      if (tag === 'mark' || (st.backgroundColor && st.backgroundColor !== 'transparent' && st.backgroundColor !== 'rgba(0, 0, 0, 0)')) t = envolver(t, '==');
      if (tag === 's' || tag === 'strike' || tag === 'del' || /line-through/.test(st.textDecoration || st.textDecorationLine || '')) t = envolver(t, '~~');
      if (tag === 'u' || tag === 'ins' || /underline/.test(st.textDecoration || st.textDecorationLine || '')) t = envolver(t, '++');
      if (tag === 'i' || tag === 'em' || st.fontStyle === 'italic') t = envolver(t, '*');
      if (tag === 'b' || tag === 'strong' || peso === 'bold' || Number(peso) >= 600) t = envolver(t, '**');
      const cor = corDe(tag === 'font' ? n.getAttribute('color') : st.color) || (/cor-(azul|celeste|cinza|vermelho)/.exec(n.className || '') || [])[1];
      if (cor) t = envolver(t, '{' + cor + '}', '{/' + cor + '}');
      r += t;
    });
    return r;
  }
  // linha comum que começa com um marcador de bloco: escapa para não virar lista/título
  const escInicio = (l) => (/^(#{1,2}\s|[-*]\s|\d+[.)]\s|>|```|-{3,}\s*$)/.test(l) ? '\\' + l : l);
  const BLOCOS = ['div', 'p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'blockquote', 'pre', 'hr', 'li'];

  function paraMarkdown(raiz) {
    const linhas = [];
    let pendente = null; // conteúdo inline solto (texto direto na raiz)
    const fecharPendente = () => { if (pendente !== null) { pendente.split('\n').forEach((l) => linhas.push(escInicio(l))); pendente = null; } };
    function bloco(n, prefixo) {
      const tag = n.tagName.toLowerCase();
      if (tag === 'hr') { linhas.push('---'); return; }
      if (tag === 'pre') {
        const c = n.cloneNode(true); c.querySelectorAll('br').forEach((x) => x.replaceWith('\n'));
        c.querySelectorAll('div,p').forEach((x) => { x.insertAdjacentText('beforebegin', '\n'); });
        linhas.push('```'); c.textContent.replace(/\u200b/g, '').replace(/^\n/, '').replace(/\n+$/, '').split('\n').forEach((l) => linhas.push(l)); linhas.push('```'); return;
      }
      if (tag === 'ul' || tag === 'ol') {
        const tarefas = n.classList.contains('tarefas'); let k = 1;
        n.childNodes.forEach((li) => {
          if (li.nodeType !== 1) return;
          if (li.tagName.toLowerCase() !== 'li') { if (BLOCOS.indexOf(li.tagName.toLowerCase()) >= 0) bloco(li, prefixo); return; }
          const sub = li.querySelector('ul,ol');
          const clone = li.cloneNode(true); clone.querySelectorAll('ul,ol').forEach((x) => x.remove());
          const t = inlineMd(clone).replace(/\n+/g, ' ').trim();
          const marca = tarefas ? '- [' + (li.dataset.feito === '1' ? 'x' : ' ') + '] ' : tag === 'ol' ? (k++) + '. ' : '- ';
          linhas.push(prefixo + marca + t);
          if (sub) bloco(sub, prefixo);
        });
        return;
      }
      if (tag === 'blockquote') {
        const temBlocos = Array.from(n.childNodes).some((x) => x.nodeType === 1 && BLOCOS.indexOf(x.tagName.toLowerCase()) >= 0);
        if (!temBlocos) { inlineMd(n).split('\n').forEach((l) => linhas.push('> ' + l)); return; }
        let solto = '';
        n.childNodes.forEach((x) => {
          if (x.nodeType === 1 && BLOCOS.indexOf(x.tagName.toLowerCase()) >= 0) {
            if (solto) { solto.split('\n').forEach((l) => linhas.push('> ' + l)); solto = ''; }
            inlineMd(x).replace(/\n$/, '').split('\n').forEach((l) => linhas.push('> ' + l));
          } else solto += x.nodeType === 3 ? escMd(x.nodeValue) : x.nodeType === 1 ? inlineMd({ childNodes: [x] }) : '';
        });
        if (solto) solto.split('\n').forEach((l) => linhas.push('> ' + l));
        return;
      }
      if (/^h[1-6]$/.test(tag)) { const t = inlineMd(n).replace(/\n+/g, ' ').trim(); linhas.push((tag === 'h1' || tag === 'h2' ? '# ' : '## ') + t); return; }
      // div / p: pode conter outros blocos (o Safari às vezes aninha)
      const filhosBloco = Array.from(n.childNodes).some((x) => x.nodeType === 1 && BLOCOS.indexOf(x.tagName.toLowerCase()) >= 0);
      if (filhosBloco) { percorrer(n); return; }
      const t = inlineMd(n).replace(/\n$/, '');
      t.split('\n').forEach((l) => linhas.push(escInicio(l)));
    }
    function percorrer(pai) {
      pai.childNodes.forEach((n) => {
        if (n.nodeType === 1 && BLOCOS.indexOf(n.tagName.toLowerCase()) >= 0) { fecharPendente(); bloco(n, ''); return; }
        const t = n.nodeType === 3 ? escMd(n.nodeValue.replace(/\u00a0/g, ' ')) : n.nodeType === 1 ? inlineMd({ childNodes: [n] }) : '';
        pendente = (pendente || '') + t;
      });
      fecharPendente();
    }
    percorrer(raiz);
    while (linhas.length && !linhas[linhas.length - 1].trim()) linhas.pop();
    while (linhas.length && !linhas[0].trim()) linhas.shift();
    return linhas.join('\n');
  }

  // ---------- Editor ----------
  // [ação, rótulo (HTML do botão), nome para leitores de tela]
  const BOTOES = [
    ['bold', '<b>B</b>', 'Negrito'],
    ['italic', '<i>I</i>', 'Itálico'],
    ['underline', '<u>U</u>', 'Sublinhado'],
    ['marca', '<span class="ic-marca">ab</span>', 'Marca-texto'],
    ['codigo', '<span class="ic-cod">&lt;/&gt;</span>', 'Código'],
    ['link', '<svg><use href="#i-link"/></svg>', 'Link'],
    ['titulo', '<span>T<small>1·2</small></span>', 'Título (toque de novo para o subtítulo)'],
    ['cor', '<span class="ic-cor">A</span>', 'Cor do texto'],
    ['ul', '<svg viewBox="0 0 24 24"><path d="M9 7h11M9 12h11M9 17h11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="4.5" cy="7" r="1.4" fill="currentColor"/><circle cx="4.5" cy="12" r="1.4" fill="currentColor"/><circle cx="4.5" cy="17" r="1.4" fill="currentColor"/></svg>', 'Lista'],
    ['ol', '<svg viewBox="0 0 24 24"><path d="M10 7h10M10 12h10M10 17h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><text x="2.5" y="9" font-size="6.5" fill="currentColor" font-family="sans-serif">1</text><text x="2.5" y="14" font-size="6.5" fill="currentColor" font-family="sans-serif">2</text><text x="2.5" y="19" font-size="6.5" fill="currentColor" font-family="sans-serif">3</text></svg>', 'Lista numerada'],
    ['tarefas', '<svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="6" height="6" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="m4.3 7.5 1.3 1.3 2.3-2.6" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="3" y="13.5" width="6" height="6" rx="1.3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7.5h9M12 16.5h9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>', 'Checklist'],
    ['citacao', '<svg><use href="#i-citacao"/></svg>', 'Citação'],
    ['hr', '<svg viewBox="0 0 24 24"><path d="M3 12h18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M7 6.5h10M7 17.5h10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" opacity=".45"/></svg>', 'Linha divisória'],
    ['pre', '<span class="ic-cod">{ }</span>', 'Bloco de código'],
    ['undo', '<svg viewBox="0 0 24 24"><path d="M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>', 'Desfazer'],
    ['limpar', '<svg viewBox="0 0 24 24"><path d="M6 5h12M12 5l-3 14M4 20 20 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>', 'Limpar formatação'],
  ];

  function montarEditor(md, opcoes) {
    opcoes = opcoes || {};
    const caixa = document.createElement('div'); caixa.className = 'editor';
    const barra = document.createElement('div'); barra.className = 'editor-barra'; barra.setAttribute('role', 'toolbar'); barra.setAttribute('aria-label', 'Formatação');
    const paleta = document.createElement('div'); paleta.className = 'editor-paleta escondido';
    const area = document.createElement('div'); area.className = 'editor-area corpo-rico'; area.contentEditable = 'true';
    area.setAttribute('role', 'textbox'); area.setAttribute('aria-multiline', 'true');
    if (opcoes.rotulo) area.setAttribute('aria-label', opcoes.rotulo);
    area.innerHTML = md ? paraHtml(md) : '';
    area.querySelectorAll('mark').forEach((m) => { const sp = document.createElement('span'); sp.style.backgroundColor = 'rgba(74, 123, 247, 0.35)'; while (m.firstChild) sp.appendChild(m.firstChild); m.replaceWith(sp); });
    caixa.appendChild(barra); caixa.appendChild(paleta); caixa.appendChild(area);

    try { document.execCommand('defaultParagraphSeparator', false, 'div'); } catch (e) { /* */ }
    const cmd = (c, v) => { try { return document.execCommand(c, false, v === undefined ? null : v); } catch (e) { return false; } };

    // guarda a seleção (tocar num botão não pode perder o que estava selecionado)
    let faixa = null;
    const dentro = (n) => n && (n === area || area.contains(n));
    function guardarSelecao() { const s = getSelection(); if (s.rangeCount && dentro(s.anchorNode)) faixa = s.getRangeAt(0).cloneRange(); }
    function voltarSelecao() {
      area.focus();
      const s = getSelection();
      if (faixa && dentro(faixa.startContainer)) { s.removeAllRanges(); s.addRange(faixa); }
      else if (!s.rangeCount || !dentro(s.anchorNode)) { const r = document.createRange(); r.selectNodeContents(area); r.collapse(false); s.removeAllRanges(); s.addRange(r); }
    }
    document.addEventListener('selectionchange', () => { if (!caixa.isConnected) return; guardarSelecao(); marcarAtivos(); });

    const FUNDO_MARCA = 'rgba(74, 123, 247, 0.35)';
    // marca-texto ligado onde está o cursor? (elemento = true devolve o elemento com o fundo)
    function comFundo(elemento) {
      const s = getSelection(); let n = s.rangeCount ? s.anchorNode : null;
      while (n && n !== area) {
        if (n.nodeType === 1) {
          if (n.tagName === 'MARK') return elemento ? n : true;
          const bg = n.style && n.style.backgroundColor;
          if (bg) { const on = bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)'; return elemento ? (on ? n : null) : on; }
        }
        n = n.parentNode;
      }
      return false;
    }
    const blocoAtual = () => {
      const s = getSelection(); let n = s.rangeCount ? s.anchorNode : null;
      while (n && n !== area) { if (n.nodeType === 1 && /^(H2|H3|PRE|BLOCKQUOTE|LI|DIV|P)$/.test(n.tagName)) return n; n = n.parentNode; }
      return null;
    };
    const acima = (tag) => { const s = getSelection(); let n = s.rangeCount ? s.anchorNode : null; while (n && n !== area) { if (n.nodeType === 1 && n.tagName === tag) return n; n = n.parentNode; } return null; };

    // envolve a seleção num elemento (montado à mão: o insertHTML do Chrome troca <code> por estilos soltos)
    function embrulhar(tag) {
      const s = getSelection(); if (!s.rangeCount) return;
      const r = s.getRangeAt(0);
      const elx = document.createElement(tag);
      const txt = r.toString();
      elx.textContent = txt || '\u200b';
      r.deleteContents(); r.insertNode(elx);
      const nr = document.createRange();
      if (txt) { nr.setStartAfter(elx); } else { nr.setStart(elx.firstChild, 1); }
      nr.collapse(true); s.removeAllRanges(); s.addRange(nr);
      if (txt) sairDepois(elx);
    }
    // negrito, itálico e sublinhado: desligar no fim do trecho sai do elemento
    // (senão o Chrome leva o estilo para a próxima linha ao apertar Enter)
    function alternarEstilo(comando, tags) {
      const s = getSelection();
      if (s.isCollapsed && document.queryCommandState(comando)) {
        let n = s.anchorNode, alvo = null;
        while (n && n !== area) { if (n.nodeType === 1 && tags.indexOf(n.tagName) >= 0) alvo = n; n = n.parentNode; }
        if (alvo) {
          const r = document.createRange(); r.selectNodeContents(alvo); r.setStart(s.anchorNode, s.anchorOffset);
          if (!r.toString().replace(/\u200b/g, '')) { sairDepois(alvo); return; }
        }
      }
      cmd(comando);
    }
    function alternarBloco(tag) {
      const b = blocoAtual();
      const atual = b ? b.tagName : '';
      cmd('formatBlock', atual === tag ? 'div' : tag.toLowerCase());
    }

    const ACOES = {
      bold: () => alternarEstilo('bold', ['B', 'STRONG']),
      italic: () => alternarEstilo('italic', ['I', 'EM']),
      underline: () => alternarEstilo('underline', ['U']),
      marca: () => {
        const ligado = comFundo();
        if (ligado && getSelection().isCollapsed) { const sp = comFundo(true); if (sp) { sairDepois(sp); return; } }
        cmd('styleWithCSS', true); cmd('hiliteColor', ligado ? 'transparent' : FUNDO_MARCA); cmd('styleWithCSS', false);
      },
      codigo: () => {
        const c = acima('CODE'); const s = getSelection();
        if (!c) { embrulhar('code'); return; }
        if (s.isCollapsed) sairDepois(c); else desembrulhar(c);
      },
      link: () => {
        const a = acima('A');
        if (a) { if (confirm('Tirar este link?')) desembrulhar(a); return; }
        let u = prompt('Endereço do link (ex.: site.com.br)');
        if (u === null) return;
        u = String(u).trim(); if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
        const h = linkSeguro(u); if (!h || !/\./.test(new URL(h).hostname)) { if (opcoes.avisar) opcoes.avisar('Esse link não parece um endereço da internet'); return; }
        voltarSelecao();
        const s = getSelection();
        if (s.toString()) cmd('createLink', h);
        else cmd('insertHTML', '<a href="' + esc(h) + '">' + esc(new URL(h).hostname.replace(/^www\./, '')) + '</a>&nbsp;');
      },
      titulo: () => { const b = blocoAtual(); const t = b ? b.tagName : ''; cmd('formatBlock', t === 'H2' ? 'h3' : t === 'H3' ? 'div' : 'h2'); },
      cor: () => { paleta.classList.toggle('escondido'); },
      ul: () => { const u = acima('UL'); if (u && u.classList.contains('tarefas')) { u.classList.remove('tarefas'); return; } cmd('insertUnorderedList'); },
      ol: () => cmd('insertOrderedList'),
      tarefas: () => {
        let u = acima('UL');
        if (u && u.classList.contains('tarefas')) { cmd('insertUnorderedList'); return; }
        if (!u) { cmd('insertUnorderedList'); u = acima('UL'); }
        if (u) { u.classList.add('tarefas'); u.querySelectorAll('li').forEach((li) => { if (!li.dataset.feito) li.dataset.feito = '0'; }); }
      },
      citacao: () => alternarBloco('BLOCKQUOTE'),
      hr: () => cmd('insertHTML', '<hr><div><br></div>'),
      pre: () => alternarBloco('PRE'),
      undo: () => cmd('undo'),
      limpar: () => {
        cmd('removeFormat'); cmd('unlink');
        ['MARK', 'CODE'].forEach((t) => { const x = acima(t); if (x) desembrulhar(x); });
        const b = blocoAtual(); if (b && /^(H2|H3|PRE|BLOCKQUOTE)$/.test(b.tagName)) cmd('formatBlock', 'div');
        if (acima('OL')) cmd('insertOrderedList'); else if (acima('UL')) cmd('insertUnorderedList');
      },
    };
    // põe o cursor logo depois do elemento (para continuar escrevendo fora dele)
    // o Chrome às vezes devolve o cursor para dentro do elemento: o próximo texto digitado vai para fora à força
    let sairDe = null;
    area.addEventListener('beforeinput', (e) => {
      const alvo = sairDe; sairDe = null;
      if (!alvo || !alvo.isConnected || e.inputType !== 'insertText' || !e.data) return;
      const s = getSelection(); const an = s.anchorNode;
      if (!s.isCollapsed || !(alvo.contains(an) || an === alvo.nextSibling || an === alvo.parentNode)) return;
      e.preventDefault();
      const dado = e.data.replace(/ /g, '\u00a0'); // espaço solto no fim da linha some e devolveria o cursor para dentro
      let t = alvo.nextSibling;
      if (t && t.nodeType === 3) t.nodeValue = t.nodeValue.replace(/^\u200b/, '') + dado;
      else { t = document.createTextNode(dado); alvo.parentNode.insertBefore(t, alvo.nextSibling); }
      const r = document.createRange(); r.setStart(t, t.nodeValue.length); r.collapse(true); s.removeAllRanges(); s.addRange(r);
    });
    area.addEventListener('pointerdown', () => { sairDe = null; });
    function sairDepois(n) {
      sairDe = n;
      let t = n.nextSibling;
      if (!t || t.nodeType !== 3) { t = document.createTextNode('\u200b'); n.parentNode.insertBefore(t, n.nextSibling); }
      const r = document.createRange(); r.setStart(t, t.nodeValue.charAt(0) === '\u200b' ? 1 : 0); r.collapse(true);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }
    function desembrulhar(n) {
      const p = n.parentNode; while (n.firstChild) p.insertBefore(n.firstChild, n); p.removeChild(n);
    }

    BOTOES.forEach(([acao, html, nome]) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.acao = acao; b.innerHTML = html;
      b.title = nome; b.setAttribute('aria-label', nome);
      // não deixa o botão roubar o foco (mantém a seleção do texto)
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        if (acao !== 'cor') paleta.classList.add('escondido');
        if (acao !== 'link') voltarSelecao();
        ACOES[acao]();
        guardarSelecao(); marcarAtivos();
      });
      barra.appendChild(b);
    });
    // paleta de cores
    Object.keys(CORES).concat(['']).forEach((c) => {
      const b = document.createElement('button'); b.type = 'button';
      b.className = 'amostra' + (c ? '' : ' padrao'); if (c) b.style.background = CORES[c];
      b.setAttribute('aria-label', c ? NOMES_COR[c] : 'Cor padrão'); b.title = c ? NOMES_COR[c] : 'Cor padrão';
      if (!c) b.textContent = 'Padrão';
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('mousedown', (e) => e.preventDefault());
      b.addEventListener('click', () => {
        voltarSelecao();
        if (c) { cmd('styleWithCSS', true); cmd('foreColor', CORES[c]); cmd('styleWithCSS', false); }
        else { cmd('styleWithCSS', true); cmd('foreColor', getComputedStyle(area).color); cmd('styleWithCSS', false); }
        paleta.classList.add('escondido'); guardarSelecao();
      });
      paleta.appendChild(b);
    });

    function marcarAtivos() {
      const s = getSelection(); if (!s.rangeCount || !dentro(s.anchorNode)) return;
      const b = blocoAtual(); const u = acima('UL');
      const estado = {
        bold: document.queryCommandState('bold'), italic: document.queryCommandState('italic'), underline: document.queryCommandState('underline'),
        marca: comFundo(), codigo: !!acima('CODE'), link: !!acima('A'), titulo: !!(b && /^H[23]$/.test(b.tagName)),
        ul: !!(u && !u.classList.contains('tarefas')), ol: !!acima('OL'), tarefas: !!(u && u.classList.contains('tarefas')),
        citacao: !!acima('BLOCKQUOTE'), pre: !!acima('PRE'),
      };
      barra.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(!!estado[x.dataset.acao])));
    }

    // tocar na caixinha de uma tarefa marca ou desmarca
    area.addEventListener('click', (e) => {
      const li = e.target.closest && e.target.closest('ul.tarefas > li');
      if (!li || !dentro(li)) return;
      if (e.clientX - li.getBoundingClientRect().left < 26) { li.dataset.feito = li.dataset.feito === '1' ? '0' : '1'; e.preventDefault(); }
    });
    // Enter numa lista de tarefas: o item novo começa desmarcado
    area.addEventListener('input', () => { area.querySelectorAll('ul.tarefas > li').forEach((li) => { if (li.dataset.feito !== '1' && li.dataset.feito !== '0') li.dataset.feito = '0'; }); });
    area.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.shiftKey) return;
      const s = getSelection(); if (!s.isCollapsed) return;
      const pre = acima('PRE'); const bq = acima('BLOCKQUOTE');
      const novaLinhaDepois = (bloco) => {
        const d = document.createElement('div'); d.appendChild(document.createElement('br'));
        bloco.parentNode.insertBefore(d, bloco.nextSibling);
        const r = document.createRange(); r.setStart(d, 0); r.collapse(true); s.removeAllRanges(); s.addRange(r);
      };
      if (pre) {
        const txt = pre.innerText.replace(/\u200b/g, '');
        if (/\n\s*$/.test(txt) || !txt.trim()) {
          e.preventDefault();
          // tira a última linha vazia
          while (pre.lastChild && ((pre.lastChild.nodeType === 1 && pre.lastChild.tagName === 'BR') || (pre.lastChild.nodeType === 3 && !pre.lastChild.nodeValue.replace(/[\n\u200b]/g, '')))) pre.removeChild(pre.lastChild);
          if (pre.lastChild && pre.lastChild.nodeType === 3) pre.lastChild.nodeValue = pre.lastChild.nodeValue.replace(/\n+$/, '');
          if (!pre.textContent.trim()) { const d = document.createElement('div'); d.appendChild(document.createElement('br')); pre.replaceWith(d); const r = document.createRange(); r.setStart(d, 0); s.removeAllRanges(); s.addRange(r); return; }
          novaLinhaDepois(pre);
        }
        return;
      }
      if (bq && !bq.textContent.replace(/\u200b/g, '').trim()) {
        // linha de citação vazia: vira linha normal
        e.preventDefault();
        const d = document.createElement('div'); d.appendChild(document.createElement('br')); bq.replaceWith(d);
        const r = document.createRange(); r.setStart(d, 0); s.removeAllRanges(); s.addRange(r);
        return;
      }
      if (bq) {
        const linha = blocoAtual();
        const vazia = linha && linha !== bq && !linha.textContent.replace(/\u200b/g, '').trim();
        if (vazia) { e.preventDefault(); linha.remove(); if (!bq.textContent.trim()) { const d = document.createElement('div'); d.appendChild(document.createElement('br')); bq.replaceWith(d); const r = document.createRange(); r.setStart(d, 0); s.removeAllRanges(); s.addRange(r); return; } novaLinhaDepois(bq); }
      }
    });
    // colar: só o texto (sem a formatação de sites e apps)
    area.addEventListener('paste', (e) => {
      const t = e.clipboardData && e.clipboardData.getData('text/plain');
      if (t === undefined || t === null) return;
      e.preventDefault(); cmd('insertText', t);
    });

    return {
      caixa, area,
      ler: () => paraMarkdown(area).replace(/\u200b/g, ''),
      focar: () => { area.focus(); const r = document.createRange(); r.selectNodeContents(area); r.collapse(false); const s = getSelection(); s.removeAllRanges(); s.addRange(r); },
      definirRotulo: (t) => area.setAttribute('aria-label', t),
      definirDica: (t) => area.setAttribute('data-dica', t),
    };
  }

  window.GrifoTexto = { paraHtml, paraMarkdown, textoPlano, montarEditor, alternarTarefa, CORES };
})();
