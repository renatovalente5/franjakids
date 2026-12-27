// As páginas do site. Cada função devolve { caminho, titulo, descricao, corpo, imagem?, jsonld?, tituloSeo?,
// indexar?, fontes? }: `tituloSeo` é o <title> (sem « · Franja Kids»), quando não é o `titulo`; `indexar: false`
// põe a página fora do Google (noindex, follow, e fora do sitemap); `fontes` são os ficheiros do conteúdo que
// a página mostra, para a data do sitemap (build.mjs).
// ctx = { loja, catalogo, cat (R.catalogoDe), produtos (os do site, já pela ordem), seccoes (seccoesComProdutos), api,
//         L (a língua da página: src/i18n/contexto.mjs) }
//
// AS TRÊS LÍNGUAS: as frases do código passam por L.t (o português é a chave: src/i18n/en.mjs e fr.mjs; sempre com o
// texto entre plicas, que o testar.mjs procura nos dicionários), e o conteúdo da loja por L.c, com as chaves de baixo.
// O que se guarda e se envia (os valores do carrinho, os data-*, os value dos campos) fica em português: é o que o
// Worker confere. Os títulos e as descrições para o Google e o JSON-LD (seo.mjs) ainda saem em português.
import { BOTAO_ENCOMENDA, avisoDe, avisosPeloNome } from '../legal-comum/index.mjs';
import * as R from './lib/regras.mjs';
import { emPortugues } from './i18n/contexto.mjs';
import { traducaoDe } from './i18n/conteudo.mjs';
import { esc, euro, euroRedondo, foto, icone, FOTOS } from './util.mjs';
import { seccaoSeo, TITULOS, resumir, descricaoDoProduto, tituloDoProduto, ldSite, ldLoja, ldMigalhas, ldProduto } from './seo.mjs';

const zonaMao = (loja) => loja.entrega.zonas.find((z) => z.id === 'mao' && !R.zonaSobConsulta(z));
const online = (loja) => loja.pagamentos?.modo === 'online';
export const mensagemInstagram = (loja) => `https://ig.me/m/${loja.instagram}`;
/* O coração dos textos da loja («Fala connosco no Instagram ♡»): à vista, mas o leitor de ecrã não o lê. */
export const coracao = (html) => html.replace(/\s*♡/g, ' <span class="coracao" aria-hidden="true">♡</span>');

/* O CONTEÚDO NA LÍNGUA DA PÁGINA: L.c(objecto, chave, português) dá a tradução que vale (a do português de hoje), ou o
   português. As chaves (as mesmas do catálogo de cada língua e dos scripts das traduções):
   - produto: nome, resumo, frase (o significado), detalhes.<n> (n: a posição entre os detalhes com texto),
     personalizacao.rotulo|pista|opcional, opcoes.<grupo> e opcoes.<grupo>.<valor> (os nomes em português);
   - catálogo: seccoes.<secção>.nome|frase, seccoes.<secção>.<categoria>.nome|frase, tamanhos.<conjunto>.<valor>,
     cores.<nome>;
   - loja: slogan, producao, preparacao, entrega.prazoContinente, entrega.<zona>.nome;
   - fotografia (content/fotos.json): alt (util.mjs, foto()). */
/** O nome ou a frase (`campo`) de uma secção ('bebe') ou de uma categoria ('bebe/outros'), na língua da página. */
export const doCatalogo = (L, catalogo, k, campo, pt) => L.c(catalogo, `seccoes.${k.replace('/', '.')}.${campo}`, pt);
/* O que se escolhe num produto, na língua da página. A «Língua da frase» é do código (L.t), e os valores dela são o
   nome de cada língua na própria língua: não se traduzem. */
const escolhasDe = ({ L, catalogo }, p) => ({
  tamanho: (t) => L.c(catalogo, `tamanhos.${p.tamanhos}.${t}`, t),
  cor: (c) => L.c(catalogo, `cores.${c}`, c),
  grupo: (g) => (g === R.GRUPO_LINGUA_DA_FRASE ? L.t(R.GRUPO_LINGUA_DA_FRASE) : L.c(p, `opcoes.${g}`, g)),
  valor: (g, v) => (g === R.GRUPO_LINGUA_DA_FRASE ? v : L.c(p, `opcoes.${g}.${v}`, v)),
});
/* Uma frase que noutra língua muda com o sítio: «Finalizar a encomenda» é o botão do carrinho e o título do finalizar
   (em inglês, «Go to checkout» e «Checkout»). O dicionário guarda a do sítio como «<sítio>|<frase>»; sem ela, vale a
   da frase. */
const noSitio = (L, sitio, pt) => { const k = `${sitio}|${pt}`; const t = L.t(k); return t === k ? L.t(pt) : t; };

/* ── O MENU E AS LISTAS (o pedido da loja de 20 nov 2026; docs/MENU-E-CATEGORIAS.md) ──
   As secções do catálogo (Bebé, Personalizados…) e as suas categorias, só as que têm produtos: uma vazia não tem
   página nem entrada no menu. A página de uma secção junta os produtos de todas as suas categorias, sem repetir e
   pela ordem dos produtos. As listas entram no Google com MINIMO_INDEXAR produtos ou mais: uma lista de um produto
   só é quase a ficha dele. */
export const MINIMO_INDEXAR = 2;
/* As secções em que tudo é personalizado: os cartões delas não levam a etiqueta «Personalizável», e as peças delas
   (estampadas ou bordadas) fazem-se por encomenda. */
export const SECCOES_PERSONALIZADAS = new Set(['personalizados', 'crianca-e-familia']);
/* Uma peça feita por encomenda: com personalização, ou de uma secção personalizada. */
export const feitaPorEncomenda = (p) => Boolean(p._pers) || p._categorias.some((k) => SECCOES_PERSONALIZADAS.has(R.seccaoDaChave(k)));

/** [{ id, nome, frase, foto, href, produtos, itens: [{ id, nome, frase, foto, chave, href, produtos }] }] */
export function seccoesComProdutos(cat, produtos) {
  return cat.seccoes.map((s) => {
    const itens = s.itens.map((i) => {
      const chave = R.chaveDaCategoria(s.id, i.id);
      return { ...i, chave, href: `/${s.id}/${i.id}/`, produtos: produtos.filter((p) => p._categorias.includes(chave)) };
    }).filter((i) => i.produtos.length);
    return { ...s, href: `/${s.id}/`, itens, produtos: produtos.filter((p) => itens.some((i) => i.produtos.includes(p))) };
  }).filter((s) => s.itens.length);
}

/* Para onde vão o «Começar a personalizar» da capa, o «Ver tudo» e a página 404: os Personalizados, ou a primeira
   secção com produtos (a dona pode tirar uma secção, e a ligação não pode ficar a apontar para o vazio). */
export function destinoDaLoja(L, seccoes) {
  const p = seccoes.find((s) => s.id === 'personalizados');
  if (p) return { href: p.href, texto: L.t('Começar a personalizar'), ver: L.t('Ver os personalizados') };
  return { href: seccoes.length ? seccoes[0].href : '/procurar/', texto: L.t('Ver a loja'), ver: L.t('Ver a loja') };
}

/** Os ficheiros do conteúdo que mostram estes produtos (o JSON e a fotografia do cartão, ou todas). */
const fontesDe = (lista, todas = false) => [R.FICHEIROS.fotos, ...lista.flatMap((p) => [R.ficheiroDoArtigo(p.slug), ...(todas ? p.fotos : p.fotos.slice(0, 1)).map(R.ficheiroDaFoto)])];

/** As migalhas à vista: [[nome já em HTML, caminho], …]; a última é a página onde se está (sem ligação). */
const navMigalhas = (L, itens) => `<nav aria-label="${esc(L.t('Estás aqui'))}"><ol class="migalhas">${itens.map(([n, c], i) => (i < itens.length - 1 ? `<li><a href="${L.url(c)}">${n}</a></li>` : `<li aria-current="page">${n}</li>`)).join('')}</ol></nav>`;

/* Uma descrição para o Google tem de dizer alguma coisa (50 a 160 caracteres): uma frase curta, ou nenhuma, leva o
   resto. */
const descricaoDeLista = (L, frase, nome) => {
  const f = String(frase || '').trim();
  return resumir(f.length >= 50 ? f : `${f ? `${f.replace(/[.!?…]*$/, '.')} ` : ''}${L.t('{nome} na Franja Kids: peças feitas por encomenda, com envio para todo o país.', { nome })}`);
};

// ── Produtos ────────────────────────────────────────────────────────────────

/* O preço de um cartão: o mais baixo que se pode pagar (R.precoMinimo), com «desde» quando alguma escolha o pode
   fazer subir. */
