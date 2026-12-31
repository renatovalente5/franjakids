// Gera o site em _site/:  node src/build.mjs [--base=/franjakids] [--site=https://…] [--producao] [--api=https://…]
// (ou as variáveis BASE, SITE_URL, PRODUCAO=1 e API_URL). Antes: python3 scripts/imagens.py (as fotografias).
//
// O conteúdo é o que o painel edita (content/ e media/fotos/) e as regras são as de src/lib/regras.mjs:
// um problema que «bloqueia» pára a publicação (com as razões em anotações ::error, que o painel lê);
// um que «neutraliza» esconde só aquele produto; os avisos não param nada.
import { mkdirSync, rmSync, writeFileSync, cpSync, readFileSync, readdirSync, copyFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { procurarFrasesProibidas } from '../legal-comum/index.mjs';
import * as R from './lib/regras.mjs';
import { RAIZ, BASE, SITE_URL, PRODUCAO, lerTexto, absoluto, url, carregarFotos, FOTOS, fotoPequena } from './util.mjs';
import { pagina, SOBRE_NOS } from './layout.mjs';
import { VERIFICACOES, INDEXNOW } from './seo.mjs';
import { inicio, listas, seccoesComProdutos, produto, carrinho, finalizar, obrigado, procurar, sobre, naoEncontrada, feitaPorEncomenda, doCatalogo } from './paginas.mjs';
import { paginasDeTexto } from './textos.mjs';
import { LINGUAS, PREFIXO, HTML_LANG } from './i18n/frases.mjs';
import { criarContextoDeLingua } from './i18n/contexto.mjs';

/* --saida=.cache/<nome>: outra pasta, para um ensaio não mexer na _site. A pasta apaga-se antes de construir: por isso, só
   dentro da .cache. */
const saida = process.argv.find((a) => a.startsWith('--saida='))?.slice(8);
if (saida !== undefined && !/^\.cache\/[\w-]+$/.test(saida)) { console.error('--saida só aceita uma pasta dentro da .cache (--saida=.cache/ensaio)'); process.exit(2); }
const SAIDA = `${RAIZ}${saida || '_site'}/`;
/* O Worker das encomendas (docs/ENCOMENDAS.md). Sem ele (a pré-visualização, enquanto o Worker não está no
   ar), o finalizar confere tudo e acaba no aviso «Quase a abrir», sem enviar nada. Quando estiver:
   --api=https://franjakids-encomendas.renato-lima-valente-dcb.workers.dev */
const API = (process.argv.find((a) => a.startsWith('--api='))?.slice(6) ?? process.env.API_URL ?? '').replace(/\/$/, '');

// ── O conteúdo, tal e qual está nos ficheiros ──
const jsons = (pasta) => readdirSync(RAIZ + pasta).filter((f) => f.endsWith('.json')).sort();
const dados = {
  loja: lerTexto(R.FICHEIROS.loja),
  catalogo: lerTexto(R.FICHEIROS.catalogo),
  fotos: lerTexto(R.FICHEIROS.fotos),
  artigos: Object.fromEntries(jsons(R.PASTAS.artigos).map((f) => [f.slice(0, -5), lerTexto(`${R.PASTAS.artigos}/${f}`)])),
  ficheirosFotos: readdirSync(RAIZ + R.PASTAS.fotos).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4)),
};

// ── As regras ──
// No GitHub Actions, cada problema que conta vai também como anotação: é o que o painel lê para dizer
// porque é que a publicação parou (o título é o ecrã onde se corrige).
const NO_CI = process.env.GITHUB_ACTIONS === 'true';
const dadosDe = (t) => String(t).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const anotar = (nivel, p) => { if (NO_CI) console.log(`::${nivel} title=${dadosDe(p.ecra || 'Site').replace(/:/g, '%3A').replace(/,/g, '%2C')}::${dadosDe(p.mensagem)}`); };
const problemas = R.problemas(dados, { producao: PRODUCAO });
const bloqueia = problemas.filter((p) => p.classe === 'bloqueia');
for (const p of bloqueia.slice(0, 10)) anotar('error', p);
for (const p of problemas.filter((p) => p.classe === 'neutraliza' || (p.classe === 'avisa' && !p.lembrete)).slice(0, 10)) anotar('warning', p);
if (bloqueia.length) {
  console.error(`A publicação parou (${bloqueia.length}):\n- ${bloqueia.map((p) => `${p.ecra}: ${p.mensagem}`).join('\n- ')}`);
  process.exit(1);
}

