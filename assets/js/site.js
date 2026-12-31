// Franja Kids — menu, ficha do produto, carrinho, finalizar e obrigado. Sem dependências.
// O carrinho guarda só o que se escolheu; os preços vêm sempre do catálogo publicado
// (assets/catalogo.json), com a mesma conta do Worker das encomendas (src/lib/regras.mjs,
// conferirEscolha) — e o Worker refaz tudo do seu lado antes de aceitar a encomenda.
/* As visitas do site: a página e de onde se veio, sem cookies nem nada guardado no browser. Recarregar ou voltar atrás não é outra visita. */
try { if (!navigator.webdriver) navigator.sendBeacon('/visita', JSON.stringify({ c: location.pathname, o: /^(reload|back_forward)$/.test((performance.getEntriesByType('navigation')[0] || {}).type) ? location.hostname : document.referrer ? new URL(document.referrer).hostname : '' })); } catch (e) { /* contar nunca estraga a página */ }

(() => {
  const BASE = document.body.dataset.base || '';
  const API = document.body.dataset.api || '';
  /* A LÍNGUA DA PÁGINA (pt, en ou fr; o layout escreve-a no <body>). O carrinho guarda sempre os valores em português
     (são as chaves do Worker das encomendas) e mostra-os pelas traduções de assets/catalogo.<língua>.json; as frases
     deste script passam pela função T, com o texto em português entre plicas (o gerador lê-as assim, src/build.mjs). */
  const LINGUA = ['en', 'fr'].includes(document.body.dataset.lingua) ? document.body.dataset.lingua : 'pt';
  const PREFIXO_LINGUA = { pt: '', en: '/en', fr: '/fr' }[LINGUA];
  const LOCALE = { pt: 'pt-PT', en: 'en-GB', fr: 'fr-FR' }[LINGUA];
  const GRUPO_LINGUA = 'Língua da frase';   // o grupo das peças com frase estampada (regras.mjs, GRUPO_LINGUA_DA_FRASE): nunca se traduz como valor
  const LINGUA_DE_OMISSAO = 'Português';     // o valor sem acréscimo, e o de uma linha guardada sem este grupo
  const CHAVE = 'franja:carrinho:v2';
  const MAX_QTD = 20;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const euro = (n) => n.toLocaleString('pt-PT', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const anunciar = (t) => { const a = $('[data-anuncio]'); if (a) { a.textContent = ''; setTimeout(() => { a.textContent = t; }, 50); } };
  const cents = (v) => Math.round(v * 100);
  /* As frases na língua da página: o mesmo algoritmo de frase() (src/i18n/frases.mjs). Sem tradução (ou sem o ficheiro
     das traduções) fica o português; cada {nome} troca-se por vars.nome. */
  let textos = { frases: {}, produtos: {}, zonas: {} };
  const T = (pt, vars = {}) => {
    const d = textos.frases;
    const t = d && typeof d[pt] === 'string' && d[pt] !== '' ? d[pt] : pt;
    return t.replace(/\{(\w+)\}/g, (m, nome) => (Object.hasOwn(vars, nome) ? String(vars[nome]) : m));
  };
  // uma tradução num dicionário (nome → texto); sem ela, o português
  const em = (o, k, pt) => (o && typeof o === 'object' && Object.hasOwn(o, k) && typeof o[k] === 'string' && o[k] !== '' ? o[k] : pt);
  /* As traduções (assets/catalogo.<língua>.json: as frases deste script e os nomes dos produtos, das escolhas e das
     zonas). Em português não há nada a pedir. Sem o ficheiro (sem rede, um erro do servidor) a página fica em português:
     é melhor do que ficar calada. */
  let textosProntos = LINGUA === 'pt';   // o pedido terminou (bem ou mal): ninguém fica à espera
  let textosCarregados = LINGUA === 'pt'; // o ficheiro chegou: só então as frases daqui valem sobre as que o layout escreveu
  let pedidoDeTextos = null;
  const carregarTextos = (fresco = false) => {
    if (LINGUA === 'pt') return Promise.resolve();
    if (pedidoDeTextos && !fresco) return pedidoDeTextos;
    return (pedidoDeTextos = fetch(`${BASE}/assets/catalogo.${LINGUA}.json`, fresco ? { cache: 'no-store' } : {})
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j) => { if (j && typeof j === 'object' && j.frases && typeof j.produtos === 'object') { textos = { frases: j.frases, produtos: j.produtos || {}, zonas: j.zonas || {} }; textosCarregados = true; } })
      .catch(() => { /* fica o português */ })
      .then(() => { textosProntos = true; }));
  };
  const quandoTextos = (fn) => { if (textosProntos) fn(); else carregarTextos().then(fn); };

  /* O EMAIL como o Worker o confere (src/lib/regras.mjs, RE_EMAIL e TAMANHOS.email; scripts/testar.mjs confere que
     não se afastam): o finalizar e o aviso de stock. */
  const RE_EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
  const MAX_EMAIL = 160;
  const emailCerto = (v) => v.length <= MAX_EMAIL && RE_EMAIL.test(v);

  // ── Carrinho guardado no browser ──
  /* O que está guardado lê-se com desconfiança: uma linha estragada (à mão, ou de uma versão antiga) não pode parar o
     site inteiro. Só objectos com o slug; a quantidade inteira de 1 a MAX_QTD; o resto com o tipo certo. (O número
     do topo, em linha no <head> do layout.mjs, conta da mesma maneira.) */
  const linhaLimpa = (i) => {
    if (!i || typeof i !== 'object' || typeof i.slug !== 'string' || !i.slug) return null;
    const l = { slug: i.slug };
    if (typeof i.tamanho === 'string' && i.tamanho) l.tamanho = i.tamanho;
    if (typeof i.cor === 'string' && i.cor) l.cor = i.cor;
    l.opcoes = i.opcoes && typeof i.opcoes === 'object' && !Array.isArray(i.opcoes)
      ? Object.fromEntries(Object.entries(i.opcoes).filter(([, v]) => typeof v === 'string')) : {};
    l.texto = typeof i.texto === 'string' ? i.texto : '';
    l.personalizar = i.personalizar === true;
    l.qtd = Math.min(MAX_QTD, Math.max(1, Math.floor(Number(i.qtd)) || 1));
    return l;
  };
  const ler = () => { try { const v = JSON.parse(localStorage.getItem(CHAVE)); return Array.isArray(v) ? v.map(linhaLimpa).filter(Boolean) : []; } catch { return []; } };
  const gravar = (itens) => { try { localStorage.setItem(CHAVE, JSON.stringify(itens)); } catch { /* sem armazenamento: o carrinho dura só esta página */ } contar(); };
  const chaveDe = (i) => JSON.stringify([i.slug, i.tamanho || '', i.cor || '', i.opcoes || {}, i.texto || '', !!i.personalizar]);
  let contados = null;  // o número da última vez: só salta quando sobe (juntar uma peça), não ao abrir
  function contar() {
    const n = ler().reduce((s, i) => s + i.qtd, 0);
    $$('[data-carrinho-conta]').forEach((el) => {
      el.textContent = n; el.hidden = !n;
      if (contados !== null && n > contados) { el.classList.remove('salta'); void el.offsetWidth; el.classList.add('salta'); }
    });
    contados = n;
    /* A frase do número precisa das traduções (só se pedem com peças no carrinho); até chegarem, fica a que o layout
       escreveu, na língua da página. */
    if (n && !textosProntos) { quandoTextos(contar); return; }
    // sem as traduções (o ficheiro falhou) fica a etiqueta do layout: T() só sabe o português
    if (!textosCarregados) return;
    $$('[data-carrinho-ligacao]').forEach((el) => { if (n) el.setAttribute('aria-label', n === 1 ? T('Carrinho, {n} artigo', { n }) : T('Carrinho, {n} artigos', { n })); else if (textosProntos) el.setAttribute('aria-label', T('Carrinho')); });
  }
  contar();
  addEventListener('pageshow', (e) => { if (e.persisted) { contar(); if ($('[data-carrinho]')) desenharCarrinho(); } });

  /* O catálogo publicado. Sem ele (sem rede, um erro do servidor) lança, e quem o pede mostra que não deu: o
     carrinho, o finalizar e a gaveta nunca ficam calados à espera. As traduções vêm com ele. */
  let catalogo = null;
  const obterCatalogo = async (fresco = false) => {
    if (catalogo && !fresco) { await carregarTextos(); return catalogo; }
    const [r] = await Promise.all([fetch(BASE + '/assets/catalogo.json', fresco ? { cache: 'no-store' } : {}), carregarTextos(fresco)]);
    if (!r.ok) throw new Error('catálogo: ' + r.status);
    const c = await r.json();
    if (!c || typeof c.produtos !== 'object' || !Array.isArray(c.zonas)) throw new Error('catálogo inválido');
    return (catalogo = c);
  };
  /* O preço de uma unidade, em cêntimos, ou null se o produto já não se vende ou a escolha já não
     existe (o produto mudou no painel): essas linhas saem do carrinho. */
  const unidade = (i, cat) => {
    const p = cat.produtos[i.slug];
    // esgotado (o produto, o tamanho, a cor ou o valor escolhido): a linha sai, como as que já não se vendem
    if (!p || typeof p.preco !== 'number' || p.esgotado) return null;
    if (p.tamanhos.length && (!p.tamanhos.includes(i.tamanho) || (p.tamanhosEsgotados || []).includes(i.tamanho))) return null;
    if (p.cores.length && !p.cores.some((c) => c.nome === i.cor && !c.esgotado)) return null;
    /* A linha tem de ser a que a ficha de hoje faria (22 nov 2026, a revisão do dinheiro): num carrinho guardado antes
       de a loja mudar o produto, um nome que o Worker deitaria fora (a personalização saiu, ou passou a opcional e a
       caixa não vinha marcada), um nome obrigatório que falta, ou um grupo de opções que mudou de nome, ficavam no
       carrinho a dizer o que não se ia fazer. Saem, com o aviso de sempre. Um grupo que a linha não tem vale o valor de
       omissão (o contrato: a primeira escolha sem acréscimo), e o carrinho mostra-o (escolhasDe). */
    const ps = p.personalizacao;
    const texto = typeof i.texto === 'string' ? i.texto.replace(/\p{Cf}/gu, '').trim() : '';
    if (texto && (!ps || (ps.opcional && !i.personalizar))) return null;
    if (ps && !texto && (ps.opcional ? i.personalizar : ps.obrigatoria)) return null;
    const grupos = p.opcoes.map((g) => g.nome);
    if (Object.keys(i.opcoes || {}).some((k) => !grupos.includes(k))) return null;
    let v = cents(p.preco);
    // o acréscimo do tamanho (os de adulto numa t-shirt de criança e de adulto: R.suplementosTamanhoDe)
    const sup = p.suplementosTamanho;
    if (i.tamanho && sup && typeof sup === 'object' && Object.prototype.hasOwnProperty.call(sup, i.tamanho) && Number(sup[i.tamanho]) > 0) v += cents(Number(sup[i.tamanho]));
    for (const g of p.opcoes) {
      const escolhido = (i.opcoes || {})[g.nome];
      const valor = g.valores.find((x) => x.nome === escolhido) || (escolhido == null ? g.valores.find((x) => !x.suplemento && !x.esgotado) : null);
      if (!valor || valor.esgotado) return null;
      v += cents(valor.suplemento);
    }
    if (p.personalizacao?.opcional && i.personalizar) v += cents(p.personalizacao.suplemento);
    return v;
  };
  const validos = (cat) => ler().filter((i) => unidade(i, cat) != null);
  /* As linhas que já não se vendem (o produto saiu ou ficou sem preço, a escolha mudou no painel) saem do carrinho
     guardado assim que se desenha, para o número do topo e a lista dizerem o mesmo. → { itens, sairam } */
  const limparCarrinho = (cat) => {
    const todas = ler();
    const itens = todas.filter((i) => unidade(i, cat) != null);
    if (itens.length !== todas.length) gravar(itens);
    return { itens, sairam: todas.length - itens.length };
  };
  const fotoDe = (p) => `<picture><img src="${esc(p.foto)}" alt="" width="360" height="480" loading="lazy"></picture>`;
  const opcaoDe = (i, g) => (Object.prototype.hasOwnProperty.call(i.opcoes || {}, g.nome) ? i.opcoes[g.nome] : (g.valores.find((x) => !x.suplemento && !x.esgotado) || {}).nome);
  /* O produto, as escolhas e a ligação, na língua da página (o guardado e o catálogo publicado ficam em português). */
  const doProduto = (slug) => textos.produtos?.[slug] || {};
  const nomeDe = (i, p) => em(doProduto(i.slug), 'nome', p.nome);
  const ligacaoDe = (i, p) => em(doProduto(i.slug), 'url', p.url);
  const escolhasDe = (i, p, mais = []) => {
    const tp = doProduto(i.slug);
    // em francês os dois pontos levam o espaço inseparável antes (como nos emails do Worker: «Taille : 1 mois»)
    const dp = LINGUA === 'fr' ? '\u00a0: ' : ': ';
    return [i.tamanho && `${T('Tamanho')}${dp}${em(tp.tamanhos, i.tamanho, i.tamanho)}`, i.cor && `${T('Cor')}${dp}${em(tp.cores, i.cor, i.cor)}`,
      ...(p.opcoes || []).map((g) => {
        const v = opcaoDe(i, g);
        // em português a «Língua da frase» não se diz (é a de sempre); em inglês e francês diz-se sempre
        if (!v || (g.nome === GRUPO_LINGUA && LINGUA === 'pt' && v === LINGUA_DE_OMISSAO)) return null;
        const og = tp.opcoes && Object.hasOwn(tp.opcoes, g.nome) ? tp.opcoes[g.nome] : null;
        return `${em(og, 'nome', g.nome)}${dp}${g.nome === GRUPO_LINGUA ? v : em(og?.valores, v, v)}`;
      }),
      p.personalizacao?.opcional && i.personalizar && em(tp.personalizacao, 'opcional', p.personalizacao.opcional), ...mais].filter(Boolean).map(esc).join(' · ');
  };
  const textoDe = (i, p) => (i.texto ? `<p class="item__texto">${esc(em(doProduto(i.slug).personalizacao, 'rotulo', p.personalizacao?.rotulo || T('Personalização')))}${{ fr: '\u00a0: «\u00a0', en: ': “' }[LINGUA] || ': «'}${esc(i.texto)}${{ fr: '\u00a0»', en: '”' }[LINGUA] || '»'}</p>` : '');
  /* O aviso dos personalizados no finalizar: uma peça com texto, ou com a frase noutra língua (o Worker também a trata
     como personalizada), não tem o direito de livre resolução. */
  const semDesistencia = (itens) => itens.some((i) => {
    const l = (i.opcoes || {})[GRUPO_LINGUA];
    return Boolean(i.texto) || (typeof l === 'string' && l !== LINGUA_DE_OMISSAO);
  });
  const progresso = (el, subtotal, limite) => {
    if (!el) return;
    if (typeof limite !== 'number') { el.innerHTML = ''; return; }
    const falta = Math.max(0, limite - subtotal);
    el.innerHTML = (falta ? `<span>${T('Faltam {valor} para portes grátis no continente.', { valor: `<strong>${euro(falta)}</strong>` })}</span>` : `<span><strong>${T('Tens portes grátis no continente.')}</strong></span>`)
      + `<span class="progresso__barra" aria-hidden="true"><span style="width:${Math.min(100, (subtotal / limite) * 100)}%"></span></span>`;
  };

  // ── Movimento: o que entra ao descer (a MESMA lista do site.css, «Movimento») ──
  const ENTRAM = '.seccao__topo h2, .ocasioes li, .montra li, .fila.produtos li, .passos li, .sobre__foto, .sobre__texto, .insta li, .grelha li, .cartoes-ajuda li, .factos li';
  const raiz = document.documentElement;
  if ('IntersectionObserver' in window) {
    // os que entram juntos (uma fila de cartões) entram um a seguir ao outro
    const io = new IntersectionObserver((entradas) => {
      let d = 0;
      for (const en of entradas) {
        if (!en.isIntersecting) continue;
        en.target.style.setProperty('--d', String(Math.min(d++, 6)));
        en.target.classList.add('visivel');
        io.unobserve(en.target);
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.1 });
    $$(ENTRAM).forEach((el) => io.observe(el));
    raiz.classList.add('observa');
    // salvaguarda: o que está à vista e o observador não viu aparece na mesma
    setTimeout(() => $$(ENTRAM).forEach((el) => {
      if (el.classList.contains('visivel')) return;
      const r = el.getBoundingClientRect();
      if (r.width && r.top < innerHeight && r.bottom > 0) el.classList.add('visivel');
    }), 2500);
    // o selo da capa só roda enquanto está à vista
    const selo = $('.selo');
    if (selo) new IntersectionObserver(([e]) => selo.classList.toggle('fora', !e.isIntersecting)).observe(selo);
  } else $$(ENTRAM).forEach((el) => el.classList.add('visivel'));
  // o topo ganha uma sombra quando a página desce
  const rolou = () => raiz.classList.toggle('rolou', scrollY > 8);
  addEventListener('scroll', rolou, { passive: true });
  rolou();

  // ── Menu do telemóvel ──
  const botaoMenu = $('[data-menu]');
  const painel = $('#menu-telemovel');
  if (botaoMenu && painel) {
    // ecrã inteiro: a página por baixo não rola (a classe na raiz) e o topo fica com o «X»
    // e o que fica tapado (o conteúdo, o rodapé) sai do alcance do Tab e dos leitores de ecrã enquanto está aberto
    const tapados = $$('body > main, body > footer, body > .saltar');
    const mostrarMenu = (aberto) => {
      // o menu começa logo por baixo do topo: com uma faixa por cima (o aviso, a barra da língua) e a página no cimo, o
      // topo ainda não chegou ao cimo do ecrã, e o --altura-topo do CSS tapava-lhe a parte de baixo
      if (aberto) painel.style.top = `${Math.max(0, Math.round($('.topo').getBoundingClientRect().bottom))}px`;
      botaoMenu.setAttribute('aria-expanded', String(aberto)); painel.hidden = !aberto;
      document.documentElement.classList.toggle('menu-aberto', aberto);
      tapados.forEach((el) => { el.inert = aberto; });
    };
    botaoMenu.addEventListener('click', () => mostrarMenu(botaoMenu.getAttribute('aria-expanded') !== 'true'));
    painel.addEventListener('click', (e) => { if (e.target.closest('a')) mostrarMenu(false); });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !painel.hidden) { mostrarMenu(false); botaoMenu.focus(); } });
    matchMedia('(min-width: 1024px)').addEventListener('change', (m) => { if (m.matches) mostrarMenu(false); });
    // ao voltar atrás (bfcache), a página volta como estava: com o menu fechado
    addEventListener('pageshow', (e) => { if (e.persisted) mostrarMenu(false); });
  }

  // ── O menu do computador: cada entrada abre a lista das suas categorias ──
  /* Ao passar o rato abre pelo CSS; o botão da seta abre e fecha (o rato, o toque e o teclado), e diz-o no
     aria-expanded. Uma de cada vez; o Escape fecha a aberta e devolve o foco à seta; um clique fora ou o foco que
     sai dela também a fecham. */
  const menuTopo = $('[data-menu-principal]');
  if (menuTopo) {
    const entradas = $$('[data-entrada]', menuTopo);
    const fechar = (li, foco = false) => {
      const b = $('.menu__abrir', li);
      if (!b || !li.classList.contains('aberta')) return;
      li.classList.remove('aberta');
      b.setAttribute('aria-expanded', 'false');
      if (foco) b.focus();
    };
    const abrir = (li) => {
      entradas.forEach((x) => { if (x !== li) fechar(x); });
      li.classList.add('aberta');
      $('.menu__abrir', li).setAttribute('aria-expanded', 'true');
    };
    menuTopo.addEventListener('click', (e) => {
      const b = e.target.closest('.menu__abrir');
      if (!b) return;
      const li = b.closest('[data-entrada]');
      if (li.classList.contains('aberta')) fechar(li); else abrir(li);
    });
    document.addEventListener('click', (e) => { if (!e.target.closest('[data-menu-principal]')) entradas.forEach((li) => fechar(li)); });
    menuTopo.addEventListener('keydown', (e) => {
      const li = e.key === 'Escape' && e.target.closest('[data-entrada]');
      if (li && li.classList.contains('aberta')) { e.stopPropagation(); fechar(li, true); }
    });
    menuTopo.addEventListener('focusout', (e) => {
      const li = e.target.closest('[data-entrada]');
      if (li && !li.contains(e.relatedTarget)) fechar(li);
    });
    // ao voltar atrás (bfcache), tudo fechado
    addEventListener('pageshow', (e) => { if (e.persisted) entradas.forEach((li) => fechar(li)); });
  }

  // ── Diálogos: fechar e clicar fora ──
  /* «Fora» é fora da caixa, pelas coordenadas: o próprio <dialog> também é o alvo de um clique no espaço vazio lá
     dentro (o enchimento da caixa, o meio da gaveta), e esse não a fecha. */
  $$('dialog').forEach((d) => {
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-fechar]')) { d.close(); return; }
      if (e.target !== d) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
    });
  });

  // ── A janela do aviso (o Samuel a 19 dez 2026): à entrada, uma vez por separador ──
  /* O layout escreve-a até ao fim do aviso, e uma página feita antes e aberta depois tira-a antes de este ficheiro
     correr. Fecha como os outros diálogos (o X, o botão, o Esc, um clique fora). Sem armazenamento não se sabe se já
     se viu: não abre, e fica a faixa por cima do topo. */
  const janela = $('[data-aviso-janela]');
  if (janela) {
    let vista = true;
    try { const antes = sessionStorage.getItem('franja:aviso-envios'); sessionStorage.setItem('franja:aviso-envios', '1'); vista = antes === '1'; } catch { /* sem armazenamento */ }
    if (!vista) janela.showModal();
  }

  // ── As pastilhas das listas ──
  // a da página onde se está fica à vista na fila dela (no telemóvel as filas rolam para o lado)
  const filtros = $('[data-filtros]');
  if (filtros) for (const a of $$('.pastilha[aria-current="page"]', filtros)) {
    const fila = a.parentElement;
    fila.scrollLeft += a.getBoundingClientRect().left - fila.getBoundingClientRect().left - (fila.clientWidth - a.offsetWidth) / 2;
  }

  // ── Procurar ──
  const procura = $('[data-procura]');
  if (procura) {
    const campo = $('input', procura);
    const itens = $$('[data-grelha] li');
    const normal = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    const textosDosCartoes = itens.map((li) => normal(li.dataset.texto));
    const filtrar = () => {
      const termos = normal(campo.value.trim()).split(/\s+/).filter(Boolean);
      let n = 0;
      itens.forEach((li, k) => { const ok = termos.every((t) => textosDosCartoes[k].includes(t)); li.hidden = !ok; n += ok; });
      $('[data-contagem]').textContent = termos.length ? (n ? (n === 1 ? T('{n} resultado', { n }) : T('{n} resultados', { n })) : T('Nada encontrado. Experimenta outra palavra ou manda-nos mensagem.')) : '';
    };
    campo.value = new URLSearchParams(location.search).get('q') || '';
    campo.addEventListener('input', () => { filtrar(); history.replaceState(null, '', location.pathname + (campo.value ? '?q=' + encodeURIComponent(campo.value) : '')); });
    procura.addEventListener('submit', (e) => { e.preventDefault(); filtrar(); });
    filtrar();
    if (!textosProntos) carregarTextos().then(filtrar);  // as frases chegaram depois de a pessoa começar a escrever
  }

  // ── Ficha do produto ──
  const ficha = $('[data-ficha]');
  if (ficha) {
    const dados = JSON.parse($('[data-produto]', ficha).textContent);
    const grandes = $$('[data-foto-grande]');
    const minis = $$('[data-miniatura]');
    const mostrar = (k) => {
      $('[data-galeria]').classList.add('troca');  // daqui para a frente a fotografia troca a esbater
      grandes.forEach((g) => { g.hidden = g.dataset.fotoGrande !== String(k); });
      minis.forEach((m) => m.setAttribute('aria-pressed', String(m.dataset.miniatura === String(k))));
    };
    minis.forEach((m) => m.addEventListener('click', () => mostrar(m.dataset.miniatura)));

    const campo = $('#texto', ficha);
    const caixa = $('[data-personalizar]', ficha);
    const blocoTexto = $('[data-campo-texto]', ficha);
    const qtd = $('[data-quantidade] input', ficha);
    const total = $('[data-total]', ficha);
    /* O preço de uma unidade com o que está escolhido; num grupo ainda por escolher (o tamanho não vem marcado), o
       acréscimo mais pequeno dos que se podem escolher — o total começa no preço que a ficha anuncia
       (R.precoMinimo), e nunca abaixo do que se paga. */
    const unitario = () => {
      let v = cents(dados.preco || 0);
      $$('[data-opcao]', ficha).forEach((f) => {
        const r = $('input[type="radio"]:checked', f);
        const livres = $$('input[type="radio"]:not(:disabled)', f).map((x) => cents(Number(x.dataset.suplemento) || 0));
        v += r ? cents(Number(r.dataset.suplemento) || 0) : livres.length ? Math.min(...livres) : 0;
      });
      if (caixa?.checked) v += cents(Number(caixa.dataset.suplemento) || 0);
      return v / 100;
    };
    // a quantidade escrita à mão conta de 1 a MAX_QTD (a mesma que vai para o carrinho)
    const quantos = () => Math.min(MAX_QTD, Math.max(1, parseInt(qtd?.value, 10) || 1));
    /* O que se lê ao lado do nome do grupo é o rótulo da língua da página (o valor, que se guarda, fica em português) */
    const rotuloDe = (r) => {
      const span = r.parentElement.querySelector('span');
      if (!span) return r.value;
      const c = span.cloneNode(true);
      c.querySelectorAll('i, small').forEach((x) => x.remove());
      return c.textContent.trim() || r.value;
    };
    const actualizar = () => {
      $$('[data-opcao]', ficha).forEach((f) => { const r = $('input:checked', f); $('[data-escolhido]', f).textContent = r ? '· ' + rotuloDe(r) : ''; });
      if (total) total.textContent = euro(unitario() * quantos());
    };
    ficha.addEventListener('change', (e) => {
      if (e.target.matches('input[type="radio"]')) {
        const f = e.target.closest('[data-opcao]');
        $('[data-erro]', f).textContent = '';
        if (e.target.dataset.foto != null) mostrar(e.target.dataset.foto);
      }
      if (e.target === caixa) {
        // ligar ou desligar a personalização começa do zero: sem o erro de uma tentativa anterior
        blocoTexto.hidden = !caixa.checked;
        campo.removeAttribute('aria-invalid'); $('#texto-erro').textContent = '';
        if (caixa.checked) campo.focus();
      }
      if (e.target === qtd) qtd.value = quantos();
      actualizar();
    });
    /* As letras contam-se como o Worker as conta (regras.mjs, conferirEscolha): sem os invisíveis, os espaços seguidos
       num só e sem os das pontas, em unidades de JavaScript (um emoji conta 2, com o tom de pele 4). Contadas de
       outra maneira, um nome perto do máximo passava aqui e era recusado no envio. */
    const JUNTORES = [String.fromCodePoint(0x200c), String.fromCodePoint(0x200d)];  // os juntores dos emojis ficam (os do Worker também)
    const semInvisiveis = (s) => s.replace(/\p{Cf}/gu, (c) => (JUNTORES.includes(c) ? c : '')).replace(/\s+/g, ' ').trim();
    const letras = () => { const t = semInvisiveis(campo.value); return [...t].every((c) => JUNTORES.includes(c) || /\s/.test(c)) ? 0 : t.length; };
    const contarLetras = () => {
      if (!campo) return true;
      const max = Number(campo.dataset.max);
      const n = letras();
      const c = $('[data-contador]', ficha);
      const passou = n > max;
      c.textContent = passou ? (n - max === 1 ? T('{n} caractere a mais', { n: n - max }) : T('{n} caracteres a mais', { n: n - max })) : T('{resto} de {max} caracteres disponíveis', { resto: max - n, max });
      c.classList.toggle('campo__contador--erro', passou);
      return !passou;
    };
    campo?.addEventListener('input', () => { contarLetras(); campo.removeAttribute('aria-invalid'); $('#texto-erro').textContent = ''; });
    quandoTextos(contarLetras);
    $('[data-menos]', ficha)?.addEventListener('click', () => { qtd.value = Math.max(1, (parseInt(qtd.value, 10) || 1) - 1); actualizar(); });
    $('[data-mais]', ficha)?.addEventListener('click', () => { qtd.value = Math.min(MAX_QTD, (parseInt(qtd.value, 10) || 1) + 1); actualizar(); });
    qtd?.addEventListener('input', actualizar);
    actualizar();

    ficha.addEventListener('submit', async (e) => {
      e.preventDefault();
      await carregarTextos();
      let primeiro = null;
      for (const f of $$('[data-opcao][data-obrigatoria]', ficha)) {
        const r = $('input:checked', f);
        $('[data-erro]', f).textContent = r ? '' : (f.dataset.campo === 'tamanho' ? T('Escolhe o tamanho.') : f.dataset.campo === 'cor' ? T('Escolhe a cor.') : T('Escolhe uma opção.'));
        if (!r && !primeiro) primeiro = $('input', f);
      }
      if (campo && !blocoTexto.hidden) {
        const vazio = !campo.value.replace(/\p{Cf}/gu, '').trim();
        const precisa = campo.hasAttribute('data-obrigatorio') || caixa?.checked;
        let msg = '';
        if (precisa && vazio) msg = T('Escreve o texto para personalizarmos.');
        else if (!contarLetras()) msg = T('Usa no máximo {max} caracteres.', { max: campo.dataset.max });
        $('#texto-erro').textContent = msg;
        if (msg) { campo.setAttribute('aria-invalid', 'true'); primeiro ||= campo; }
      }
      if (primeiro) { primeiro.focus(); return; }
      const valorDe = (f) => $('input:checked', f)?.value;
      const grupos = $$('[data-opcao]', ficha);
      const item = {
        slug: dados.slug,
        tamanho: valorDe(grupos.find((f) => f.dataset.campo === 'tamanho') || document.createElement('i')),
        cor: valorDe(grupos.find((f) => f.dataset.campo === 'cor') || document.createElement('i')),
        opcoes: Object.fromEntries(grupos.filter((f) => !f.dataset.campo).map((f) => [f.dataset.opcao, valorDe(f)]).filter(([, v]) => v)),
        texto: campo && !blocoTexto.hidden ? semInvisiveis(campo.value) : '',
        personalizar: !!caixa?.checked,
        qtd: quantos(),
      };
      for (const k of ['tamanho', 'cor']) if (!item[k]) delete item[k];
      const itens = ler();
      const igual = itens.find((i) => chaveDe(i) === chaveDe(item));
      if (igual) igual.qtd = Math.min(MAX_QTD, igual.qtd + item.qtd); else itens.push(item);
      gravar(itens);
      anunciar(T('Juntámos ao carrinho: {nome}.', { nome: dados.nome }));
      await abrirGaveta(item, dados.nome);
    });
  }

  // ── O aviso de stock (20 nov 2026): «Avisa-me quando voltar», num produto ou numa escolha esgotada ──
  /* O Worker das encomendas guarda o pedido (POST /aviso); a loja avisa quando quiser, no painel. O email confere-se
     como no finalizar. */
  const avisoStock = $('[data-aviso-stock]');
  if (avisoStock && API) {
    const campoAviso = $('#aviso-email', avisoStock);
    const erroAviso = $('#aviso-email-erro', avisoStock);
    const feito = avisoStock.parentElement.querySelector('[data-aviso-feito]');
    carregarTextos();  // as frases já estão cá quando a pessoa enviar
    const limpo = () => campoAviso.value.replace(/\p{Cf}/gu, '').trim();
    const marcarAviso = (msg) => { erroAviso.textContent = msg; if (msg) campoAviso.setAttribute('aria-invalid', 'true'); else campoAviso.removeAttribute('aria-invalid'); };
    campoAviso.addEventListener('input', () => { if (campoAviso.getAttribute('aria-invalid') === 'true' && emailCerto(limpo())) marcarAviso(''); });
    avisoStock.addEventListener('submit', async (e) => {
      e.preventDefault();
      const b = $('button[type="submit"]', avisoStock);
      if (b.disabled) return;
      await carregarTextos();
      const email = limpo();
      if (!emailCerto(email)) { marcarAviso(T('Escreve um email como nome@exemplo.pt.')); campoAviso.focus(); return; }
      marcarAviso('');
      const escolha = $('#aviso-variante', avisoStock);
      let variante = null;
      try { variante = escolha ? JSON.parse(escolha.value) : null; } catch { variante = null; }
      b.disabled = true;
      try {
        const r = await fetch(API + '/aviso', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ produto: avisoStock.dataset.avisoProduto, variante, email, lingua: LINGUA }) });
        const j = await r.json().catch(() => ({}));
        if (r.ok) {
          avisoStock.hidden = true;
          feito.textContent = T('Combinado: avisamos-te em {email} quando voltar.', { email });
          feito.hidden = false;
          feito.focus();
        } else { marcarAviso(j.erro || T('Não conseguimos guardar o aviso. Tenta outra vez daqui a pouco.')); campoAviso.focus(); }
      } catch {
        marcarAviso(T('Não conseguimos guardar o aviso (sem ligação?). Tenta outra vez daqui a pouco.'));
      }
      b.disabled = false;
    });
  }

  /* A gaveta abre sempre que se junta uma peça. Com o catálogo, mostra a fotografia, as escolhas, o preço e quanto
     falta para os portes grátis; sem ele (sem rede), só o nome — a peça já está no carrinho na mesma. */
  async function abrirGaveta(item, nome) {
    const g = $('#gaveta');
    if (!g) return;
    await carregarTextos();
    const quantas = item.qtd > 1 ? [T('{n} unidades', { n: item.qtd })] : [];
    let corpo = `<div class="item item--simples"><div><h3>${esc(nome)}</h3><p class="item__escolhas">${quantas.map(esc).join('')}</p></div></div>`;
    let subtotal = null, limite = null;
    try {
      const cat = await obterCatalogo();
      const p = cat.produtos[item.slug];
      const u = unidade(item, cat);
      if (p && u != null) {
        corpo = `<div class="item"><div class="item__foto">${fotoDe(p)}</div><div><h3>${esc(nomeDe(item, p))}</h3><p class="item__escolhas">${escolhasDe(item, p, quantas)}</p>${textoDe(item, p)}</div><p class="item__preco">${euro((u * item.qtd) / 100)}</p></div>`;
        subtotal = validos(cat).reduce((s, i) => s + unidade(i, cat) * i.qtd, 0) / 100;
        limite = cat.gratisAPartirDe;
      }
    } catch { /* sem o catálogo: abre só com o nome */ }
    $('[data-gaveta-corpo]', g).innerHTML = corpo;
    progresso($('[data-progresso]', g), subtotal ?? 0, subtotal == null ? null : limite);
    if (!g.open) g.showModal();
  }

  // ── Página do carrinho ──
  /* Desenhar a lista de novo apaga os botões: o foco (no «+», no «−», no campo, no «Remover» de uma linha) volta ao
     mesmo papel na mesma linha da lista nova; depois de «Remover», ao da linha que ficou no lugar (ou à de cima). */
  const PAPEIS = ['menos', 'mais', 'qtd', 'remover'];
  const lugarDoFoco = (lista) => {
    const el = document.activeElement;
    if (!el || !lista.contains(el)) return null;
    const papel = PAPEIS.find((x) => el.dataset[x] != null);
    return papel ? { papel, k: Number(el.dataset[papel]) } : null;
  };
  const reporFoco = (lista, lugar) => {
    if (!lugar) return;
    const de = (k) => $(`[data-${lugar.papel}="${k}"]`, lista);
    (de(lugar.k) || de(lugar.k - 1) || $('a, button', lista))?.focus();
  };
  async function desenharCarrinho() {
    const raiz = $('[data-carrinho]');
    const lista = $('[data-itens]', raiz);
    const resumo = $('[data-resumo]', raiz);
    let cat;
    try { cat = await obterCatalogo(); } catch {
      lista.innerHTML = `<div class="vazio"><p>${T('Não conseguimos carregar o carrinho. Confirma a ligação à internet.')}</p><button class="botao botao--linha" type="button" data-recarregar>${T('Tentar outra vez')}</button></div>`;
      resumo.hidden = true;
      return;
    }
    const { itens, sairam } = limparCarrinho(cat);
    const aviso = sairam ? `<p class="aviso">${sairam === 1 ? T('Uma peça do carrinho já não está à venda como a escolheste e saiu dele.') : T('{n} peças do carrinho já não estão à venda como as escolheste e saíram dele.', { n: sairam })}</p>` : '';
    const foco = lugarDoFoco(lista);
    if (!itens.length) {
      lista.innerHTML = `${aviso}<p class="vazio">${T('O carrinho está vazio.')} <a href="${esc(raiz.dataset.loja || `${BASE}${PREFIXO_LINGUA}/`)}">${esc(raiz.dataset.lojaTexto || T('Ver a loja'))}</a></p>`;
      resumo.hidden = true;
      reporFoco(lista, foco);
      return;
    }
    lista.innerHTML = aviso + `<h2 class="so-leitor">${T('As peças no carrinho')}</h2>` + itens.map((i, k) => {
      const p = cat.produtos[i.slug];
      const nome = esc(nomeDe(i, p));
      return `<div class="item"><div class="item__foto">${fotoDe(p)}</div><div><h3><a href="${esc(ligacaoDe(i, p))}">${nome}</a></h3><p class="item__escolhas">${escolhasDe(i, p)}</p>${textoDe(i, p)}
        <div class="item__accoes"><div class="quantidade"><button type="button" data-menos="${k}" aria-label="${T('Diminuir a quantidade de {nome}', { nome })}">−</button><input type="text" inputmode="numeric" value="${i.qtd}" aria-label="${T('Quantidade de {nome}', { nome })}" data-qtd="${k}"><button type="button" data-mais="${k}" aria-label="${T('Aumentar a quantidade de {nome}', { nome })}">+</button></div><button class="item__remover" type="button" data-remover="${k}" aria-label="${T('Remover {nome}', { nome })}">${T('Remover')}</button></div></div>
        <p class="item__preco">${euro((unidade(i, cat) * i.qtd) / 100)}</p></div>`;
    }).join('');
    const subtotal = itens.reduce((s, i) => s + unidade(i, cat) * i.qtd, 0) / 100;
    $('[data-subtotal]', raiz).textContent = euro(subtotal);
    $('[data-portes]', raiz).textContent = T('No passo seguinte');
    progresso($('[data-progresso]', raiz), subtotal, cat.gratisAPartirDe);
    resumo.hidden = false;
    reporFoco(lista, foco);
  }
  const raizCarrinho = $('[data-carrinho]');
  if (raizCarrinho) {
    desenharCarrinho();
    // os índices são os da lista desenhada, que já só tem as linhas que se vendem
    const mexer = async (fn) => {
      try { const cat = await obterCatalogo(); const itens = validos(cat); fn(itens); gravar(itens); } catch { /* o desenho diz que não deu */ }
      await desenharCarrinho();
    };
    raizCarrinho.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      // o pedido das traduções que falhou não se repete sozinho: o «Tentar outra vez» pede-o de novo
      if (b.matches('[data-recarregar]')) { if (!textosCarregados) pedidoDeTextos = null; desenharCarrinho().then(contar); return; }
      const k = Number(b.dataset.menos ?? b.dataset.mais ?? b.dataset.remover);
      if (Number.isNaN(k)) return;
      mexer((itens) => {
        if (!itens[k]) return;
        if ('remover' in b.dataset) { const [fora] = itens.splice(k, 1); anunciar(T('Removido: {nome}.', { nome: catalogo.produtos[fora.slug] ? nomeDe(fora, catalogo.produtos[fora.slug]) : '' })); }
        else if ('menos' in b.dataset) itens[k].qtd = Math.max(1, itens[k].qtd - 1);
        else itens[k].qtd = Math.min(MAX_QTD, itens[k].qtd + 1);
      });
    });
    /* O «change» do campo da quantidade chega ANTES de o Tab mover o foco: desenhar já apagava o campo de onde o foco
       saía e ele caía no <body>. Adia-se, para o desenho já encontrar o foco no sítio seguinte (memória
       redesenhar-no-change-do-tab-perde-o-foco). */
    raizCarrinho.addEventListener('change', (e) => {
      if (!e.target.matches('[data-qtd]')) return;
      const k = Number(e.target.dataset.qtd);
      const valor = e.target.value;
      setTimeout(() => mexer((itens) => { if (itens[k]) itens[k].qtd = Math.min(MAX_QTD, Math.max(1, parseInt(valor, 10) || 1)); }), 0);
    });
    // o carrinho mudado noutro separador
    addEventListener('storage', (e) => { if (e.key === CHAVE || e.key === null) desenharCarrinho(); });
  }
  addEventListener('storage', (e) => { if (e.key === CHAVE || e.key === null) contar(); });

  // ── Finalizar ──
  const form = $('[data-finalizar]');
  if (form) {
    const tituloOriginal = document.title;
    const botao = $('[data-enviar]', form);
    const erroEnvio = $('[data-erro-envio]', form);
    let totalMostrado = null;
    const zonaEscolhida = () => $('input[name="envio"]:checked', form);
    /* AS ENTREGAS (o pedido da loja de 20 nov 2026): uma zona sob consulta (sem portes) não se encomenda aqui — o
       aviso leva ao Instagram e o botão de enviar sai; a União Europeia pede o país; o levantamento em mão não pede
       morada, e o telemóvel diz para que serve. */
    const sobConsulta = () => Boolean(zonaEscolhida()?.hasAttribute('data-sob-consulta'));
    const mostrarEntrega = () => {
      const z = zonaEscolhida()?.value;
      const consulta = sobConsulta();
      $('[data-morada]', form).hidden = z === 'mao' || consulta;
      $('[data-pais]', form).hidden = z !== 'ue' || consulta;
      $('[data-sob-consulta-aviso]', form).hidden = !consulta;
      $('[data-sob-consulta-resumo]', form).hidden = !consulta;
      $('[data-enviar-bloco]', form).hidden = consulta;
      $('[data-pista-mao]', form).hidden = z !== 'mao';
      form.elements.telemovel.setAttribute('aria-describedby', z === 'mao' ? 'telemovel-pista telemovel-erro' : 'telemovel-erro');
    };
    /* O CUPÃO (11 nov 2026; o Worker: cupoes.js). Só com o Worker das encomendas no ar (a pré-visualização não tem o
       campo). O finalizar confere o código (POST /cupao) e faz a mesma conta do Worker para mostrar o total; o
       /checkout confere tudo outra vez. Fica neste separador (sessionStorage), para o «voltar» da Stripe. */
    let cupao = null;
    let ultimasLinhas = [];
    const descontoDe = (r, linhas) => {
      const cats = Array.isArray(r.categorias) ? r.categorias : [];
      const daCategoria = (l) => !cats.length || (Array.isArray(l.categorias) ? l.categorias : []).some((k) => cats.includes(k) || cats.includes(String(k).split('/')[0]));
      if (r.tipo === 'portes') return { cents: 0, portes: linhas.length > 0 && linhas.every(daCategoria) };
      const base = linhas.filter(daCategoria).reduce((s, l) => s + l.total_cents, 0);
      if (r.tipo === 'percentagem') return { cents: Math.round((base * r.valor) / 100), portes: false };
      if (r.tipo === 'valor') return { cents: Math.min(Math.round(r.valor * 100), base), portes: false };
      return { cents: 0, portes: false };
    };
    const linhasDoPedido = (itens) => itens.map((i) => ({ produto: i.slug, ...(i.tamanho ? { tamanho: i.tamanho } : {}), ...(i.cor ? { cor: i.cor } : {}), opcoes: i.opcoes || {}, personalizar: !!i.personalizar, texto: i.texto || '', qtd: i.qtd }));
    const CUPAO = 'franja:cupao';
    const blocoCupao = $('[data-cupao]', form);
    const mostrarCupao = () => {
      if (!blocoCupao) return;
      const aplicado = $('[data-cupao-aplicado]', blocoCupao);
      $('[data-cupao-abrir]', blocoCupao).hidden = Boolean(cupao);
      aplicado.hidden = !cupao;
      aplicado.innerHTML = cupao ? `${T('Cupão {codigo}: {descricao}.', { codigo: `<strong>${esc(cupao.codigo)}</strong>`, descricao: esc(cupao.descricao) })} <button type="button" class="cupao__tirar" data-cupao-tirar>${T('Tirar')}</button>` : '';
    };
    const porCupao = (c) => {
      cupao = c;
      try { if (c) sessionStorage.setItem(CUPAO, JSON.stringify(c)); else sessionStorage.removeItem(CUPAO); } catch { /* sem armazenamento */ }
      mostrarCupao();
    };
    if (blocoCupao) {
      try { const c = JSON.parse(sessionStorage.getItem(CUPAO)); if (c && typeof c.codigo === 'string') cupao = c; } catch { /* nada guardado */ }
      quandoTextos(mostrarCupao);
      const campoCupao = $('#cupao', blocoCupao);
      const erroCupao = $('[data-cupao-erro]', blocoCupao);
      const aplicar = async () => {
        const codigo = campoCupao.value.trim();
        erroCupao.textContent = '';
        if (!codigo) { erroCupao.textContent = T('Escreve o código do cupão.'); campoCupao.focus(); return; }
        const b = $('[data-cupao-aplicar]', blocoCupao);
        b.disabled = true;
        try {
          const r = await fetch(API + '/cupao', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo, linhas: linhasDoPedido(ultimasLinhas), entrega: zonaEscolhida().value, lingua: LINGUA }) });
          const j = await r.json().catch(() => ({}));
          if (r.ok && j.cupao) { porCupao(j.cupao); campoCupao.value = ''; await desenhar(); $('[data-cupao-tirar]', blocoCupao)?.focus(); }
          else { erroCupao.textContent = j.erro || T('Este cupão não existe ou já não vale.'); campoCupao.focus(); }
        } catch {
          erroCupao.textContent = T('Não conseguimos confirmar o cupão (sem ligação?). Tenta outra vez.');
        }
        b.disabled = false;
      };
      $('[data-cupao-aplicar]', blocoCupao).addEventListener('click', aplicar);
      // o Enter no campo aplica o cupão (e não envia a encomenda)
      campoCupao.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); aplicar(); } });
      blocoCupao.addEventListener('click', async (e) => {
        if (!e.target.closest('[data-cupao-tirar]')) return;
        porCupao(null);
        await desenhar();
        $('[data-cupao-abrir] summary', blocoCupao)?.focus();
      });
    }
    /* O resumo, com os preços do catálogo publicado. → as linhas; ou null, sem linhas (vai para o carrinho) ou sem o
       catálogo (e diz que não deu). */
    const desenhar = async (fresco = false) => {
      let cat;
      try { cat = await obterCatalogo(fresco); } catch {
        $('[data-itens-resumo]', form).innerHTML = `<p class="vazio">${T('Não conseguimos carregar a encomenda.')}</p>`;
        erroEnvio.textContent = T('Não conseguimos carregar os preços (sem ligação?). Tenta outra vez daqui a pouco.');
        return null;
      }
      const { itens } = limparCarrinho(cat);
      if (!itens.length) { location.replace(BASE + PREFIXO_LINGUA + '/carrinho/'); return null; }
      $('[data-itens-resumo]', form).innerHTML = itens.map((i) => { const p = cat.produtos[i.slug]; return `<div class="item"><div class="item__foto">${fotoDe(p)}</div><div><h3>${esc(nomeDe(i, p))}${i.qtd > 1 ? ' × ' + i.qtd : ''}</h3><p class="item__escolhas">${escolhasDe(i, p)}</p>${textoDe(i, p)}</div><p class="item__preco">${euro((unidade(i, cat) * i.qtd) / 100)}</p></div>`; }).join('');
      const artigos = itens.reduce((s, i) => s + unidade(i, cat) * i.qtd, 0);
      const zona = cat.zonas.find((z) => z.id === zonaEscolhida().value);
      // sob consulta (sem portes): os portes não se sabem e a encomenda não se faz aqui; nas outras, a conta do Worker
      // (regras.mjs, portesDe), com o continente grátis a partir do valor
      const consulta = !zona || zona.sobConsulta === true || typeof zona.portes !== 'number';
      const gratis = typeof cat.gratisAPartirDe === 'number' && artigos >= cents(cat.gratisAPartirDe);
      let portes = consulta ? null : cents(zona.portes);
      if (!consulta && zona.id === 'continente' && gratis) portes = 0;
      // o preço do continente, na lista das entregas, acompanha os portes grátis
      const continente = cat.zonas.find((z) => z.id === 'continente' && !z.sobConsulta && typeof z.portes === 'number');
      const precoContinente = $('[data-preco-zona="continente"]', form);
      if (continente && precoContinente) precoContinente.textContent = gratis || continente.portes === 0 ? T('Grátis') : euro(continente.portes);
      // o cupão, com a conta do Worker (cupoes.js, descontoDoCupao)
      const d = cupao ? descontoDe(cupao, itens.map((i) => ({ total_cents: unidade(i, cat) * i.qtd, categorias: cat.produtos[i.slug].categorias || [] }))) : { cents: 0, portes: false };
      const portesDoCupao = d.portes && portes != null && portes > 0;
      if (portesDoCupao) portes = 0;
      totalMostrado = artigos - d.cents + (portes == null ? 0 : portes);
      $('[data-subtotal]', form).textContent = euro(artigos / 100);
      $('[data-desconto-rotulo]', form).hidden = $('[data-desconto]', form).hidden = !(d.cents > 0);
      $('[data-desconto-rotulo]', form).textContent = cupao ? T('Cupão {codigo}', { codigo: cupao.codigo }) : T('Cupão');
      $('[data-desconto]', form).textContent = d.cents > 0 ? `−${euro(d.cents / 100)}` : '';
      $('[data-portes]', form).textContent = portes === 0 ? (portesDoCupao ? T('Grátis (cupão)') : T('Grátis')) : portes == null ? T('Sob consulta') : euro(portes / 100);
      $('[data-total]', form).textContent = portes == null ? T('{total} + portes', { total: euro(totalMostrado / 100) }) : euro(totalMostrado / 100);
      ultimasLinhas = itens;
      $('[data-aviso-personalizado]', form).hidden = !semDesistencia(itens);
      mostrarEntrega();
      return itens;
    };
    // ── De volta da página da Stripe sem pagar ──
    /* O «Voltar» da Stripe traz o número e a chave da encomenda (o cancel_url); o «voltar» do browser não traz nada,
       mas a encomenda que se foi pagar ficou guardada neste separador. Nos dois casos, a página da Stripe fecha-se e a
       encomenda fica sem efeito (POST /encomenda/desistir, sem emails: antes ficava aberta uma hora, dava para pagar
       duas, e uma hora depois chegava «o pagamento não se concluiu»), e o que se escreveu volta aos campos (os termos
       aceitam-se outra vez). Tudo isto vive só neste separador (sessionStorage) e sai quando a encomenda fica feita. */
    const PAGAMENTO = 'franja:pagamento';
    const DADOS = 'franja:finalizar';
    const GUARDADOS = ['nome', 'email', 'telemovel', 'nif', 'morada', 'codigo-postal', 'localidade', 'pais', 'mensagem', 'notas'];
    const separador = {
      ler: (k) => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } },
      gravar: (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* sem armazenamento: não se repõe */ } },
      largar: (k) => { try { sessionStorage.removeItem(k); } catch { /* idem */ } },
    };
    const textoInicial = botao.textContent;
    const avisoPagamento = $('[data-aviso-pagamento]', form);
    /* Fecha a encomenda que ficou a meio. `a`: o número e a chave que o «Voltar» da Stripe traz; sem eles, a que ficou
       guardada neste separador. → '' (não havia nenhuma); 'fechada'; ou 'aberta', sem resposta ou se a página da Stripe
       não se fechou: não se sabe se ficou paga, e guarda-se para tentar outra vez ao pagar.
       A encomenda pode não se ter desfeito: pagou nesse instante, ou escolheu Multibanco — com o Multibanco a Stripe fica
       na página da referência e não volta ao site, e o «Voltar» do browser traz a pessoa aqui. O Worker diz-o (`feita`), e
       a pessoa vai para a «obrigado», que mostra a referência por pagar (11 nov 2026).
       Enquanto não se fecha, prende o uso do cupão: a encomenda nova espera por esta resposta, senão o cupão era recusado
       a quem o tinha (31 dez 2026). */
    let aFechar = null;
    const fecharAMeio = (a = separador.ler(PAGAMENTO)) => {
      if (aFechar || !API || !a?.e || !a.c) return aFechar || Promise.resolve('');
      aFechar = fetch(API + '/encomenda/desistir', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ e: a.e, c: a.c }), keepalive: true })
        .then((r) => (r.ok ? r.json() : r.status === 404 ? {} : null))
        .catch(() => null)
        .then((j) => {
          aFechar = null;
          // feita, ou já paga (ou mais à frente): nunca «não se cobrou nada» a quem já pagou (22 nov 2026)
          const feita = j && (j.feita === true || ['paga', 'pronta', 'enviada', 'levantada'].includes(j.estado));
          if (!j || (j.estado === 'pendente' && !feita)) { separador.gravar(PAGAMENTO, { e: a.e, c: a.c }); return 'aberta'; }
          separador.largar(PAGAMENTO);
          if (!feita) return 'fechada';
          location.replace(`${BASE}${PREFIXO_LINGUA}/obrigado/?e=${encodeURIComponent(a.e)}&c=${encodeURIComponent(a.c)}${typeof j.s === 'string' ? `&s=${encodeURIComponent(j.s)}` : ''}`);
          return new Promise(() => {});  // a página vai sair: não há mais nada a fazer nela
        });
      return aFechar;
    };
    /* O aviso a quem voltou sem pagar vê-se onde a pessoa está: no topo; ou, se voltou com a seta do browser ao pé do botão
       de enviar, por cima dele (com o resumo ao lado, preso ao ecrã, no princípio do resumo: numa janela baixa, o fundo
       dele não se vê). Só se sabe onde ela está com a página parada: no iPhone, a que vem da memória volta ao topo e só uns
       100 ms depois desce para onde estava; a que se abre de novo só lá volta quando acaba de carregar, e o resumo desenha-se
       com o catálogo. No máximo, espera-se 6 segundos (31 dez 2026). */
    const parada = (desenhado) => Promise.race([
      new Promise((ok) => { setTimeout(ok, 6000); }),
      Promise.all([desenhado, document.readyState === 'complete' || new Promise((ok) => { addEventListener('load', ok, { once: true }); })])
        .then(() => new Promise((ok) => { setTimeout(ok, 300); })),
    ]);
    const topoDoAviso = avisoPagamento.nextElementSibling;
    const resumo = erroEnvio.closest('.resumo');
    const dizerVolta = (texto) => {
      if (botao.disabled) return;  // já carregou outra vez em enviar
      const noTopo = form.getBoundingClientRect().top >= (parseFloat(getComputedStyle(raiz).scrollPaddingTop) || 0);
      const sitio = noTopo ? topoDoAviso : getComputedStyle(resumo).position === 'sticky' ? resumo.firstElementChild : erroEnvio;
      sitio.before(avisoPagamento);
      avisoPagamento.textContent = texto;
      avisoPagamento.hidden = false;
      if (sitio === erroEnvio) botao.scrollIntoView({ block: 'nearest' });  // o aviso empurra-o para baixo: veem-se os dois
      avisoPagamento.scrollIntoView({ block: 'nearest' });
    };
    const deVoltaDaStripe = (desenhado) => {
      const quieta = parada(desenhado);
      const q = new URLSearchParams(location.search);
      const pelaMorada = q.get('cancelado') && q.get('c') ? { e: q.get('cancelado'), c: q.get('c') } : null;
      const pendente = pelaMorada || separador.ler(PAGAMENTO);
      if (q.has('cancelado')) history.replaceState(null, '', location.pathname);  // a chave não fica na barra
      if (!pendente && !q.has('cancelado')) return;
      fecharAMeio(pendente || undefined).then(async (ficou) => { await quieta; dizerVolta(ficou === 'fechada'
        ? T('O pagamento não se concluiu e não se cobrou nada. Os teus dados estão aqui: confirma e envia outra vez.')
        : T('Não conseguimos ver se o pagamento ficou feito. Se pagaste, recebes um email com o resumo. Se não, tenta outra vez daqui a pouco.')); });
      const dados = separador.ler(DADOS);
      if (dados && typeof dados === 'object') {
        for (const k of GUARDADOS) if (typeof dados[k] === 'string' && form.elements[k]) form.elements[k].value = dados[k];
        const r = typeof dados.envio === 'string' && $$('input[name="envio"]', form).find((x) => x.value === dados.envio);
        if (r) r.checked = true;
        if (dados.oferta === true) { form.elements.oferta.checked = true; $('[data-mensagem]', form).hidden = false; }
      }
    };
    mostrarEntrega();
    // as frases (o aviso do pagamento, o resumo) precisam das traduções. O resumo só lê os campos quando o catálogo chega:
    // até lá, o que a pessoa tinha escrito já lá está outra vez
    quandoTextos(() => deVoltaDaStripe(desenhar()));
    // ao voltar atrás para esta página (bfcache), ela volta como estava: com o botão em «A enviar…»
    addEventListener('pageshow', (e) => {
      if (!e.persisted) return;
      botao.disabled = false;
      botao.textContent = textoInicial;
      deVoltaDaStripe();
      mostrarEntrega();
      desenhar();
    });

    /* AS REGRAS DOS CAMPOS SÃO AS DO WORKER DAS ENCOMENDAS (worker/encomendas/contas.js, validarCliente; o email e o
       NIF de src/lib/regras.mjs; scripts/testar.mjs confere que não se afastam): o que passa aqui não é recusado
       depois do envio, e o que é recusado aqui seria recusado lá. Cada regra → a frase do erro, ou '' se está certo. */
    const MAX_CP_ESTRANGEIRO = 20;
    const nifValido = (nif) => {
      const s = String(nif).replace(/\s/g, '');
      if (!/^[1-9][0-9]{8}$/.test(s)) return false;
      let soma = 0;
      for (let i = 0; i < 8; i++) soma += Number(s[i]) * (9 - i);
      const resto = soma % 11;
      return (resto < 2 ? 0 : 11 - resto) === Number(s[8]);
    };
    const RE_CP = /^(\d{4})\s*-?\s*(\d{3})$/;          // 4440-000, 4440 000 ou 4440000 → 4440-000
    const cpPortugues = (v) => { const m = RE_CP.exec(v); return m ? `${m[1]}-${m[2]}` : v; };
    const cpEDasIlhas = () => T('Em Portugal continental o código postal começa por 1 a 8. Para os Açores e a Madeira, escolhe essa entrega.');
    const cpEDoContinente = () => T('Nos Açores e na Madeira o código postal começa por 9. Para Portugal continental, escolhe essa entrega.');
    const regras = {
      nome: (v) => (v ? '' : T('Escreve o teu nome.')),
      email: (v) => (emailCerto(v) ? '' : T('Escreve um email como nome@exemplo.pt.')),
      telemovel: (v) => { const n = v.replace(/\D/g, '').length; return /^[+\d\s().-]+$/.test(v) && n >= 9 && n <= 15 ? '' : T('Escreve o telemóvel: 9 algarismos, ou com o indicativo do país.'); },
      nif: (v) => (!v || nifValido(v) ? '' : T('O NIF não está certo. Confirma-o ou deixa-o em branco.')),
      morada: (v) => (v ? '' : T('Escreve a morada.')),
      'codigo-postal': (v, zona) => {
        if (zona === 'ue') return !v ? T('Escreve o código postal.') : v.length > MAX_CP_ESTRANGEIRO ? T('O código postal tem no máximo {max} caracteres.', { max: MAX_CP_ESTRANGEIRO }) : '';
        const cp = cpPortugues(v);
        const continente = /^[1-8]\d{3}-\d{3}$/.test(cp);
        const ilhas = /^9\d{3}-\d{3}$/.test(cp);
        if (zona === 'ilhas') return ilhas ? '' : continente ? cpEDoContinente() : T('Escreve o código postal como 9500-000.');
        return continente ? '' : ilhas ? cpEDasIlhas() : T('Escreve o código postal como 4440-000.');
      },
      localidade: (v) => (v ? '' : T('Escreve a localidade.')),
      pais: (v) => (v ? '' : T('Escolhe o país.')),
      termos: () => (form.elements.termos.checked ? '' : T('Para encomendar, aceita os termos e condições.')),
    };
    const camposDe = (zona) => ['nome', 'email', 'telemovel', 'nif',
      ...(zona !== 'mao' ? ['morada', 'codigo-postal', 'localidade', ...(zona === 'ue' ? ['pais'] : [])] : []), 'termos'];
    // o valor como o Worker o lê: sem os invisíveis e sem os espaços das pontas
    const v = (id) => (form.elements[id]?.value || '').replace(/\p{Cf}/gu, '').trim();
    const marcar = (id, msg) => {
      const el = form.elements[id];
      const err = $('#' + id + '-erro');
      if (msg) el?.setAttribute('aria-invalid', 'true'); else el?.removeAttribute('aria-invalid');
      if (err && err.textContent !== msg) err.textContent = msg;
    };
    const conferir = (id) => { const msg = regras[id](v(id), zonaEscolhida().value); marcar(id, msg); return msg; };
    const comErro = (id) => form.elements[id]?.getAttribute('aria-invalid') === 'true';

    /* Um campo com erro volta a conferir-se a cada letra: o erro sai (ou muda) enquanto se escreve, e NUNCA ao sair do
       campo. Sair do campo é o «mousedown» no botão de enviar; tirar o erro nesse instante encolhia a página debaixo
       do dedo, o botão subia, e o clique caía ao lado (no Safari, o 1.º toque em «Enviar» perdia-se). */
    form.addEventListener('input', (e) => {
      const id = e.target.id || e.target.name;
      if (regras[id] && comErro(id)) conferir(id);
    });
    form.addEventListener('change', (e) => {
      if (e.target.name === 'envio') {
        mostrarEntrega();
        desenhar();
        // o código postal confere-se com a entrega; os campos da morada que a entrega já não pede ficam sem erro
        const pede = camposDe(e.target.value);
        for (const id of ['morada', 'codigo-postal', 'localidade', 'pais']) if (comErro(id)) { if (pede.includes(id)) conferir(id); else marcar(id, ''); }
      }
      if (e.target.matches('[data-oferta]')) $('[data-mensagem]', form).hidden = !e.target.checked;
      if (e.target.name === 'termos' && comErro('termos')) conferir('termos');
    });
    const resumoErros = $('[data-resumo-erros]', form);
    const mostrarErros = (erros) => {
      $('ul', resumoErros).innerHTML = erros.map(([id, m]) => `<li><a href="#${id}">${esc(m)}</a></li>`).join('');
      resumoErros.hidden = false;
      document.title = T('Erro: {titulo}', { titulo: tituloOriginal });
      resumoErros.focus();
    };
    // a ligação do resumo leva ao campo e põe lá o foco (a âncora sozinha só rolava até ele)
    resumoErros.addEventListener('click', (e) => {
      const a = e.target.closest('a[href^="#"]');
      const alvo = a && document.getElementById(a.hash.slice(1));
      if (!alvo) return;
      e.preventDefault();
      alvo.focus({ preventScroll: true });
      alvo.scrollIntoView({ block: 'center' });
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (botao.disabled || sobConsulta()) return;
      await carregarTextos();
      erroEnvio.textContent = '';
      const zona = zonaEscolhida().value;
      const erros = camposDe(zona).map((id) => [id, conferir(id)]).filter(([, m]) => m);
      if (erros.length) { mostrarErros(erros); return; }
      resumoErros.hidden = true;
      document.title = tituloOriginal;

      const itens = await desenhar();
      if (!itens) return;
      // a pré-visualização, sem o Worker das encomendas no ar: confere tudo e não envia nada
      if (!API) { $('#pre-visualizacao')?.showModal(); return; }
      const cp = v('codigo-postal');
      const pedido = {
        linhas: linhasDoPedido(itens),
        lingua: LINGUA,   // o Worker escreve os emails e o resumo na língua da página
        entrega: zona,
        cliente: {
          nome: v('nome'), email: v('email'), telefone: v('telemovel'),
          ...(v('nif') ? { nif: v('nif').replace(/\s/g, '') } : {}),
          ...(zona !== 'mao' ? { morada: v('morada'), codigoPostal: zona === 'ue' ? cp : cpPortugues(cp), localidade: v('localidade') } : {}),
          ...(zona === 'ue' ? { pais: v('pais') } : {}),
        },
        oferta: !!form.elements.oferta.checked,
        ...(form.elements.oferta.checked && v('mensagem') ? { mensagem: v('mensagem') } : {}),
        ...(v('notas') ? { notas: v('notas') } : {}),
        termos: true,
        ...(cupao ? { cupao: cupao.codigo } : {}),
        total_cents: totalMostrado,
      };
      botao.disabled = true;
      const textoBotao = botao.textContent;
      botao.textContent = T('A enviar…');
      avisoPagamento.hidden = true;
      try {
        await fecharAMeio();
        const r = await fetch(API + '/checkout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(pedido) });
        const resposta = await r.json().catch(() => ({}));
        if (r.ok && resposta.url) {
          separador.gravar(PAGAMENTO, { e: resposta.encomenda, c: resposta.chave });
          separador.gravar(DADOS, { ...Object.fromEntries(GUARDADOS.map((k) => [k, form.elements[k]?.value || ''])), envio: zona, oferta: !!form.elements.oferta.checked });
          location.assign(resposta.url);
          return;
        }
        if (r.ok && resposta.encomenda) {
          gravar([]);
          location.assign(`${BASE}${PREFIXO_LINGUA}/obrigado/?e=${encodeURIComponent(resposta.encomenda)}&c=${encodeURIComponent(resposta.chave)}`);
          return;
        }
        const id = { codigoPostal: 'codigo-postal', telefone: 'telemovel' }[resposta.campo] || resposta.campo;
        if (r.status === 409) { await desenhar(true); erroEnvio.textContent = resposta.erro || T('Os preços mudaram. Confirma o total e envia outra vez.'); }
        else if (r.status === 400 && resposta.campo === 'cupao') {
          porCupao(null);
          await desenhar();
          erroEnvio.textContent = resposta.erro || T('O cupão já não vale. Tirámo-lo: vê o total outra vez.');
        } else if (r.status === 400 && regras[id] && form.elements[id]) { marcar(id, resposta.erro); mostrarErros([[id, resposta.erro]]); }
        else {
          // um produto que deixou de se vender (ou mudou) entretanto: o resumo volta a desenhar-se sem ele
          if (r.status === 400 && ['produto', 'tamanho', 'cor', 'opcoes', 'texto'].includes(resposta.campo)) await desenhar(true);
          erroEnvio.textContent = resposta.erro || T('Não conseguimos enviar a encomenda. Tenta outra vez daqui a pouco, ou manda-nos mensagem.');
        }
      } catch {
        erroEnvio.textContent = T('Não conseguimos enviar a encomenda (sem ligação?). Tenta outra vez daqui a pouco.');
      }
      botao.disabled = false;
      botao.textContent = textoBotao;
    });
  }

  // ── Obrigado: o resumo da encomenda (sem dados pessoais: o Worker só devolve o que a pessoa já sabe) ──
  const obrigado = $('[data-obrigado]');
  if (obrigado) {
    const q = new URLSearchParams(location.search);
    const corpo = $('[data-obrigado-corpo]', obrigado);
    const id = q.get('e');
    const s = q.get('s');
    const pedido = id && q.get('c') ? `e=${encodeURIComponent(id)}&c=${encodeURIComponent(q.get('c'))}${s ? `&s=${encodeURIComponent(s)}` : ''}` : s ? `s=${encodeURIComponent(s)}` : '';
    // a encomenda está feita: o carrinho e o que o finalizar guardou para o «voltar» já não servem
    const feita = () => { gravar([]); try { for (const k of ['franja:pagamento', 'franja:finalizar', 'franja:cupao']) sessionStorage.removeItem(k); } catch { /* sem armazenamento */ } };
    // 30 nov 2026: o Hotmail do Samuel pôs o «Pagamento recebido» no Lixo (o domínio é novo). A pedido dele, a página diz onde procurar.
    const espreita = () => `<p class="obrigado__email">${T('Se não vires os nossos emails na caixa de entrada, espreita no Spam ou no Lixo.')}</p>`;
    const simples = (n) => `<p>${n ? T('Recebemos a tua encomenda {numero}. Mandámos-te um email com o resumo.', { numero: `<strong>${esc(n)}</strong>` }) : T('Recebemos a tua encomenda. Mandámos-te um email com o resumo.')}</p>${espreita()}`;
    // as frases do resumo precisam das traduções: a página só se desenha depois de elas chegarem (ou de falharem)
    carregarTextos().then(() => {
      // aberta à mão (sem encomenda no endereço), não diz que recebeu nada
      if (!pedido) corpo.innerHTML = `<p>${T('Aqui aparece a tua encomenda logo depois de a fazeres. Se já encomendaste, tens o resumo no teu email.')}</p>`;
      else if (!API) corpo.innerHTML = simples(id);
      else {
        fetch(`${API}/encomenda?${pedido}`).then((r) => (r.ok ? r.json() : Promise.reject(r.status))).then((e) => {
          // fechada sem pagamento (ou anulada, ou devolvida): diz-se isso, e o carrinho fica para tentar outra vez
          const FECHADAS = {
            anulada: T('Esta encomenda foi anulada. Se tiveres alguma dúvida, manda-nos mensagem.'),
            expirou: T('O pagamento não se concluiu e a encomenda ficou sem efeito. Não se cobrou nada.'),
            falhou: T('O pagamento falhou e não se cobrou nada. Podes encomendar outra vez.'),
            reembolsada: T('O pagamento desta encomenda foi devolvido.'),
          };
          if (FECHADAS[e.estado]) {
            $('h1', obrigado).textContent = T('A tua encomenda');
            corpo.innerHTML = `<p>${T('A encomenda {numero}: {texto}', { numero: `<strong>${esc(e.encomenda)}</strong>`, texto: FECHADAS[e.estado] })}</p>`;
            return;
          }
          feita();
          const linhas = e.linhas.map((l) => `<li><span>${esc(l.nome)}${l.qtd > 1 ? ' × ' + l.qtd : ''}${l.escolhas?.length ? `<small>${l.escolhas.map(esc).join(' · ')}</small>` : ''}</span><b>${euro(l.total_cents / 100)}</b></li>`).join('');
          const pago = ['paga', 'pronta', 'enviada', 'levantada'].includes(e.estado);
          // pagou por Multibanco e a referência ainda não foi paga: a referência, para pagar já
          const mb = e.estado === 'pendente' && e.multibanco;
          const proximo = e.modo === 'online'
            ? (pago ? T('O pagamento entrou.')
              : mb ? T('Falta pagar: usa a referência Multibanco abaixo, no multibanco ou na app do teu banco. Assim que o pagamento entrar, avisamos-te por email.')
                : T('Assim que o pagamento entrar, avisamos-te por email.'))
            : T('Vamos confirmar a encomenda e combinar contigo o pagamento.');
          const levantamento = e.entrega === 'mao' ? `<p>${T('Quando a encomenda estiver pronta, contactamos-te pelo WhatsApp para combinar o levantamento.')}</p>` : '';
          const validade = mb && mb.validade ? new Date(mb.validade * 1000).toLocaleDateString(LOCALE, { timeZone: 'Europe/Lisbon' }) : '';
          const caixaMB = mb ? `<dl class="obrigado__multibanco" data-multibanco><dt>${T('Entidade')}</dt><dd>${esc(mb.entidade)}</dd><dt>${T('Referência')}</dt><dd>${esc(mb.referencia)}</dd><dt>${T('Valor')}</dt><dd>${euro(e.total_cents / 100)}</dd>${validade ? `<dt>${T('Válida até')}</dt><dd>${esc(validade)}</dd>` : ''}</dl>` : '';
          const numero = `<strong>${esc(e.encomenda)}</strong>`;
          corpo.innerHTML = `<p>${e.cliente?.nome ? T('{nome}, recebemos a tua encomenda {numero}.', { nome: esc(e.cliente.nome), numero }) : T('Recebemos a tua encomenda {numero}.', { numero })}</p><p>${proximo}</p>${levantamento}${caixaMB}${espreita()}
            <ul class="obrigado__linhas">${linhas}</ul>
            <dl class="obrigado__totais"><dt>${T('Artigos')}</dt><dd>${euro(e.artigos_cents / 100)}</dd>${e.cupao && e.desconto_cents > 0 ? `<dt>${T('Cupão {codigo}', { codigo: esc(e.cupao) })}</dt><dd>−${euro(e.desconto_cents / 100)}</dd>` : ''}<dt>${T('Portes')}</dt><dd>${e.portes_por_confirmar ? T('A confirmar') : e.portes_cents ? euro(e.portes_cents / 100) : e.cupao_portes ? T('Grátis (cupão)') : T('Grátis')}</dd><dt>${T('Total')}</dt><dd>${e.portes_por_confirmar ? T('{total} + portes', { total: euro(e.total_cents / 100) }) : euro(e.total_cents / 100)}</dd></dl>`;
        }).catch((estado) => {
          // não existe (um endereço inventado, ou de outra encomenda): não diz que recebeu nada, e o carrinho fica
          if (estado === 404) { corpo.innerHTML = `<p>${T('Não encontrámos esta encomenda. Se acabaste de encomendar, tens o resumo no teu email.')}</p>`; return; }
          // sem rede: vinda da Stripe, só se chega aqui depois de pagar
          if (s) feita();
          corpo.innerHTML = simples(id);
        });
      }
    });
    $('h1', obrigado).focus();
  }

  // ── A barra da primeira visita: «Este site também está em inglês/francês» ──
  /* Só nas páginas em português, e só a quem tem o navegador em inglês ou francês e nunca escolheu uma língua
     (franja:lingua). Não muda de página sozinha: oferece. Escolher uma língua (aqui ou no seletor do topo) guarda-a, e a
     barra não volta. O armazenamento pode não existir (janela privada): tudo dentro de try. */
  const CHAVE_LINGUA = 'franja:lingua';
  const guardarLingua = (l) => { try { localStorage.setItem(CHAVE_LINGUA, l); } catch { /* sem armazenamento: a barra volta */ } };
  const linguaGuardada = () => { try { return localStorage.getItem(CHAVE_LINGUA); } catch { return null; } };
  // a primeira língua do navegador que o site fala (pt, en ou fr): só interessam en e fr
  const linguaSugerida = (lista) => {
    for (const x of Array.isArray(lista) ? lista : []) {
      const l = String(x || '').toLowerCase().split('-')[0];
      if (['pt', 'en', 'fr'].includes(l)) return l === 'pt' ? null : l;
    }
    return null;
  };
  // a barra fala na língua que oferece (não passa pelo T: está numa página em português)
  const BARRA = {
    en: { aviso: 'This site is also in English —', nome: 'English', pt: 'Português', rotulo: 'Language' },
    fr: { aviso: 'Ce site existe aussi en français —', nome: 'Français', pt: 'Português', rotulo: 'Langue' },
  };
  // a mesma página na outra língua leva a pesquisa e a âncora (/obrigado/?e=…&c=…, /procurar/?q=…): não se perde ao trocar
  const comOResto = (href, resto) => (resto ? href.split('#')[0] + resto : href);
  $$('.linguas a[href]').forEach((a) => a.setAttribute('href', comOResto(a.getAttribute('href'), location.search + location.hash)));
  // o seletor das línguas: escolher uma língua guarda-a, em todas as páginas
  $$('.linguas a[hreflang]').forEach((a) => a.addEventListener('click', () => guardarLingua(a.getAttribute('hreflang').toLowerCase().split('-')[0])));
  /* O «EN ⌄» é um <details>: abre e fecha sozinho. Aqui só se fecha: o Escape fecha-o e devolve o foco ao botão; um toque
     ou clique fora (pointerdown: o Safari do iPhone não leva ao documento o click num sítio sem nada clicável), ou o foco
     que passa para outro sítio da página, também. O foco que vai para lado nenhum (relatedTarget null) não o fecha: o
     Safari não dá o foco à ligação clicada, e fechado ali o clique na língua perdia-se. */
  const escolhaDeLingua = $('.linguas details');
  if (escolhaDeLingua) {
    const fecharLinguas = (foco = false) => {
      if (!escolhaDeLingua.open) return;
      escolhaDeLingua.open = false;
      if (foco) $('summary', escolhaDeLingua).focus();
    };
    escolhaDeLingua.addEventListener('keydown', (e) => { if (e.key === 'Escape' && escolhaDeLingua.open) { e.stopPropagation(); fecharLinguas(true); } });
    document.addEventListener('pointerdown', (e) => { if (!escolhaDeLingua.contains(e.target)) fecharLinguas(); });
    escolhaDeLingua.addEventListener('focusout', (e) => { if (e.relatedTarget && !escolhaDeLingua.contains(e.relatedTarget)) fecharLinguas(); });
    // ao voltar atrás (bfcache), a página volta com ele fechado
    addEventListener('pageshow', (e) => { if (e.persisted) fecharLinguas(); });
  }
  if (LINGUA === 'pt') {
    const sugerida = linguaSugerida(navigator.languages?.length ? navigator.languages : [navigator.language]);
    const destino = sugerida && $(`.linguas a[hreflang="${sugerida}"]`);
    if (sugerida && destino && !linguaGuardada()) {
      const b = BARRA[sugerida];
      const barra = document.createElement('div');
      barra.className = 'barra-lingua';
      barra.setAttribute('role', 'region');
      barra.setAttribute('aria-label', b.rotulo);
      barra.lang = sugerida;
      barra.innerHTML = `<p class="contentor">${esc(b.aviso)} <a href="${esc(destino.getAttribute('href'))}" hreflang="${sugerida}" lang="${sugerida}" data-lingua-escolher="${sugerida}">${esc(b.nome)}</a> / <button type="button" lang="pt" data-lingua-escolher="pt">${esc(b.pt)}</button></p>`;
      const saltar = $('body > .saltar');
      if (saltar) saltar.after(barra); else document.body.prepend(barra);
      barra.addEventListener('click', (e) => {
        const o = e.target.closest('[data-lingua-escolher]');
        if (!o) return;
        guardarLingua(o.dataset.linguaEscolher);
        if (o.tagName === 'BUTTON') barra.remove();  // o «Português»: fica nesta página e a barra sai
      });
    }
  }
})();