export function precoHtml(L, p, classe = 'cartao__preco') {
  if (p.preco == null) return `<p class="${classe} ${classe}--falta">${L.t('Preço por confirmar')}</p>`;
  const preco = euro(R.precoMinimo(p, p._tamanhos));
  return `<p class="${classe}">${R.temSuplementos(p, p._tamanhos) ? L.t('desde {preco}', { preco }) : preco}</p>`;
}

/* O nome de um produto como HTML. Nas outras línguas, a frase estampada que o nome leva (a de `p.frase`, ou o que vem entre
   aspas num produto com frase) é português de propósito: leva lang="pt-PT". Um nome sem tradução é português inteiro. */
const ASPAS = /([“«]\s*)([^”»]+?)(\s*[”»])/;
export const nomeHtml = (L, p) => {
  const nome = String(L.c(p, 'nome', p.nome));
  const frase = typeof p.frase === 'string' ? p.frase.trim() : '';
  if (L.lingua === 'pt' || !frase || traducaoDe(p, 'nome', p.nome, L.lingua) === null) return L.ch(p, 'nome', p.nome);
  const i = nome.toLowerCase().indexOf(frase.toLowerCase());
  if (i >= 0) return esc(nome.slice(0, i)) + emPortugues(nome.slice(i, i + frase.length)) + esc(nome.slice(i + frase.length));
  const m = ASPAS.exec(nome);
  return m ? esc(nome.slice(0, m.index)) + esc(m[1]) + emPortugues(m[2]) + esc(m[3]) + esc(nome.slice(m.index + m[0].length)) : L.ch(p, 'nome', p.nome);
};

/* Um cartão de produto. Numa grelha, os primeiros (os que se vêem logo, até 4 por fila) carregam sem esperar
   (`lazy: false`) e o 1.º com prioridade: é a imagem maior do ecrã (o LCP), e «lazy» atrasava-a. A etiqueta
   «Personalizável» não vai nos produtos das secções personalizadas (lá, é tudo). */
export function cartao(L, p, { sizes = '(min-width: 1024px) 270px, (min-width: 768px) 30vw, 45vw', selo = !SECCOES_PERSONALIZADAS.has(p._seccao), prioridade = false, lazy = true } = {}) {
  return `<a class="cartao" href="${L.url(`/produtos/${p.slug}/`)}">`
    + `<div class="cartao__foto">${foto(p.fotos[0], { sizes, alt: '', prioridade, lazy })}${p._esgotado ? `<span class="cartao__selo cartao__selo--esgotado">${L.t('Esgotado')}</span>` : selo && p._pers ? `<span class="cartao__selo">${L.t('Personalizável')}</span>` : ''}</div>`
    + `<h3>${nomeHtml(L, p)}</h3>${precoHtml(L, p)}</a>`;
}

// ── Início ──────────────────────────────────────────────────────────────────

/* A NOSSA HISTÓRIA (o texto da loja, 20 nov 2026). A fotografia escolhe-a a dona no painel (loja.fotoHistoria). */
const historia = (L) => ({
  abertura: L.t('Uma marca que nasceu do amor de uma família e cresceu com a força da amizade.'),
  texto: [
    L.t('Tudo começou com uma ideia, um sonho e duas meninas muito especiais. Primeiro chegou a Francisca, a nossa Fran. Mais tarde, com a chegada da Jade, a nossa Ja, nasceu também a inspiração para criar algo que tivesse um bocadinho das duas.'),
    L.t('E foi assim, da junção de Fran + Ja, que nasceu a Franja Kids, no dia 10 de setembro de 2025. A ideia nasceu entre nós enquanto casal, Daniela e Samuel, com a vontade de criar uma marca dedicada aos bebés, às crianças e às famílias, onde cada peça pudesse contar uma história.'),
    L.t('Mas os sonhos tornam-se ainda mais especiais quando são partilhados com pessoas que acreditam neles. Foi através de um convite nosso que a Juliana e o Sérgio se juntaram a esta aventura. Trouxeram novas ideias, dedicação, mais mãos para ajudar e a mesma vontade de fazer crescer este projeto.'),
    L.t('E assim, aquilo que começou com um casal transformou-se numa verdadeira equipa de amigos. Hoje, não somos apenas a Daniela e o Samuel: somos uma família, unida pelo carinho, pela amizade e pela certeza de que juntos somos mais fortes.'),
    L.t('A Franja Kids é muito mais do que uma marca. É um projeto construído com amor, dedicação e muitos sonhos por realizar.'),
  ],
  fecho: L.t('Bem-vindos à nossa família. Bem-vindos à Franja Kids!'),
});
export const fotoDaHistoria = (loja) => [loja.fotoHistoria, R.FOTO_HISTORIA].find((f) => typeof f === 'string' && FOTOS[f]) || null;

/* «Para quem é?»: as categorias dos Presentes com fotografia (a dona escolhe quais, ao dar-lhes uma), com o nome
   curto: «Presentes para avós e bisavós» → «Avós e bisavós» («Gifts for dads» → «Dads», «Cadeaux pour les papas» →
   «Papas»). Um nome ainda por traduzir vem em português, e encurta-se como em português. */