const loja = JSON.parse(dados.loja);
const catalogo = JSON.parse(dados.catalogo);
const cat = R.catalogoDe(catalogo);
const indiceFotos = JSON.parse(dados.fotos);
carregarFotos(indiceFotos);
const { artigos, efeitos } = R.neutralizar(dados, problemas);
for (const e of efeitos) console.warn(`aviso: ${e.nome} fica ${R.descreverEfeitos(e)}`);

/* Os produtos no site (pela «ordem», e depois pelo nome), cada um com o que as páginas precisam. As categorias
   (as chaves «<secção>/<item>» que existem, a 1.ª é a principal): sem nenhuma, as regras já o esconderam. */
const produtos = Object.entries(artigos)
  .filter(([, a]) => R.noSite(a) && R.categoriasDe(a, cat).length)
  .map(([slug, a]) => {
    const categorias = R.categoriasDe(a, cat);
    const tamanhos = R.tamanhosDe(a, cat);
    /* O stock: os tamanhos esgotados no produto e os esgotados no conjunto (em todos os produtos que o usam; 9 dez
       2026). Ficam também nos `tamanhosEsgotados` do produto, para as contas que o leem (R.precoMinimo: o «desde»). */
    const tamanhosEsgotados = R.tamanhosEsgotadosDe(a, tamanhos, cat);
    return {
      ...a, slug, tamanhosEsgotados,
      detalhes: Array.isArray(a.detalhes) ? a.detalhes.filter((d) => typeof d === 'string' && d.trim()) : [],
      _categorias: categorias,
      _seccao: R.seccaoDaChave(categorias[0]),
      _nomeCategoria: cat.nomes[categorias[0]],
      _tamanhos: tamanhos,
      _supTam: R.suplementosTamanhoDe(a, tamanhos),
      _cores: R.coresDe(a),
      _opcoes: R.opcoesDe(a),
      _pers: R.personalizacaoDe(a),
      _tamanhosEsgotados: tamanhosEsgotados,
      _esgotado: R.esgotadoDe(a, cat),
      _ordem: Number.isInteger(a.ordem) ? a.ordem : R.POR_OMISSAO.ordem,
    };
  })
  .sort((a, b) => a._ordem - b._ordem || a.nome.localeCompare(b.nome, 'pt'));
for (const p of produtos) p._porEncomenda = feitaPorEncomenda(p);
for (const p of produtos) for (const f of p.fotos) if (!FOTOS[f]) { console.error(`falta a versão web de «${f}»: correr python3 scripts/imagens.py`); process.exit(1); }

const seccoes = seccoesComProdutos(cat, produtos);
/* Cada página gera-se uma vez por língua (as funções de página recebem `L` e devolvem o `caminho` sem prefixo;
   o ficheiro vai para PREFIXO[língua] + caminho). */
const paginasDaLingua = (L) => {
  const ctx = { loja, catalogo, cat, produtos, seccoes, api: API, L };
  /* O menu principal: as secções com produtos (cada uma com as suas categorias com produtos), com os nomes na língua
     da página, e o «Sobre Nós». */
  const menu = [...seccoes.map((s) => ({ id: s.id, nome: doCatalogo(L, catalogo, s.id, 'nome', s.nome), href: s.href, itens: s.itens.map((i) => ({ nome: doCatalogo(L, catalogo, i.chave, 'nome', i.nome), href: i.href })) })), SOBRE_NOS];
  return [
    inicio(ctx),
    ...listas(ctx),
    ...produtos.map((p) => produto(ctx, p)),
    carrinho(ctx),
    finalizar({ ...ctx, termosUrl: '/termos/' }),
    obrigado(ctx),
    procurar(ctx),
    sobre(ctx),
    ...paginasDeTexto(loja, L),
    naoEncontrada(ctx),
  ].map((pg) => ({ ...pg, L, menu, destino: PREFIXO[L.lingua] + pg.caminho }));
};
const porLingua = Object.fromEntries(LINGUAS.map((l) => [l, paginasDaLingua(criarContextoDeLingua(l))]));
const lista = LINGUAS.flatMap((l) => porLingua[l]);