/* ——— assinatura-r-digital 1.4.0: vem de ~/Websites/_ferramentas/assinatura-r-digital; atualiza-se com o instalar.mjs de lá ——— */
/* No iPhone, por trás da barra do Safari vê-se a página até ao fundo do ecrã; por baixo do fim dela, só a cor de fundo da página: a faixa parecia cortada.
   Ao chegar devagar, o fundo da página passa a ser o da faixa, e a cor de sempre fica por cima dele, numa imagem lisa: à vista não muda nada, e por baixo
   da faixa a cor segue. Mas o Safari mostra o fundo em tudo o que ainda não pintou, e mudá-lo obriga-o a pintar tudo: num impulso, o ecrã ficava escuro 0,1 s.
   Por isso, num impulso até ao fim, e com a página parada nele, a cor vem de uma tira fixa de 12 px, que o Safari estica até ao fundo do ecrã.
   Nos outros programas do iPhone, e com ele deitado, em que os lados também mostram o fundo, há só a tira, que entra quando a faixa a tapa. Por baixo da
   faixa vai mais um bocado da mesma cor, que só se vê no ressalto. Num rodapé em cartão não faz nada.
   Em todos os aparelhos, o <html> tem a classe assinatura-rd-rodape enquanto o rodapé está no ecrã, e assinatura-rd-vista enquanto está a faixa: com a
   primeira sai a barra de compra, com a segunda desviam-se os botões. O ponto e vírgula do princípio separa-o do que o site tiver antes. */