const PARA_QUEM = {
  pt: /^(?:presentes|prendas|convites|ideias)\s+(?:para|de)\s+(?:(?:os|as|o|a)\s+)?/i,
  en: /^(?:gifts?|presents?|invitations?|ideas?)\s+(?:for|from)\s+(?:the\s+)?/i,
  fr: /^(?:cadeaux?|invitations?|idées?)\s+(?:pour|de)\s+(?:(?:les|la|le)\s+|l[’'])?/i,
};
/* Um nome comprido (os das outras línguas: «Grandparents and great-grandparents») não cabe ao lado da fotografia do
   cartão no telemóvel: ganha uma classe que baixa a letra e alteia o cartão (css, só abaixo de 768 px). Vale nas três
   línguas (em português, «Anunciar uma gravidez» e «Avós e bisavós» também tocavam na fotografia a 360 px; decisão do
   Renato, 2 dez 2026). O `L` fica na assinatura por compatibilidade. */
export const classeDoNome = (L, n) => (n.length <= 12 ? '' : n.length > 30 ? ' ocasioes__nome--muito-longo' : ' ocasioes__nome--longo');
const nomeParaQuem = (L, n) => {
  const c = n.replace(PARA_QUEM[L.lingua].test(n) ? PARA_QUEM[L.lingua] : PARA_QUEM.pt, '');
  return c ? c.charAt(0).toUpperCase() + c.slice(1) : n;
};
/* As cores de cada cartão de «Para quem é?», [telemóvel, a partir de 768 px]: a escolhida no painel nas duas
   (R.CORES_DOS_CARTOES, 30 nov 2026), ou a automática pela posição em cada grelha (1 dez 2026, a revisão do site: no
   computador ficavam 5 + 1, com dois verdes e dois rosas lado a lado). No telemóvel, 2 colunas em xadrez (rosa, verde,
   verde, rosa…); a partir de 768 px, 3 colunas, e com um número ímpar de colunas o xadrez é alternar (rosa, verde…). */
const coresDoCartao = (i, n) => (R.CORES_DOS_CARTOES.includes(i.cor)
  ? [i.cor, i.cor]
  : [n % 4 === 1 || n % 4 === 2 ? 'verde' : 'rosa', n % 2 === 1 ? 'verde' : 'rosa']);
/* A fotografia de uma secção na montra: a dela, ou a do primeiro produto. */
const fotoDaSeccao = (s) => (s.foto && FOTOS[s.foto] ? s.foto : s.produtos[0].fotos[0]);

export function inicio({ loja, catalogo, produtos, seccoes, L }) {
  const presentes = seccoes.find((s) => s.id === 'presentes');
  const paraQuem = (presentes?.itens || []).filter((i) => i.foto && FOTOS[i.foto]);
  const destaques = produtos.filter((p) => p.destaque === true);
  const destino = destinoDaLoja(L, seccoes);
  const insta = ['ig-forro-fado', 'ig-sonho', 'ig-mapa', 'vais-ser-avo', 'ig-maior-sonho', 'ig-coracao'];
  const passos = [
    [L.t('Escolhe o teu favorito'), L.t('Explora os nossos artigos e encontra o que mais gostas.'), 'saco'],
    [L.t('Personaliza ao teu gosto'), L.t('Acrescenta o nome, a frase ou os detalhes que tornam a tua peça única.'), 'lapis'],
    [L.t('Finaliza a encomenda'), online(loja) ? L.t('Confirma os teus dados e paga de forma simples e segura.') : L.t('Confirma os teus dados e envia a encomenda; depois combinamos contigo o pagamento.'), 'cartao'],
    [L.t('Recebe com carinho'), L.t('Preparamos a tua encomenda com todo o cuidado e enviamos até ti.'), 'carrinha'],
  ];
  const fh = fotoDaHistoria(loja);
  const h = historia(L);
  return {
    caminho: '/',
    titulo: L.t('Início'),
    descricao: resumir(L.c(loja, 'descricao', loja.descricao)),
    jsonld: [ldSite(loja, L), ldLoja(loja, L)],
    fontes: [R.PASTAS.artigos, R.PASTAS.fotos, R.FICHEIROS.fotos],
    corpo: `<section class="contentor heroi" aria-labelledby="t-heroi">
  <div class="heroi__texto">
    <h1 id="t-heroi">${L.t('Tu imaginas, nós personalizamos.')}</h1>
    <p>${L.t('Roupa e presentes com nome, feitos por encomenda para bebés, crianças e família.')}</p>
    <div class="heroi__botoes">
      <a class="botao botao--cheio" href="${L.url(destino.href)}">${destino.texto}</a>
      ${paraQuem.length ? `<a class="ligacao" href="#ocasioes">${L.t('Ver ocasiões')} ${icone('seta', 'icone icone--pequeno')}</a>` : ''}
    </div>
  </div>
  <div class="heroi__imagem">
    ${foto('vais-ser-avo', { sizes: '(min-width: 1024px) 460px, calc(100vw - 64px)', prioridade: true, classe: 'heroi__foto', L })}
    <div class="selo" aria-hidden="true">
      <svg class="selo__anel" viewBox="0 0 120 120" focusable="false">
        <defs><path id="selo-circulo" d="M60 60m-43 0a43 43 0 1 1 86 0a43 43 0 1 1-86 0"/></defs>
        <circle cx="60" cy="60" r="58"/>
        <text><textPath href="#selo-circulo" textLength="266" lengthAdjust="spacing">${L.t('FEITO POR ENCOMENDA · COM AMOR ·')}</textPath></text>
      </svg>
      <svg class="selo__meio" viewBox="0 0 120 120" focusable="false"><path class="selo__coracao" d="M60 72s-11-6.8-11-15.2A6.1 6.1 0 0 1 60 53a6.1 6.1 0 0 1 11 3.8C71 65.2 60 72 60 72z"/></svg>
    </div>
  </div>
</section>
${paraQuem.length ? `
<section id="ocasioes" class="seccao" aria-labelledby="t-ocasioes">
  <div class="contentor seccao__topo"><h2 id="t-ocasioes">${L.t('Para quem é?')}</h2></div>
  <ul class="contentor ocasioes">
    ${paraQuem.map((i, n) => `<li><a class="ocasioes__cartao ${coresDoCartao(i, n).map((c, k) => `ocasioes__cartao--${k ? 'largo-' : ''}${c}`).join(' ')}" href="${L.url(i.href)}">${(() => { const nome = nomeParaQuem(L, doCatalogo(L, catalogo, i.chave, 'nome', i.nome)); const semTraducao = L.lingua !== 'pt' && traducaoDe(catalogo, `seccoes.${i.chave.replace('/', '.')}.nome`, i.nome, L.lingua) === null; return `<span class="ocasioes__nome${classeDoNome(L, nome)}">${semTraducao ? emPortugues(nome) : esc(nome)}</span>`; })()}${foto(i.foto, { sizes: '116px', alt: '', classe: 'ocasioes__foto' })}${icone('seta', 'icone icone--pequeno ocasioes__seta')}</a></li>`).join('\n    ')}
  </ul>
</section>
` : ''}
<section class="seccao" aria-labelledby="t-loja">
  <div class="contentor seccao__topo"><h2 id="t-loja">${L.t('O que fazemos')}</h2></div>
  <ul class="fila montra" style="--n:${Math.max(1, Math.min(6, seccoes.length))}">
    ${seccoes.map((s) => `<li><a href="${L.url(s.href)}">${foto(fotoDaSeccao(s), { sizes: '(min-width: 1024px) 240px, 60vw', alt: '', classe: 'montra__foto' })}<span class="montra__nome">${L.ch(catalogo, `seccoes.${s.id}.nome`, s.nome)}${icone('seta', 'icone icone--pequeno')}</span></a></li>`).join('\n    ')}
  </ul>
</section>
${destaques.length ? `
<section class="seccao" aria-labelledby="t-destaques">
  <div class="contentor seccao__topo">
    <h2 id="t-destaques">${L.t('Mais pedidos')}</h2>
    <a class="ligacao" href="${L.url(destino.href)}">${L.t('Ver tudo')} ${icone('seta', 'icone icone--pequeno')}</a>
  </div>
  <ul class="fila produtos">
    ${destaques.map((p) => `<li>${cartao(L, p, { sizes: '(min-width: 1024px) 270px, 66vw', selo: false })}</li>`).join('\n    ')}
  </ul>
</section>
` : ''}
<section id="como-funciona" class="seccao" aria-labelledby="t-como">
  <div class="contentor seccao__topo">
    <h2 id="t-como">${L.t('Como funciona')}</h2>
    <a class="ligacao" href="${L.url('/como-funciona/')}">${L.t('Saber mais')} ${icone('seta', 'icone icone--pequeno')}</a>
  </div>
  <ol class="contentor passos">
    ${passos.map(([t, d, i]) => `<li><span class="passos__icone">${icone(i)}</span><h3>${t}</h3><p>${d}</p></li>`).join('\n    ')}
  </ol>
</section>

<section id="historia" class="seccao" aria-labelledby="t-historia">
  <div class="contentor sobre">
    ${fh ? foto(fh, { sizes: '(min-width: 1024px) 560px, calc(100vw - 64px)', classe: 'sobre__foto', L }) : ''}
    <div class="sobre__texto">
      <h2 id="t-historia">${L.t('A nossa história')}</h2>
      <p class="sobre__abertura">${h.abertura}</p>
      ${h.texto.map((t) => `<p>${t}</p>`).join('\n      ')}
      <p class="sobre__fecho">${h.fecho}</p>
      <a class="botao botao--linha" href="${L.url('/sobre/')}">${L.t('Sobre nós')}</a>
    </div>
  </div>
</section>

<section class="seccao" aria-labelledby="t-insta">
  <div class="contentor seccao__topo">
    <h2 id="t-insta">${L.t('Do nosso Instagram')}</h2>
    <a class="ligacao" href="https://www.instagram.com/${loja.instagram}/">@${loja.instagram} ${icone('seta', 'icone icone--pequeno')}</a>
  </div>
  <ul class="contentor insta">
    ${insta.map((f) => `<li><a href="https://www.instagram.com/${loja.instagram}/">${foto(f, { sizes: '(min-width: 1024px) 190px, 31vw', L })}</a></li>`).join('\n    ')}
  </ul>
</section>`,
  };
}

// ── As listas: a página de cada secção e a de cada categoria ────────────────────────────────

/* As pastilhas são ligações entre páginas (o Google não lê filtros com «?»): «Tudo» e as categorias da secção, com
   a da página onde se está marcada. Os nomes, a frase, o <title>, a descrição e as migalhas do JSON-LD (seo.mjs) vêm
   na língua da página. */
function listagem(ctx, s, i = null) {
  const { L, catalogo } = ctx;
  const pastilha = (href, html, ativa) => `<a class="pastilha" href="${L.url(href)}"${ativa ? ' aria-current="page"' : ''}>${html}</a>`;
  const catHtml = (k, campo, pt) => L.ch(catalogo, `seccoes.${k.replace('/', '.')}.${campo}`, pt);
  const meus = i ? i.produtos : s.produtos;
  // na língua da página
  const nomeDaSeccao = doCatalogo(L, catalogo, s.id, 'nome', s.nome);
  const nomeDe = (x) => doCatalogo(L, catalogo, x.chave, 'nome', x.nome);
  const tituloAVista = i ? nomeDe(i) : nomeDaSeccao;
  const fraseAVista = i?.frase ? doCatalogo(L, catalogo, i.chave, 'frase', i.frase) : s.frase ? doCatalogo(L, catalogo, s.id, 'frase', s.frase) : '';
  const seo = seccaoSeo(s.id, L.lingua);
  const comSeccao = i ? `${tituloAVista} · ${nomeDaSeccao}` : '';
  const tituloSeo = i ? TITULOS[L.lingua][i.chave] || (comSeccao.length <= 50 ? comSeccao : tituloAVista) : seo.titulo || nomeDaSeccao;
  const migalhas = [[L.t('Início'), '/'], [nomeDaSeccao, s.href], ...(i ? [[tituloAVista, i.href]] : [])];
  const propria = i ? i.foto : s.foto;
  return {
    caminho: i ? i.href : s.href,
    titulo: tituloAVista,
    tituloSeo,
    descricao: descricaoDeLista(L, i ? fraseAVista : seo.descricao || fraseAVista, tituloAVista),
    indexar: meus.length >= MINIMO_INDEXAR,
    imagem: meus[0]?.fotos[0] || (propria && FOTOS[propria] ? propria : undefined),
    jsonld: [ldMigalhas(migalhas, L)],
    fontes: fontesDe(meus),
    corpo: `<section class="contentor pagina" aria-labelledby="t-linha">
  ${i ? navMigalhas(L, [[esc(L.t('Início')), '/'], [catHtml(s.id, 'nome', s.nome), s.href], [catHtml(i.chave, 'nome', i.nome), i.href]]) : ''}
  <h1 id="t-linha">${i ? catHtml(i.chave, 'nome', i.nome) : catHtml(s.id, 'nome', s.nome)}</h1>
  ${fraseAVista ? `<p>${i?.frase ? catHtml(i.chave, 'frase', i.frase) : catHtml(s.id, 'frase', s.frase)}</p>` : ''}
  <div class="filtros" data-filtros>
    <div class="fila filtros__fila" role="group" aria-label="${esc(L.t('Categorias de {nome}', { nome: nomeDaSeccao }))}">
      ${pastilha(s.href, esc(L.t('Tudo')), !i)}
      ${s.itens.map((x) => pastilha(x.href, catHtml(x.chave, 'nome', x.nome), x === i)).join('\n      ')}
    </div>
  </div>
  <h2 class="contagem">${meus.length === 1 ? L.t('{n} artigo', { n: 1 }) : L.t('{n} artigos', { n: meus.length })}</h2>
  <ul class="grelha" data-grelha>
    ${meus.map((p, k) => `<li>${cartao(L, p, { prioridade: k === 0, lazy: k >= 4, selo: !SECCOES_PERSONALIZADAS.has(s.id) && !SECCOES_PERSONALIZADAS.has(p._seccao) })}</li>`).join('\n    ')}
  </ul>
</section>`,
  };
}

/** As páginas das secções e das categorias que existem (as que têm produtos). */
export const listas = (ctx) => ctx.seccoes.flatMap((s) => [listagem(ctx, s), ...s.itens.map((i) => listagem(ctx, s, i))]);

// ── Ficha do produto ────────────────────────────────────────────────────────

/* Um grupo de escolhas: valores = [{ nome, rotulo, suplemento, marcada, foto?, amostra?, esgotado? }]. O `nome` do
   grupo e o de cada valor ficam em português (o que o carrinho guarda); o `rotulo` é o que se lê, na língua da
   página. `campo` diz ao carrinho onde guardar a escolha (tamanho, cor; sem campo, é uma das «opcoes»). Um valor
   esgotado fica à vista, riscado e sem se poder escolher. `nota`: uma frase por baixo dos valores. */
function grupo(L, nome, rotulo, valores, { campo, amostras = false, nota = '' } = {}) {
  const id = 'o-' + nome.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
  return `<fieldset class="opcao" data-opcao="${esc(nome)}"${campo ? ` data-campo="${campo}"` : ''} data-obrigatoria aria-describedby="${nota ? `${id}-nota ` : ''}${id}-erro">
    <legend><span class="opcao__nome">${esc(rotulo)}</span> <span data-escolhido></span></legend>
    <div class="opcao__valores">${valores.map((v) => `<label class="escolha${amostras ? ' amostra' : ''}"><input type="radio" name="${esc(nome)}" value="${esc(v.nome)}" data-suplemento="${v.suplemento || 0}"${v.foto != null && v.foto >= 0 ? ` data-foto="${v.foto}"` : ''}${v.marcada && !v.esgotado ? ' checked' : ''}${v.esgotado ? ' disabled' : ''}><span>${amostras && v.amostra ? `<i style="--amostra:${v.amostra}"></i>` : ''}${esc(v.rotulo)}${v.esgotado ? ` <small class="escolha__esgotado">${L.t('esgotado')}</small>` : v.suplemento ? ` <small>+${euro(v.suplemento)}</small>` : ''}</span></label>`).join('')}</div>
    ${nota ? `<p class="campo__pista opcao__nota" id="${id}-nota">${nota}</p>\n    ` : ''}<p class="campo__erro" id="${id}-erro" data-erro></p>
  </fieldset>`;
}

function semPreco({ L }, p, nomes) {
  const intervalo = (l) => (l.length > 2 ? L.t('{de} a {ate}', { de: l[0].replace(/ (meses|anos|months|years|mois|ans)$/, ''), ate: l[l.length - 1] })
    : l.length === 2 ? L.t('{a} e {b}', { a: l[0], b: l[1] }) : l.join(''));
  const linhas = [];
  if (p._tamanhos.length) linhas.push([L.t('Tamanhos'), intervalo(p._tamanhos.map(nomes.tamanho))]);
  if (p._cores.length) linhas.push([L.t('Cores'), p._cores.map((c) => nomes.cor(c.nome)).join(', ')]);
  for (const o of p._opcoes) linhas.push([nomes.grupo(o.nome), o.valores.map((v) => nomes.valor(o.nome, v.nome)).reduce((a, b) => L.t('{a} ou {b}', { a, b }))]);
  if (p._pers) linhas.push([L.t('Personalização'), L.c(p, 'personalizacao.rotulo', p._pers.rotulo)]);
  return linhas.length ? `<dl class="ficha__lista">${linhas.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>` : '';
}

/* O AVISO DE STOCK (20 nov 2026, o pedido da loja; docs/MENU-E-CATEGORIAS.md §6): num produto esgotado, ou com um
   tamanho, uma cor ou uma escolha esgotados, a cliente deixa o email e o Worker das encomendas guarda o pedido. A
   loja avisa quando quiser, no painel. Só com o Worker no ar (a pré-visualização não tem para onde mandar). O que
   procura vai em português (o value); à vista, na língua da página. */
function avisoDeStock({ L }, p, esgotados, nomes) {
  const variantes = p._esgotado ? [] : esgotados;
  const so = (g) => variantes.every((v) => v.grupo === g);
  const pergunta = so('Tamanho') ? L.t('Esgotado o tamanho que procuras?') : so('Cor') ? L.t('Esgotada a cor que procuras?') : L.t('Esgotado o que procuras?');
  const rotulo = (v) => (v.grupo === 'Tamanho' ? `${L.t('Tamanho')} ${nomes.tamanho(v.valor)}`
    : v.grupo === 'Cor' ? `${L.t('Cor')} ${nomes.cor(v.valor)}`
      : L.t('{grupo}: {valor}', { grupo: nomes.grupo(v.grupo), valor: nomes.valor(v.grupo, v.valor) }));
  const form = `<form class="aviso-stock__form" data-aviso-stock data-aviso-produto="${esc(p.slug)}" novalidate>
      ${variantes.length ? `<div class="campo"><label for="aviso-variante">${L.t('O que procuras')}</label><select id="aviso-variante" name="variante">${variantes.map((v) => `<option value="${esc(JSON.stringify(v))}">${esc(rotulo(v))}</option>`).join('')}</select></div>` : ''}
      <div class="campo"><label for="aviso-email">${L.t('Email')}</label><input id="aviso-email" name="email" type="email" autocomplete="email" required aria-describedby="aviso-email-erro"><p class="campo__erro" id="aviso-email-erro" data-erro></p></div>
      <button class="botao botao--cheio" type="submit">${L.t('Avisa-me')}</button>
      <p class="campo__pista">${L.t('Usamos o email só para este aviso, uma vez: depois apagamo-lo (e ao fim de 6 meses, se não voltar).')} <a href="${L.url('/privacidade/')}">${L.t('Privacidade')}</a></p>
    </form>
    <p class="aviso-stock__feito" data-aviso-feito role="status" tabindex="-1" hidden></p>`;
  return p._esgotado
    ? `<section class="aviso-stock" aria-labelledby="t-aviso" data-esgotado><h2 id="t-aviso">${L.t('Esgotado: avisa-me quando voltar')}</h2><p>${L.t('Deixa o teu email e mandamos-te uma mensagem quando voltar a haver.')}</p>${form}</section>`
    : `<details class="aviso-stock"><summary>${pergunta} <span>${L.t('Avisamos-te quando voltar.')}</span></summary>${form}</details>`;
}

/* O prazo da peça (o pedido da loja de 20 nov 2026: os personalizados, o tempo de produção; os outros, o de
   preparação): com a personalização numa caixa que se marca, os dois; com um campo de texto, ou numa secção
   personalizada (uma peça estampada é feita por encomenda), o de produção; sem nada disso, o de preparação. */
function prazoDaPeca({ loja, L }, p) {
  const ps = p._pers;
  const producao = L.ch(loja, 'producao', loja.producao);
  const fazer = L.t('Fazemos por encomenda em {prazo}.', { prazo: producao });
  const preparar = typeof loja.preparacao === 'string' && loja.preparacao.trim() ? L.ch(loja, 'preparacao', loja.preparacao.trim()) : null;
  if (!preparar) return fazer;
  if (ps?.opcional) return L.t('Sem personalização, sai em {preparacao}; com personalização, em {producao}.', { preparacao: preparar, producao });
  if (feitaPorEncomenda(p)) return fazer;
  return L.t('Sai em {prazo}.', { prazo: preparar });
}

export function produto(ctx, p) {
  const { loja, catalogo, produtos, seccoes, api, L } = ctx;
  const principal = p._categorias[0];
  const s = seccoes.find((x) => x.id === R.seccaoDaChave(principal));
  const categoria = s.itens.find((x) => x.chave === principal);
  const nomeDaCategoria = doCatalogo(L, catalogo, categoria.chave, 'nome', categoria.nome);
  const fotos = p.fotos;
  const nomes = escolhasDe(ctx, p);
  const grupos = [];
  if (p._tamanhos.length) grupos.push(grupo(L, 'Tamanho', L.t('Tamanho'), p._tamanhos.map((t) => ({ nome: t, rotulo: nomes.tamanho(t), suplemento: p._supTam[t] || 0, esgotado: p._tamanhosEsgotados.includes(t) })), { campo: 'tamanho' }));
  if (p._cores.length) {
    // marcada à partida: a primeira cor que não está esgotada
    const primeira = Math.max(0, p._cores.findIndex((c) => !c.esgotado));
    grupos.push(grupo(L, 'Cor', L.t('Cor'), p._cores.map((c, i) => ({ nome: c.nome, rotulo: nomes.cor(c.nome), marcada: i === primeira, esgotado: c.esgotado === true, amostra: R.amostraDaCor(catalogo.cores, c.nome), foto: c.foto ? fotos.indexOf(c.foto) : null })), { campo: 'cor', amostras: true }));
  }
  for (const o of p._opcoes) {
    // marcada por omissão: a primeira sem acréscimo (e sem estar esgotada) — o preço anunciado é o que se paga
    const base = Math.max(0, o.valores.findIndex((v) => !v.suplemento && !v.esgotado));
    /* A «Língua da frase» (as peças com frase estampada) diz, nas três línguas, o que acontece a uma frase em francês
       ou em inglês: a pré-visualização antes de produzir, e sem troca nem devolução por desistência (desenho, §4). */
    const nota = o.nome === R.GRUPO_LINGUA_DA_FRASE ? L.t('Em francês ou inglês, fazemos a frase traduzida e mandamos-te a pré-visualização pelo WhatsApp ou Instagram antes de produzir. Assim, a peça não tem troca nem devolução por desistência.') : '';
    grupos.push(grupo(L, o.nome, nomes.grupo(o.nome), o.valores.map((v, i) => ({ ...v, rotulo: nomes.valor(o.nome, v.nome), marcada: i === base })), { nota }));
  }
  const ps = p._pers;
  // o rótulo já diz «(opcional)»: uma pista que começa por «Opcional.» dizia-o duas vezes (em qualquer das línguas)
  const opcionalNoRotulo = ps && !ps.obrigatoria && !ps.opcional;
  const pistaNaLingua = ps?.pista ? L.c(p, 'personalizacao.pista', ps.pista) : '';
  const pista = pistaNaLingua && opcionalNoRotulo ? pistaNaLingua.replace(/^\s*(?:opcional|optional|optionnel(?:le)?|facultati(?:f|ve))(?!\p{L})\s*[.:,]?\s*/iu, '') : pistaNaLingua;
  /* A loja deixou de mandar a pré-visualização das peças do site (o Samuel, 21 nov 2026: só nos pedidos à medida,
     combinados por mensagem): a pista lembra que a peça fica como se escreve, a não ser que a do produto já fale
     disso («Exactamente como queres que fique», «Diz-nos a ideia; mandamos a pré-visualização»). Decide-se pela pista
     em português, que diz o mesmo nas três línguas. */
  const lembrete = /exa(c)?tamente|pr[ée]-?visualiza/i.test(ps?.pista || '') ? '' : L.t('Fica exatamente como escreves.');
  /* Nas páginas em inglês e em francês, o texto de uma peça com frase estampada entra numa frase em português: a nota
     debaixo do campo diz como a ter noutra língua (desenho, §4, «as pistas»). */
  const comFrase = p._opcoes.some((g) => g.nome === R.GRUPO_LINGUA_DA_FRASE);
  const notaDoTexto = ps && comFrase && L.lingua !== 'pt' ? L.t('O texto entra numa frase em português. Para a teres em francês ou inglês, escolhe a língua em «Língua da frase».') : '';
  const campoTexto = ps ? `<div class="campo" data-campo-texto${ps.opcional ? ' hidden' : ''}>
      <label for="texto">${L.ch(p, 'personalizacao.rotulo', ps.rotulo)}${ps.obrigatoria || ps.opcional || R.rotuloDizOpcional(ps.rotulo) ? '' : ` <span class="campo__pista">${L.t('(opcional)')}</span>`}</label>
      <p class="campo__pista" id="texto-pista">${pista ? `${esc(pista.replace(/\.$/, ''))}.${lembrete ? ' ' : ''}` : ''}${lembrete}</p>
      <input id="texto" name="texto" type="text" autocomplete="off" spellcheck="false" data-max="${ps.max}"${ps.obrigatoria ? ' data-obrigatorio' : ''} aria-describedby="texto-pista${notaDoTexto ? ' texto-lingua' : ''} texto-contador texto-erro">
      ${notaDoTexto ? `<p class="campo__pista" id="texto-lingua">${notaDoTexto}</p>\n      ` : ''}<p class="campo__contador" id="texto-contador" aria-live="polite" data-contador></p>
      <p class="campo__erro" id="texto-erro" data-erro></p>
    </div>` : '';
  const personalizar = ps?.opcional ? `<label class="marcar"><input type="checkbox" name="personalizar" data-personalizar data-suplemento="${ps.suplemento || 0}"><span>${L.ch(p, 'personalizacao.opcional', ps.opcional)}${ps.suplemento ? ` <small>+${euro(ps.suplemento)}</small>` : ''}</span></label>` : '';
  // o nome é o que o carrinho anuncia ao juntar a peça (na língua da página); o slug e o preço não mudam
  const dados = { slug: p.slug, nome: L.c(p, 'nome', p.nome), preco: p.preco };
  // o que está esgotado (para o aviso de stock): o produto inteiro, ou os tamanhos, as cores e os valores esgotados
  const esgotados = [
    ...p._tamanhosEsgotados.map((t) => ({ grupo: 'Tamanho', valor: t })),
    ...p._cores.filter((c) => c.esgotado).map((c) => ({ grupo: 'Cor', valor: c.nome })),
    ...p._opcoes.flatMap((g) => g.valores.filter((v) => v.esgotado).map((v) => ({ grupo: g.nome, valor: v.nome }))),
  ];
  const comAviso = Boolean(api) && p.preco != null && (p._esgotado || esgotados.length > 0);
  const comprar = p.preco == null
    ? `<p class="aviso">${L.t('O preço desta peça ainda não está no site. Diz-nos o que queres por mensagem e respondemos com o valor.')}</p>
    <a class="botao botao--cheio" href="${mensagemInstagram(loja)}">${icone('mensagem', 'icone icone--pequeno')} ${L.t('Pedir por mensagem')}</a>`
    : p._esgotado
      ? (comAviso ? '' : `<p class="aviso" data-esgotado>${L.t('Esta peça está esgotada. Manda-nos mensagem para saberes quando volta.')}</p>
    <a class="botao botao--linha" href="${mensagemInstagram(loja)}">${icone('mensagem', 'icone icone--pequeno')} ${L.t('Perguntar por mensagem')}</a>`)
      : `<div class="ficha__comprar">
      <div class="quantidade" data-quantidade><button type="button" data-menos aria-label="${esc(L.t('Diminuir a quantidade'))}">−</button><input type="text" inputmode="numeric" pattern="[0-9]*" value="1" aria-label="${esc(L.t('Quantidade'))}" name="quantidade"><button type="button" data-mais aria-label="${esc(L.t('Aumentar a quantidade'))}">+</button></div>
      <button class="botao botao--cheio" type="submit">${L.t('Adicionar ao carrinho')}</button>
    </div>
    <p class="ficha__total" aria-live="polite">${L.t('Total:')} <strong data-total>${euro(R.precoMinimo(p, p._tamanhos))}</strong></p>`;
  const mao = zonaMao(loja);
  const prazoContinente = L.ch(loja, 'entrega.prazoContinente', loja.entrega.prazoContinente);
  const depois = mao ? L.t('Depois, até {prazo} por CTT no continente, ou levantamento em mão em {concelho}, sem portes.', { prazo: prazoContinente, concelho: esc(loja.entrega.concelho) })
    : L.t('Depois, até {prazo} por CTT no continente.', { prazo: prazoContinente });
  const troca = ps?.obrigatoria ? L.t('Por ser personalizada, esta peça não tem troca nem devolução por desistência.')
    : ps ? L.t('Sem personalização, tens 14 dias para desistir; com personalização, não há troca nem devolução por desistência.')
      : L.t('Tens 14 dias para desistir depois de receberes.');
  /* A FRASE ESTAMPADA, nas páginas em inglês e em francês: como vem impressa (em português), com o significado na
     língua da página. Sem a tradução do significado não aparece: só repetia o português, que muitas vezes já está no
     nome. */
  const frase = typeof p.frase === 'string' ? p.frase.trim() : '';
  const significado = frase && L.lingua !== 'pt' ? L.c(p, 'frase', frase) : '';
  const fraseHtml = significado && significado !== frase ? `\n      <p class="ficha__frase"><span lang="pt-PT">«${esc(frase)}»</span> (${esc(significado)})</p>` : '';
  // «Também podes gostar»: primeiro os da mesma categoria, depois os que partilham outra
  const outrosQue = (f) => produtos.filter((o) => o.slug !== p.slug && f(o));
  const outros = [...new Set([...outrosQue((o) => o._categorias.includes(principal)), ...outrosQue((o) => o._categorias.some((k) => p._categorias.includes(k)))])].slice(0, 4);
  // as migalhas, na língua da página (as do JSON-LD são as mesmas)
  const migalhasAVista = [[L.t('Início'), '/'], [doCatalogo(L, catalogo, s.id, 'nome', s.nome), s.href], [nomeDaCategoria, categoria.href]];
  const jsonld = [ldMigalhas([...migalhasAVista, [L.c(p, 'nome', p.nome), `/produtos/${p.slug}/`]], L)];
  if (p.preco != null) jsonld.push(ldProduto({ loja, catalogo }, p, L));
  return {
    caminho: `/produtos/${p.slug}/`,
    titulo: L.c(p, 'nome', p.nome),
    tituloSeo: tituloDoProduto(p, L),
    descricao: descricaoDoProduto(p, L),
    imagem: fotos[0],
    jsonld,
    fontes: [...fontesDe([p], true), ...fontesDe(outros)],
    corpo: `<div class="contentor">
  <nav aria-label="${esc(L.t('Estás aqui'))}"><ol class="migalhas">${[esc(L.t('Início')), L.ch(catalogo, `seccoes.${s.id}.nome`, s.nome), L.ch(catalogo, `seccoes.${categoria.chave.replace('/', '.')}.nome`, categoria.nome)].map((n, k) => `<li><a href="${L.url(migalhasAVista[k][1])}">${n}</a></li>`).join('')}</ol></nav>
  <div class="ficha">
    <div class="galeria" data-galeria>
      <div class="galeria__principal">${fotos.map((f, i) => `<div${i ? ' hidden' : ''} data-foto-grande="${i}">${foto(f, { sizes: '(min-width: 1024px) 600px, calc(100vw - 40px)', prioridade: i === 0, L })}</div>`).join('')}</div>
      ${fotos.length > 1 ? `<div class="fila galeria__miniaturas" role="group" aria-label="${esc(L.t('Fotografias'))}">${fotos.map((f, i) => `<button type="button" data-miniatura="${i}" aria-pressed="${i ? 'false' : 'true'}" aria-label="${esc(L.t('Fotografia {n} de {total}', { n: i + 1, total: fotos.length }))}">${foto(f, { sizes: '72px', alt: '' })}</button>`).join('')}</div>` : ''}
    </div>
    <div class="ficha__info">
      <p class="ficha__etiqueta">${esc(nomeDaCategoria)}${ps ? ` · ${L.t('Personalizável')}` : ''}</p>
      <h1>${nomeHtml(L, p)}</h1>${fraseHtml}
      ${p.preco == null ? `<p class="ficha__preco ficha__preco--falta">${L.t('Preço por confirmar')}</p>` : `<p class="ficha__preco">${euro(R.precoMinimo(p, p._tamanhos))}${p._esgotado ? ` <span class="ficha__esgotado">${L.t('Esgotado')}</span>` : ''}</p>`}
      <p class="ficha__resumo">${L.ch(p, 'resumo', p.resumo)}</p>
      <form class="ficha__form" data-ficha novalidate>
        <script type="application/json" data-produto>${JSON.stringify(dados)}</script>
        ${p.detalhes.length ? `<ul class="ficha__detalhes">${p.detalhes.map((d, k) => `<li>${L.ch(p, `detalhes.${k}`, d)}</li>`).join('')}</ul>` : ''}
        ${p.preco == null || p._esgotado ? semPreco(ctx, p, nomes) : grupos.join('\n        ') + personalizar + campoTexto}
        ${comprar}
      </form>
      ${comAviso ? avisoDeStock(ctx, p, esgotados, nomes) : ''}
      <ul class="ficha__linhas">
        <li>${icone('relogio', 'icone icone--pequeno')}<span>${prazoDaPeca(ctx, p)} ${depois}</span></li>
        <li>${icone('troca', 'icone icone--pequeno')}<span>${troca} <a href="${L.url('/trocas-e-devolucoes/')}">${L.t('Trocas e devoluções')}</a></span></li>
        ${quemFaz(ctx, p)}
      </ul>
    </div>
  </div>
</div>
${outros.length ? `<section class="seccao" aria-labelledby="t-mais"><div class="contentor seccao__topo"><h2 id="t-mais">${L.t('Também podes gostar')}</h2></div><ul class="contentor grelha">${outros.map((o) => `<li>${cartao(L, o)}</li>`).join('')}</ul></section>` : ''}`,
  };
}

/* QUEM FAZ A PEÇA E O CUIDADO QUE ELA PEDE (Reg. (UE) 2023/988, art. 19.º: na venda à distância, a oferta diz quem
   fabrica, com a morada e o email, e os avisos de segurança; 27 dez 2026). As que a loja estampa, borda ou personaliza
   faz-as ela; as que compra feitas (uma manta, um conjunto de malha) dizem quem as vende. O aviso sai do nome e dos
   detalhes em português (legal-comum): uma peça nova posta no painel traz logo o dela, na língua da página. */
function quemFaz({ loja, L }, p) {
  const e = loja.empresa;
  const contacto = [loja.nome, e.morada, e.email].filter((v) => typeof v === 'string' && v.trim()).map((v) => esc(v.trim())).join(' · ');
  const feita = Boolean(p._pers) || R.temFraseEstampada(p) || p._categorias.some((k) => k.startsWith('personalizados/') || k.startsWith('crianca-e-familia/'));
  const avisos = avisosPeloNome([p.nome, ...p.detalhes]);
  return `<li>${icone('coracao', 'icone icone--pequeno')}<span>${feita ? L.t('Feito por:') : L.t('Vendido por:')} ${contacto}</span></li>${avisos.length ? `
        <li>${icone('olho', 'icone icone--pequeno')}<span><strong>${L.t('Atenção:')}</strong> ${esc(avisoDe(avisos, { lingua: L.lingua }))}</span></li>` : ''}`;
}

// ── Carrinho, finalizar e obrigado ───────────────────────────────────────────
/* Os meios de pagamento do modo «online», como etiquetas: «MB WAY», «Multibanco», «Cartão»… (as marcas ficam). */
const meiosOnline = (L) => R.MEIOS_ONLINE.map((m) => `<span>${esc(L.t(m[0].toUpperCase() + m.slice(1)))}</span>`).join('');

const gratisDe = (loja) => (typeof loja.entrega.gratisAPartirDe === 'number' ? loja.entrega.gratisAPartirDe : '');

export function carrinho({ loja, seccoes, L }) {
  const destino = destinoDaLoja(L, seccoes);
  return {
    caminho: '/carrinho/',
    titulo: L.t('Carrinho'),
    indexar: false,
    descricao: L.t('O teu carrinho na Franja Kids.'),
    corpo: `<section class="contentor pagina" aria-labelledby="t-carrinho"><h1 id="t-carrinho">${L.t('Carrinho')}</h1></section>
<div class="contentor carrinho" data-carrinho data-portes-gratis="${gratisDe(loja)}" data-loja="${L.url(destino.href)}" data-loja-texto="${esc(destino.ver)}">
  <div class="painel" data-itens><p class="vazio">${L.t('A carregar o carrinho…')}</p></div>
  <aside class="resumo" aria-labelledby="t-resumo" data-resumo hidden>
    <h2 id="t-resumo">${L.t('Resumo')}</h2>
    <dl><dt>${L.t('Artigos')}</dt><dd data-subtotal></dd><dt>${L.t('Portes')}</dt><dd data-portes>${L.t('No passo seguinte')}</dd></dl>
    <div class="progresso" data-progresso></div>
    <a class="botao botao--cheio" href="${L.url('/finalizar/')}">${L.t('Finalizar a encomenda')}</a>
    ${online(loja) ? `<p class="pagamentos">${meiosOnline(L)}</p>` : ''}
  </aside>
</div>`,
  };
}

/* AS ENTREGAS NO FINALIZAR (o pedido da loja de 20 nov 2026): as cinco zonas, sempre à vista. Uma zona sem portes é
   sob consulta: escolhê-la troca o envio pela ligação ao Instagram (o Worker também a recusa). A União Europeia
   pede o país (de R.PAISES_UE, pela ordem do alfabeto da página; o que se envia é o nome em português); o
   levantamento em mão não pede morada, e o telemóvel serve para o combinar pelo WhatsApp. */
export function finalizar({ loja, termosUrl, api, L }) {
  const pagaAgora = online(loja);
  const ent = loja.entrega;
  const gratis = typeof ent.gratisAPartirDe === 'number' ? ent.gratisAPartirDe : null;
  const prazo = L.c(loja, 'entrega.prazoContinente', ent.prazoContinente);
  const nota = (z) => (R.zonaSobConsulta(z) ? L.t('Portes e prazo sob consulta, pelo Instagram')
    : z.id === 'mao' ? L.t('Quando a encomenda estiver pronta, combinamos o levantamento pelo WhatsApp')
      : z.id === 'continente' ? (gratis != null ? L.t('Correio registado CTT; chega em até {prazo} depois de enviada. Grátis a partir de {valor}', { prazo, valor: euroRedondo(gratis) }) : L.t('Correio registado CTT; chega em até {prazo} depois de enviada', { prazo }))
        : z.id === 'ilhas' ? L.t('Correio registado CTT; varia com a ilha, no máximo 30 dias depois da encomenda')
          : L.t('Correio registado; varia com o destino, no máximo 30 dias depois da encomenda'));
  const preco = (z) => (R.zonaSobConsulta(z) ? L.t('Sob consulta') : z.portes === 0 ? L.t('Grátis') : euro(z.portes));
  const envio = ent.zonas.map((z, i) => `<label><input type="radio" name="envio" value="${z.id}" data-preco="${R.zonaSobConsulta(z) ? '' : z.portes}"${R.zonaSobConsulta(z) ? ' data-sob-consulta' : ''}${i === 0 ? ' checked' : ''}><span>${esc(L.c(loja, `entrega.${z.id}.nome`, z.nome))}<small>${esc(nota(z))}</small></span><b data-preco-zona="${z.id}">${preco(z)}</b></label>`).join('\n          ');
  const paises = R.PAISES_UE.map((p) => [p, L.t(p)]).sort(([, a], [, b]) => a.localeCompare(b, L.lingua));
  const campo = (id, rotulo, tipo, auto, extra = '') => `<div class="campo"><label for="${id}">${rotulo}</label><input id="${id}" name="${id}" type="${tipo}" autocomplete="${auto}" aria-describedby="${id}-erro"${extra}><p class="campo__erro" id="${id}-erro" data-erro></p></div>`;
  const titulo = noSitio(L, 'título', 'Finalizar a encomenda');
  return {
    caminho: '/finalizar/',
    titulo,
    indexar: false,
    descricao: L.t('Os teus dados, a entrega e o pagamento.'),
    corpo: `<section class="contentor pagina" aria-labelledby="t-finalizar"><h1 id="t-finalizar">${titulo}</h1></section>
<form class="contentor finalizar" data-finalizar data-portes-gratis="${gratisDe(loja)}" data-modo="${pagaAgora ? 'online' : 'encomenda'}" novalidate>
  <div>
    <p class="aviso" data-aviso-pagamento role="status" hidden></p>
    <div class="resumo-erros" data-resumo-erros tabindex="-1" hidden><h2>${L.t('Falta corrigir:')}</h2><ul></ul></div>
    <section class="bloco" aria-labelledby="t-contacto">
      <h2 id="t-contacto">${L.t('Contacto')}</h2>
      <div class="duas">
        ${campo('nome', L.t('Nome'), 'text', 'name', ' required')}
        ${campo('email', L.t('Email'), 'email', 'email', ' required')}
        <div class="campo"><label for="telemovel">${L.t('Telemóvel')}</label><p class="campo__pista" id="telemovel-pista" data-pista-mao hidden>${L.t('Para combinarmos o levantamento pelo WhatsApp.')}</p><input id="telemovel" name="telemovel" type="tel" autocomplete="tel" aria-describedby="telemovel-erro" required><p class="campo__erro" id="telemovel-erro" data-erro></p></div>
        ${campo('nif', `${L.t('NIF')} <span class="campo__pista">${L.t('(opcional, para a fatura)')}</span>`, 'text', 'off', ' inputmode="numeric"')}
      </div>
    </section>
    <section class="bloco" aria-labelledby="t-entrega">
      <h2 id="t-entrega">${L.t('Entrega')}</h2>
      <fieldset class="envio">
        <legend class="so-leitor">${L.t('Como queres receber')}</legend>
          ${envio}
      </fieldset>
      <div class="aviso aviso--consulta" data-sob-consulta-aviso hidden>
        <p>${coracao(L.t('Para esta entrega, os portes e o prazo são sob consulta. Fala connosco no Instagram e dizemos-te quanto custa e quanto tempo demora. ♡'))}</p>
        <a class="botao botao--cheio" href="${mensagemInstagram(loja)}">${coracao(L.t('Fala connosco no Instagram ♡'))}</a>
      </div>
      <div class="duas" data-morada>
        ${campo('morada', L.t('Morada'), 'text', 'street-address', ' required')}
        ${campo('codigo-postal', L.t('Código postal'), 'text', 'postal-code', ' required')}
        ${campo('localidade', L.t('Localidade'), 'text', 'address-level2', ' required')}
        <div class="campo" data-pais hidden><label for="pais">${L.t('País')}</label><select id="pais" name="pais" autocomplete="country-name" aria-describedby="pais-erro"><option value="">${L.t('Escolhe o país')}</option>${paises.map(([p, nome]) => `<option${nome !== p ? ` value="${esc(p)}"` : ''}>${esc(nome)}</option>`).join('')}</select><p class="campo__erro" id="pais-erro" data-erro></p></div>
      </div>
    </section>
    <section class="bloco" aria-labelledby="t-oferta">
      <h2 id="t-oferta">${L.t('É para oferta?')}</h2>
      <label class="marcar"><input type="checkbox" name="oferta" data-oferta><span>${L.t('Sim, é para oferecer')}<small>${L.t('Não pomos preços na encomenda.')}</small></span></label>
      <div class="campo" data-mensagem hidden><label for="mensagem">${L.t('Mensagem para o cartão')} <span class="campo__pista">${L.t('(opcional)')}</span></label><textarea id="mensagem" name="mensagem" maxlength="240"></textarea></div>
      <div class="campo"><label for="notas">${L.t('Notas para nós')} <span class="campo__pista">${L.t('(opcional)')}</span></label><textarea id="notas" name="notas" maxlength="600" placeholder="${esc(L.t('Por exemplo: preciso para dia 20 de dezembro'))}"></textarea></div>
    </section>
  </div>
  <aside class="resumo" aria-labelledby="t-resumo">
    <h2 id="t-resumo">${L.t('A tua encomenda')}</h2>
    <div data-itens-resumo></div>
    ${api ? `<div class="cupao" data-cupao>
      <details data-cupao-abrir><summary>${L.t('Tenho um cupão')}</summary>
        <div class="cupao__campo"><label class="so-leitor" for="cupao">${L.t('Código do cupão')}</label><input id="cupao" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="30" placeholder="${esc(L.t('Código do cupão'))}" aria-describedby="cupao-erro"><button class="botao botao--linha" type="button" data-cupao-aplicar>${L.t('Aplicar')}</button></div>
        <p class="campo__erro" id="cupao-erro" data-cupao-erro></p>
      </details>
      <p class="cupao__aplicado" data-cupao-aplicado role="status" hidden></p>
    </div>` : ''}
    <dl><dt>${L.t('Artigos')}</dt><dd data-subtotal></dd><dt data-desconto-rotulo hidden>${L.t('Cupão')}</dt><dd data-desconto hidden></dd><dt>${L.t('Portes')}</dt><dd data-portes></dd><dt class="total">${L.t('Total')}</dt><dd class="total" data-total></dd></dl>
    <p class="aviso" data-aviso-personalizado hidden>${L.t('Os artigos personalizados não têm troca nem devolução por desistência. Confirma o nome, a frase, o tamanho e a cor: é assim que os vamos fazer.')}</p>
    <div class="resumo__enviar" data-enviar-bloco>
      <label class="marcar"><input type="checkbox" id="termos" name="termos" required aria-describedby="termos-erro"><span>${L.t('Li e aceito os {termos}', { termos: `<a href="${L.url(termosUrl)}">${L.t('termos e condições')}</a>` })}</span></label>
      <p class="campo__erro" id="termos-erro" data-erro></p>
      <p class="campo__erro" data-erro-envio role="alert"></p>
      <button class="botao botao--cheio" type="submit" data-enviar>${pagaAgora ? esc(L.t(BOTAO_ENCOMENDA)) : L.t('Enviar encomenda')}</button>
    </div>
    <p class="aviso" data-sob-consulta-resumo hidden>${L.t('Esta entrega é sob consulta: a encomenda não se faz aqui. {ligacao}.', { ligacao: `<a href="${mensagemInstagram(loja)}">${L.t('Fala connosco no Instagram')}</a>` })}</p>
    <p class="pagamentos">${pagaAgora ? `${meiosOnline(L)}<span>${L.t('Pagamento seguro pela Stripe')}</span>` : `<span>${L.t('Combinamos contigo o pagamento depois de confirmarmos a encomenda')}</span>`}</p>
  </aside>
</form>${api ? '' : `
<dialog class="caixa" id="pre-visualizacao" aria-labelledby="t-pre">
  <h2 id="t-pre">${L.t('Quase a abrir')}</h2>
  <p>${L.t('Esta é a pré-visualização da loja: as encomendas pelo site ligam-se quando a conta da Franja Kids estiver pronta.')}</p>
  <p>${L.t('Até lá, as encomendas fazem-se por {ligacao}.', { ligacao: `<a href="${mensagemInstagram(loja)}">${L.t('mensagem no Instagram')}</a>` })}</p>
  <button class="botao botao--cheio" type="button" data-fechar autofocus>${L.t('Percebi')}</button>
</dialog>`}`,
  };
}

export function obrigado({ loja, L }) {
  return {
    caminho: '/obrigado/',
    titulo: L.t('Obrigado'),
    indexar: false,
    descricao: L.t('A tua encomenda na Franja Kids.'),
    corpo: `<section class="contentor pagina obrigado" aria-labelledby="t-obrigado" data-obrigado>
  <h1 id="t-obrigado" tabindex="-1">${L.t('Obrigado!')}</h1>
  <div data-obrigado-corpo><p>${L.t('A carregar a tua encomenda…')}</p></div>
  <div class="heroi__botoes"><a class="botao botao--linha" href="${L.url('/')}">${L.t('Voltar à loja')}</a><a class="ligacao" href="${mensagemInstagram(loja)}">${L.t('Falar connosco')} ${icone('seta', 'icone icone--pequeno')}</a></div>
</section>`,
  };
}

// ── Procurar ───────────────────────────────────────────────────────────────

export function procurar({ produtos, cat, catalogo, L }) {
  // procura-se pelo nome, pela frase curta, e pelos nomes das categorias e das secções onde o produto está (na língua
  // da página)
  const nomeDe = (k) => doCatalogo(L, catalogo, k, 'nome', cat.nomes[k]);
  const nomesDe = (p) => [...new Set(p._categorias.flatMap((k) => [nomeDe(k), nomeDe(R.seccaoDaChave(k))]).filter(Boolean))];
  return {
    caminho: '/procurar/',
    titulo: L.t('Procurar'),
    indexar: false,
    descricao: L.t('Procura bodies, t-shirts, sweatshirts e presentes na Franja Kids.'),
    corpo: `<section class="contentor pagina" aria-labelledby="t-procurar">
  <h1 id="t-procurar">${L.t('Procurar')}</h1>
  <form class="procura" role="search" data-procura action="${L.url('/procurar/')}">${icone('procurar')}<label class="so-leitor" for="q">${L.t('Procurar na loja')}</label><input id="q" name="q" type="search" placeholder="${esc(L.t('Padrinhos, avós, babygrow…'))}" autocomplete="off"></form>
  <p class="contagem" data-contagem aria-live="polite"></p>
  <h2 class="so-leitor">${L.t('Produtos')}</h2>
  <ul class="grelha" data-grelha>
    ${produtos.map((p, i) => `<li data-texto="${esc([L.c(p, 'nome', p.nome), L.c(p, 'resumo', p.resumo), ...nomesDe(p)].join(' '))}">${cartao(L, p, { prioridade: i === 0, lazy: i >= 4 })}</li>`).join('\n    ')}
  </ul>
</section>`,
  };
}

// ── Textos (ajuda, sobre, legais) ──────────────────────────────────────────

/** Uma página de texto. `indexar: false` para as que não interessam a quem procura (as legais e as de políticas). */
export function texto(caminho, titulo, frase, html, descricao, { indexar = true } = {}) {
  return {
    caminho, titulo, descricao: resumir(descricao || frase.replace(/\s*♡/g, '')), indexar,
    corpo: `<section class="contentor pagina" aria-labelledby="t-pagina"><h1 id="t-pagina">${esc(titulo)}</h1>${frase ? `<p>${coracao(esc(frase))}</p>` : ''}</section>
<div class="contentor texto">${html}</div>`,
  };
}

/* «A NOSSA HISTÓRIA» (o «Sobre nós» do menu): o texto da loja, nas três línguas. */
export function sobre({ loja, seccoes, L }) {
  const mao = zonaMao(loja);
  const destino = destinoDaLoja(L, seccoes);
  return {
    caminho: '/sobre/',
    titulo: L.t('Sobre nós'),
    descricao: L.t('A Franja Kids nasceu a 10 de setembro de 2025: roupa e presentes personalizados para bebés, crianças e família, feitos com amor.'),
    fontes: [R.FICHEIROS.fotos, R.ficheiroDaFoto('donas')],
    corpo: `<section class="contentor historia" aria-labelledby="t-sobre">
  ${foto('donas', { sizes: '(min-width: 1024px) 460px, calc(100vw - 40px)', classe: 'historia__foto', prioridade: true, L })}
  <div class="historia__texto">
    <h1 id="t-sobre" class="pagina__titulo">${L.t('Um sonho, muitas mãos e muito amor.')}</h1>
    <p>${L.t('A Franja Kids nasceu a 10 de setembro de 2025, com roupa de bebé escolhida com carinho. Foram vocês que nos levaram para os personalizados: hoje fazemos bodies, t-shirts, camisolas e presentes com o nome e a história de cada família.')}</p>
    <p>${L.t('Cada peça é preparada por nós, uma a uma.')}</p>
    <ul class="factos">
      <li><span class="passos__icone">${icone('coracao')}</span>${L.t('Mais de 7 mil pessoas acompanham-nos no Instagram')}</li>
      ${mao ? `<li><span class="passos__icone">${icone('local')}</span>${esc(L.c(loja, 'entrega.mao.nome', mao.nome))}</li>` : ''}
      <li><span class="passos__icone">${icone('carrinha')}</span>${L.t('Enviamos para Portugal e para o estrangeiro')}</li>
    </ul>
    <div class="heroi__botoes"><a class="botao botao--cheio" href="${L.url(destino.href)}">${destino.ver}</a><a class="ligacao" href="https://www.instagram.com/${loja.instagram}/">@${loja.instagram} ${icone('seta', 'icone icone--pequeno')}</a></div>
  </div>
</section>`,
  };
}

export function naoEncontrada({ seccoes, L }) {
  const destino = destinoDaLoja(L, seccoes);
  return {
    caminho: '/404.html',
    titulo: L.t('Página não encontrada'),
    indexar: false,
    descricao: L.t('Esta página não existe.'),
    corpo: `<section class="contentor pagina" aria-labelledby="t-404"><h1 id="t-404">${L.t('Esta página não existe')}</h1><p>${L.t('Pode ter mudado de sítio. Experimenta a loja ou procura o que querias.')}</p>
<div class="heroi__botoes"><a class="botao botao--cheio" href="${L.url(destino.href)}">${destino.ver}</a><a class="ligacao" href="${L.url('/procurar/')}">${L.t('Procurar')} ${icone('seta', 'icone icone--pequeno')}</a></div></section>`,
  };
}