const versaoDe = (...f) => f.reduce((h, x) => h.update(readFileSync(RAIZ + 'assets/' + x)), createHash('sha1')).digest('hex').slice(0, 8);
const versao = versaoDe('css/site.css', 'js/site.js'), versaoIcone = versaoDe('marca/icone-32.png', 'marca/icone-180.png');
rmSync(SAIDA, { recursive: true, force: true });
mkdirSync(SAIDA, { recursive: true });
const html = {};
const erros = [];
for (const pg of lista) {
  const ficheiro = pg.destino.endsWith('.html') ? pg.destino : pg.destino + 'index.html';
  html[ficheiro] = pagina({ loja, versao, versaoIcone, api: API, ...pg });
  mkdirSync(SAIDA + ficheiro.slice(0, ficheiro.lastIndexOf('/')), { recursive: true });
  writeFileSync(SAIDA + ficheiro, html[ficheiro]);
}

// Ligações internas: cada página tem de existir, e nenhuma ligação leva «?» (as secções e as categorias são
// páginas: um filtro com «?» o Google não lê, e já não há nenhum).
const caminhos = new Set(lista.map((p) => p.destino));
if (caminhos.size !== lista.length) erros.push('há duas páginas com o mesmo endereço: ' + lista.map((p) => p.destino).filter((c, i, t) => t.indexOf(c) !== i).join(', '));
for (const [f, h] of Object.entries(html)) {
  for (const [, alvo] of h.matchAll(/href="([^"]+)"/g)) {
    if (!alvo.startsWith(BASE + '/') || alvo.startsWith(BASE + '/assets/')) continue;
    const resto = alvo.slice(BASE.length);
    const caminho = resto.split(/[?#]/)[0];
    if (!caminhos.has(caminho)) erros.push(`${f}: ligação para uma página que não existe: ${caminho}`);
    if (resto.includes('?')) erros.push(`${f}: ligação com «?»: ${resto}`);
  }
  for (const r of procurarFrasesProibidas(h.replace(/<[^>]+>/g, ' '))) erros.push(`${f}: frase proibida «${r.frase}»`);
}
if (erros.length) {
  console.error('A construção parou:\n- ' + erros.join('\n- '));
  process.exit(1);
}

// ── Recursos ──
for (const d of ['fontes', 'marca', 'css', 'js']) cpSync(RAIZ + 'assets/' + d, SAIDA + 'assets/' + d, { recursive: true });
// as fotografias: só as versões das que existem (e as duas que o painel mostra)
mkdirSync(SAIDA + 'assets/img', { recursive: true });
const manifesto = JSON.parse(readFileSync(RAIZ + '.cache/imagens/manifesto.json', 'utf8')).fotos;
for (const [nome, f] of Object.entries(manifesto)) {
  const ficheiros = [...f.larguras.flatMap((w) => f.formatos.map((fmt) => `${nome}-${f.resumo}-${w}.${fmt}`)), `${nome}-${f.resumo}-${f.jpg}.jpg`, ...f.painel];
  for (const x of ficheiros) copyFileSync(RAIZ + '.cache/imagens/' + x, SAIDA + 'assets/img/' + x);
}

/* O CATÁLOGO PUBLICADO (assets/catalogo.json): o que o carrinho usa para recalcular os preços e o que
   o Worker das encomendas lê para refazer as contas (docs/ENCOMENDAS.md, §2). Só os produtos que se
   compram (publicados e com preço). Cada entrada tem a forma que R.conferirEscolha() espera. */
// uma zona sem portes é sob consulta: aparece no finalizar, mas não se encomenda (o Worker recusa-a)
const zonas = loja.entrega.zonas.map((z) => ({ id: z.id, nome: z.nome, portes: R.zonaSobConsulta(z) ? null : z.portes, morada: R.zonaComMorada(z.id), ...(R.zonaSobConsulta(z) ? { sobConsulta: true } : {}) }));
const paraCarrinho = {
  // 3 (20 nov 2026): as `categorias` de cada produto, os `suplementosTamanho` e as zonas sob consulta (o Worker
  // das encomendas, catalogo.js, VERSAO_CATALOGO, só lê a sua)
  v: 3,
  modo: loja.pagamentos?.modo === 'online' ? 'online' : 'encomenda',
  api: API,
  zonas,
  gratisAPartirDe: typeof loja.entrega.gratisAPartirDe === 'number' ? loja.entrega.gratisAPartirDe : null,
  termos: absoluto('/termos/'),
  obrigado: absoluto('/obrigado/'),
  finalizar: absoluto('/finalizar/'),
  // os nomes das secções e das categorias («bebe», «bebe/outros»): a frase de um cupão «só em Bodies» (o Worker
  // das encomendas, cupoes.js)
  categorias: cat.nomes,
  produtos: Object.fromEntries(produtos.filter(R.compravel).map((p) => [p.slug, {
    nome: p.nome, url: url(`/produtos/${p.slug}/`), foto: fotoPequena(p.fotos[0]), preco: p.preco, categorias: p._categorias,
    tamanhos: p._tamanhos, cores: p._cores, opcoes: p._opcoes, personalizacao: p._pers,
    // o acréscimo de cada tamanho (R.conferirEscolha soma-o; só os tamanhos com acréscimo)
    ...(Object.keys(p._supTam).length ? { suplementosTamanho: p._supTam } : {}),
    // o stock (R.esgotadoDe): o carrinho tira e o Worker recusa o que estiver esgotado
    ...(p._tamanhosEsgotados.length ? { tamanhosEsgotados: p._tamanhosEsgotados } : {}),
    ...(p._esgotado ? { esgotado: true } : {}),
  }])),
};
writeFileSync(SAIDA + 'assets/catalogo.json', JSON.stringify(paraCarrinho));
/* AS TRADUÇÕES PARA O CARRINHO (assets/catalogo.en.json e catalogo.fr.json): o site.js mostra o carrinho, o finalizar
   e a página «Obrigado» na língua da página, mas o que guarda (e manda ao Worker) fica em português. Cada ficheiro leva
   as frases do site.js (as que ele chama com T('…'), o texto entre plicas), e, por produto, o nome, a ligação (com o
   prefixo da língua), as escolhas (grupos e valores), a personalização, as cores e os tamanhos; e os nomes das zonas.
   O Worker das encomendas lê-os para traduzir as linhas do pedido. No grupo «Língua da frase» só o nome se traduz. */
const frasesDoSite = [...readFileSync(RAIZ + 'assets/js/site.js', 'utf8').matchAll(/\bT\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
for (const lingua of LINGUAS.filter((l) => l !== 'pt')) {
  const L = criarContextoDeLingua(lingua);
  const traduzido = {
    v: 1,
    lingua,
    frases: Object.fromEntries([...new Set(frasesDoSite)].map((f) => [f, L.t(f)])),
    produtos: Object.fromEntries(produtos.filter(R.compravel).map((p) => [p.slug, {
      nome: L.c(p, 'nome', p.nome),
      url: L.url(`/produtos/${p.slug}/`),
      opcoes: Object.fromEntries(p._opcoes.map((g) => [g.nome, g.nome === R.GRUPO_LINGUA_DA_FRASE
        ? { nome: L.t(g.nome), valores: {} }
        : { nome: L.c(p, `opcoes.${g.nome}`, g.nome), valores: Object.fromEntries(g.valores.map((x) => [x.nome, L.c(p, `opcoes.${g.nome}.${x.nome}`, x.nome)])) }])),
      personalizacao: p._pers ? {
        rotulo: L.c(p, 'personalizacao.rotulo', p._pers.rotulo),
        pista: p._pers.pista ? L.c(p, 'personalizacao.pista', p._pers.pista) : '',
        opcional: p._pers.opcional ? L.c(p, 'personalizacao.opcional', p._pers.opcional) : '',
      } : null,
      cores: Object.fromEntries(p._cores.map((c) => [c.nome, L.c(catalogo, `cores.${c.nome}`, c.nome)])),
      tamanhos: Object.fromEntries(p._tamanhos.map((t) => [t, L.c(catalogo, `tamanhos.${p.tamanhos}.${t}`, t)])),
    }])),
    zonas: Object.fromEntries(loja.entrega.zonas.map((z) => [z.id, L.c(loja, `entrega.${z.id}.nome`, z.nome)])),
  };
  writeFileSync(SAIDA + `assets/catalogo.${lingua}.json`, JSON.stringify(traduzido));
}
/* O robots.txt deixa sempre ler: na pré-visualização, o que a fecha é o noindex de cada página. Um «Disallow: /»
   escondia o noindex ao Google, e um endereço que ele encontrasse noutro sítio podia aparecer nos resultados sem
   conteúdo («Indexada, embora bloqueada pelo robots.txt»). Em produção, também diz onde está o sitemap. */
writeFileSync(SAIDA + 'robots.txt', PRODUCAO ? `User-agent: *\nAllow: /\nSitemap: ${absoluto('/sitemap.xml')}\n` : 'User-agent: *\nAllow: /\n');
/* O SITEMAP: só as páginas que entram no Google (as de `indexar: false` ficam fora, e levam noindex), cada uma com
   a data do último commit que mudou o que ela mostra (memória sitemap-lastmod-e-indexnow): o código das páginas
   (src/), o rodapé legal (legal-comum/), os dados da loja e o catálogo, que entram em todas, e os produtos e as
   fotografias que ESTA página mostra (`fontes`, com o content/fotos.json, onde estão as descrições delas). A data do build mentia («mudou
   hoje» a cada publicação). Sem a história do git (uma cópia sem .git, como a do ensaio do painel, ou um checkout
   raso: o CI faz o seu com fetch-depth: 0), não há data, em vez de uma data falsa. */
const COMUNS = ['src', 'legal-comum', R.FICHEIROS.loja, R.FICHEIROS.catalogo];
const comGit = (() => {
  try { return execFileSync('git', ['rev-parse', '--is-shallow-repository'], { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() === 'false'; } catch { return false; }
})();
const dataDe = (fontes) => {
  if (!comGit) return null;
  try { return execFileSync('git', ['log', '-1', '--format=%cI', '--', ...COMUNS, ...fontes], { cwd: RAIZ, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() || null; } catch { return null; }
};
if (!comGit) console.warn('aviso: sem a história do git, o sitemap vai sem <lastmod>');
/* Cada página aparece uma vez por língua, com as três ligações recíprocas (hreflang) e o x-default (o português); o
   <lastmod> é o da página em português (o mesmo conteúdo, o mesmo código). Quem tem noindex em português tem-no nas
   três: as páginas são as mesmas. */
const noSitemap = porLingua.pt.filter((p) => p.indexar !== false && !p.caminho.endsWith('.html'));
const alternativas = (p) => [...LINGUAS.map((l) => `<xhtml:link rel="alternate" hreflang="${HTML_LANG[l]}" href="${absoluto(PREFIXO[l] + p.caminho)}"/>`), `<xhtml:link rel="alternate" hreflang="x-default" href="${absoluto(p.caminho)}"/>`].join('');
const entradas = noSitemap.flatMap((p) => { const d = dataDe(p.fontes || []); return LINGUAS.map((l) => `<url><loc>${absoluto(PREFIXO[l] + p.caminho)}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}${alternativas(p)}</url>`); });
writeFileSync(SAIDA + 'sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entradas.join('\n')}\n</urlset>\n`);
/* O favicon.ico na raiz: os browsers e os leitores de feeds pedem-no mesmo com o <link rel="icon">, e era um 404.
   (O .nojekyll do GitHub Pages já não se escreve: o site é servido pela Cloudflare, onde ele aparecia como ficheiro.) */
copyFileSync(RAIZ + 'assets/marca/favicon.ico', SAIDA + 'favicon.ico');
/* A posse do site no Bing Webmaster Tools por ficheiro (10 nov 2026): com a meta-etiqueta, o Bing dizia «Body tag
   not found» à página inicial com noindex. O conteúdo é o código da conta (o mesmo da meta, em seo.mjs). */
writeFileSync(SAIDA + `${INDEXNOW}.txt`, INDEXNOW); // a chave do IndexNow (seo.mjs)
writeFileSync(SAIDA + 'BingSiteAuth.xml', `<?xml version="1.0"?>\n<users>\n\t<user>${VERIFICACOES['msvalidate.01']}</user>\n</users>`);

const lembretes = problemas.filter((p) => p.lembrete).length;
console.log(`${lista.length} páginas em _site/ (${produtos.length} produtos, ${Object.keys(paraCarrinho.produtos).length} à venda, ${efeitos.length} escondidos, ${lembretes} lembretes) · BASE «${BASE}» · ${SITE_URL} · ${PRODUCAO ? 'produção' : 'pré-visualização (noindex)'} · modo ${paraCarrinho.modo}`);