;(function () {
  var html = document.documentElement, body = document.body, faixa = document.querySelector('.assinatura-rd'), rodape, safari, tira, cauda, cimo, pagina = '', escrito, fechada = false, posta = false, dentro = false,
    suja = false, olhou = -1e3, prazo = 0, vez, desce = false, calmo = true, pressa = 0, sobe = 0, toques, andou, dedo, passos = [[0, 0]], seguidas = 0, impulso = 0, partida = 0, tocou = 0, entrada = 0, vem, calma;
  if (!faixa || !window.IntersectionObserver) return;
  rodape = faixa.closest('footer') || faixa;
  function diz(quem, classe) { new IntersectionObserver(function (es) { html.classList.toggle(classe, es[es.length - 1].isIntersecting); }).observe(quem); }
  diz(faixa, 'assinatura-rd-vista');
  if (!window.CSS || !CSS.supports('-webkit-touch-callout', 'none')) return diz(rodape, 'assinatura-rd-rodape'); // no iPhone é o ver() que a põe
  safari = /iPhone.+Version\/(2[6-9]|[3-9]\d)\./.test(navigator.userAgent); // o Safari com a barra por cima da página: desde o iOS 26
  // a cor de um elemento tal como se vê: o véu dele por cima do que tiver atrás
  function cor(e) {
    var soma = [0, 0, 0], falta = 1, c, n, k, i;
    for (; falta > .001; e = e && e.parentElement) {
      c = e === body && pagina || (e ? getComputedStyle(e).backgroundColor : 'rgb(255, 255, 255)');
      n = (c.match(/[\d.]+(?:e-?\d+)?/g) || []).map(Number); k = /^rgb/.test(c) ? 1 : /^color\(srgb /.test(c) ? 255 : 0;
      if (!k || n.length < 3) return '';
      if (n.length < 4) n[3] = 1;
      for (i = 0; i < 3; i++) soma[i] += n[i] * k * n[3] * falta;
      falta *= 1 - n[3];
    }
    return 'rgb(' + soma.map(Math.round).join(', ') + ')';
  }
  // o que está preso a uma altura do ecrã, de lado a lado: é a meio dela que o Safari lê
  function largo(e) { return e.offsetWidth >= innerWidth * .9; }
  function preso(e) { return largo(e) && /fixed|sticky/.test(getComputedStyle(e).position); }
  function presoEm(y) { for (var e = document.elementFromPoint(innerWidth / 2, y); e; e = e.parentElement) if (e !== tira && preso(e)) return e; }
  // A faixa da hora é ele que a pinta, com a cor do que estiver preso no cimo. Mas se essa cor for meio transparente, ou se houver desfoque, entra nela a do
  // fundo da página: enquanto essa for a da faixa, uma peça que não se vê, por cima do cabeçalho, dá-lhe a cor que lá estava. Por baixo de um menu aberto, não.
  // Num cabeçalho sem cor nenhuma ele não a pinta (vê-se a página a passar), e a peça não entra
  function doCimo() {
    var e = document.elementFromPoint(innerWidth / 2, 4), z = 'auto', turva, c, s;
    if (!presoEm(4)) e = [].find.call(document.querySelectorAll('header'), function (h) { var r = h.getBoundingClientRect(); return preso(h) && r.top < 4 && r.bottom > 4; }); // não se deixa tocar
    for (;; e = e.parentElement) {
      if (!e || e === body) return;
      s = getComputedStyle(e);
      if ((s.backdropFilter || s.webkitBackdropFilter || 'none') !== 'none') turva = true;
      else if (!c && largo(e) && !/, 0\)$/.test(s.backgroundColor)) c = e;
      if ((turva || c) && preso(e)) break;
    }
    if (!turva && /^rgb\(/.test(getComputedStyle(c).backgroundColor)) return;
    cimo.style.backgroundColor = cor(turva ? body : c);
    for (; e; e = e.parentElement) if ((s = getComputedStyle(e).zIndex) !== 'auto') z = s;
    cimo.style.zIndex = z; cimo.style.display = 'block';
  }
  // Por baixo do fim da página o Safari mostra a cor do <body> por cima da do <html>, e às imagens não liga: por isso a cor de sempre passa a imagem, no
  // <html>, que fica atrás de tudo
  function fundo(c) {
    var i = getComputedStyle(html).backgroundImage, d = c && cor(body), h = html.style, b = body.style;
    if (!c === !pagina || c && !d) return;
    cimo.style.display = 'none';
    if (c) { doCimo(); escrito = [h.backgroundColor, h.backgroundImage, b.backgroundColor]; }
    pagina = d;
    h.backgroundColor = c || escrito[0]; b.backgroundColor = c ? 'transparent' : escrito[2];
    h.backgroundImage = c ? (i === 'none' ? '' : i + ', ') + 'linear-gradient(' + d + ', ' + d + ')' : escrito[1];
  }
  // A tira entra na página e sai dela (display), e não só da vista: o Safari só torna a ler o que está fixo na borda de baixo quando uma peça fixa entra ou sai
  function por(c) {
    tira.style.display = 'none';
    if (!c) return;
    tira.getBoundingClientRect(); tira.style.backgroundColor = c; tira.style.display = 'block';
  }
  function presa() { return !!presoEm(innerHeight - 4); }
  // Uma barra de compra ou um aviso que saem a deslizar continuam a existir, e o Safari guardava a cor deles por trás da barra dele. Com o sítio livre, e fora
  // do ressalto (onde não lê), a tira entra um instante com a cor do que lá está a passar e sai: ele larga a cor, e torna a ver-se a página. Se ela for a
  // caminho do fim num impulso, espera: a tira vai entrar para ficar, e faz o mesmo
  function larga() {
    cancelAnimationFrame(vez); if (!posta) por(''); prazo = performance.now() + 2000;
    vez = requestAnimationFrame(function tenta() {
      if (!dentro || posta) return;
      if (presa() || pressa > 4 && entrada < 1 / 0 || scrollY > html.scrollHeight - innerHeight + .5) { if (performance.now() < prazo) vez = requestAnimationFrame(tenta); return; }
      por(cor([faixa, rodape].filter(function (e) { return e.getBoundingClientRect().top < innerHeight + 30; })[0] || body));
      vez = requestAnimationFrame(function () { if (posta) return; por(''); suja = presa(); if (suja) vez = requestAnimationFrame(tenta); });
    });
  }
  // De pé, no Safari, de onde vem a cor: 1 do fundo da página, 2 da tira, 0 de lado nenhum. Até 4 px por ms é o fundo, que só muda com o rodapé a entrar (ou
  // um pouco antes, se ele for baixo): o que aparece por pintar enquanto o Safari pinta tudo outra vez já é o rodapé, e não a página clara
  function sitio(falta, vista, ressalta) {
    var ja = posta ? 2 : pagina ? 1 : 0, livre = scrollY > 0 || !scrollY && (calmo || desce); // em cima, ao puxar a página para baixo, também se vê o fundo
    if (ressalta) return ja || 1; // aqui o Safari não lê a tira: não se troca nada
    if (calmo) return falta > 160 ? 0 : falta > 1 && livre ? 1 : 2;
    if (desce) return ja || (pressa > 4 ? performance.now() > entrada ? 2 : 0 : vista || falta < pressa * 150 + 130 ? 1 : 0);
    // a subir devagar, já é o fundo; num impulso, é a tira até o fim da página sair de trás da barra
    return !ja || falta > 160 ? 0 : livre && sobe < (posta ? .5 : 2) ? 1 : falta < 120 ? 2 : 0;
  }
  function ver() {
    var f = faixa.getBoundingClientRect(), topo = rodape.getBoundingClientRect().top, alto = html.scrollHeight, dePe = safari && innerHeight > innerWidth, t = performance.now(), tapada = f.top <= innerHeight - 11.5, c,
      fecha = f.bottom + scrollY >= alto - 1 && f.width >= html.clientWidth - 1, // a faixa tem de fechar a página, de lado a lado
      lugar = !fecha ? 0 : dePe ? sitio(f.bottom - innerHeight, topo - pressa * 40 < innerHeight, scrollY > alto - innerHeight + .5) : tapada ? 2 : 0, quer = lugar > 1,
      entra = dePe && quer || topo - pressa * 120 < innerHeight && (dentro || !dePe || pressa <= 4 || entrada === 1 / 0); // com a tira a caminho, é quando ela entrar
    if (safari && !suja && (entra !== dentro || t - olhou > 250)) { olhou = t; suja = presa(); }
    if (entra !== dentro) { // já, e não quando o observador avisar: a barra de compra tem de largar o sítio antes de o Safari ler
      html.classList.toggle('assinatura-rd-rodape', dentro = entra);
      if (suja && entra) larga();
    }
    c = fecha ? cor(faixa) : '';
    fundo(lugar === 1 ? c : '');
    if (fecha !== fechada || quer !== posta) { cauda.style.color = c; cauda.style.display = c ? 'block' : 'none'; } // a cauda está sempre posta: a meio de um impulso, o Safari já não a mostrava a tempo
    fechada = fecha;
    if (quer === posta) return;
    posta = quer; por(quer ? c : '');
    if (safari && !quer) { suja = presa(); if (suja && dentro) larga(); }
  }
  function peca(nome, onde) { var e = document.createElement('i'); e.className = 'assinatura-rd__' + nome; e.setAttribute('aria-hidden', 'true'); e.style.display = 'none'; return onde.appendChild(e); }
  tira = peca('tira', faixa); cauda = peca('cauda', faixa); cimo = peca('cimo', body);
  new IntersectionObserver(ver, { threshold: [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1] }).observe(rodape);
  addEventListener('resize', ver);
  // Num impulso forte, o Safari só diz por onde vai a página de 100 em 100 ms, ou menos vezes ainda: a primeira notícia já vinha do fim. Por isso conta-se com a
  // pressa e faz-se a conta às horas: um impulso a tantos px por ms ainda anda 499 vezes isso, sempre a abrandar. A tira entra com o rodapé, mas nunca mais de
  // 0,2 s nem menos de 0,11 s antes de a página chegar ao fim. Se afinal ela parar antes, volta tudo atrás; acabado de largar o dedo espera-se mais, que com o
  // telemóvel ocupado ela pode demorar a mexer-se
  function corre(v, largou) {
    var t = performance.now(), x, fim;
    function hora(d) { return d <= 0 ? t : d < x ? t + Math.log(x / (x - d)) * 499 : 1 / 0; } // a que horas já terá andado d px
    calmo = false; pressa = Math.max(0, Math.min(v, 12)); sobe = Math.max(0, -v); x = pressa * 499; fim = hora(faixa.getBoundingClientRect().bottom - innerHeight);
    entrada = Math.max(fim - 200, Math.min(fim - 110, hora(rodape.getBoundingClientRect().top - innerHeight)));
    ver(); clearTimeout(vem); clearTimeout(calma);
    if (entrada > t && entrada < t + 300) vem = setTimeout(ver, entrada - t + 5); // mais do que isto sem notícias é a página que ainda não arrancou
    calma = setTimeout(function () { clearTimeout(vem); calmo = true; pressa = sobe = 0; ver(); }, Math.abs(v) > 1 ? largou ? 1000 : 400 : 200);
  }
  // Sem dedo há pouco tempo, é a própria página que anda: ao deslizar, com um link do menu, avisa a cada desenho; um salto de uma vez só não tem pressa.
  // A pressa mede-se em 60 ms, ou na última notícia se vier de mais longe: entre duas seguidas, um atraso do telemóvel fazia-a parecer metade, ou o dobro.
  // Depois de um impulso do dedo há uma conta mais segura, que não depende das horas: por cada 499 px andados perdeu 1 px por ms. Vale a maior das duas
  addEventListener('scroll', function () {
    var t = performance.now(), u = passos[passos.length - 1], d = scrollY - u[1], w = impulso - (scrollY - partida) / 499, a, v;
    passos = passos.filter(function (x) { return x === u || t - x[0] < 60 && (u[1] - x[1]) * d > 0; }).concat([[t, scrollY]]);
    a = passos[0]; v = (scrollY - a[1]) / Math.max(16, Math.min(t - a[0], calmo ? 100 : 400)); // parada, não se sabe quando arrancou
    if (d && !toques && u[1] >= 0 && u[1] <= html.scrollHeight - innerHeight) desce = d > 0; // o regresso de um ressalto não conta
    if (!toques && t - Math.max(u[0], tocou) > 1500) dedo = false;
    seguidas = t - u[0] < 40 ? seguidas + 1 : 0;
    if (d && (dedo || seguidas > 1)) corre(w * impulso > 0 && w / v > 1 ? w : v); else ver();
  }, { passive: true });
  if (safari) ['touchstart', 'touchmove', 'touchend', 'touchcancel'].forEach(function (nome, i) {
    addEventListener(nome, function (e) {
      var y = i < 2 ? e.touches[0].clientY : 0, d, a; // o clientY, que é a posição do dedo no ecrã: o pageY e o screenY andam com a página
      if (i < 1) { toques = []; andou = false; dedo = true; impulso = 0; }
      if (i < 2) {
        toques = (toques || []).concat([[e.timeStamp, y]]).slice(-6); d = toques[0][1] - y;
        if (Math.abs(d) <= 10) return; // um dedo a tremer
        andou = true; desce = d > 0;
      }
      a = (toques || []).filter(function (x) { return e.timeStamp - x[0] < 100; }); if (i > 1) toques = null; tocou = performance.now(); partida = scrollY;
      dedo = i < 2 || i < 3 && andou; // um toque num link não é impulso: o salto que se segue é da própria página
      impulso = dedo && a[1] ? (a[0][1] - a[a.length - 1][1]) / Math.max(16, e.timeStamp - a[0][0]) : 0;
      if (andou) corre(impulso, i > 1);
    }, { passive: true });
  });
  // acabou de sair o que estava fixo por cima: o Safari tem de tornar a ler
  addEventListener('transitionend', function (e) {
    var q = e.target;
    if (q.nodeType !== 1 || getComputedStyle(q).position !== 'fixed') return;
    if (posta) por(cor(faixa));
    else if (safari && q.offsetWidth >= innerWidth * .9 && q.getBoundingClientRect().top > innerHeight / 2) { suja = true; larga(); }
  });
})();
/* ——— fim da assinatura-r-digital ——— */
