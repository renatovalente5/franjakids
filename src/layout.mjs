// O esqueleto de todas as páginas: cabeça, topo, rodapé e a gaveta do carrinho.
import { livroReclamacoes } from '../legal-comum/index.mjs';
import { readdirSync } from 'node:fs';
import { url, absoluto, esc, icone, logotipo, fotoJpg, PRODUCAO, FOTOS, RAIZ } from './util.mjs';
import { TITULO_INICIO, VERIFICACOES } from './seo.mjs';
import { LINGUAS, PREFIXO, HTML_LANG, OG_LOCALE } from './i18n/frases.mjs';
import { assinatura } from './assinatura-r-digital.mjs';

/* O que diz aos motores de busca: na pré-visualização (sem --producao), nada entra (noindex, nofollow, e o
   robots.txt fecha tudo); em produção entra tudo menos as páginas com `indexar: false` (noindex, follow: o
   Google segue as ligações delas, e elas ficam fora do sitemap). */
const robots = (indexar) => (!PRODUCAO ? '<meta name="robots" content="noindex, nofollow">\n' : indexar ? '' : '<meta name="robots" content="noindex, follow">\n');

/* A altura que o scripts/imagens.py dá à versão reduzida: round() do Python, que nos empates (,5) vai para o par —
   o Math.round ia sempre para cima, e o cartão dizia 707 a uma fotografia de 706. */
export const alturaReduzida = (largura, altura, w) => {
  const x = (altura * w) / largura;
  const baixo = Math.floor(x);
  const resto = x - baixo;
  return resto > 0.5 ? baixo + 1 : resto < 0.5 ? baixo : baixo % 2 === 0 ? baixo : baixo + 1;
};

/* O cartão de partilha: a fotografia da página em JPEG (o WhatsApp não lê AVIF), com as medidas e a descrição. O
   início e as páginas gerais (sem fotografia própria) partilham o logótipo num cartão 1200×630, feito pelo
   scripts/cartao-de-partilha.py: a regra do Renato (16 nov 2026) é nunca mostrar no WhatsApp a fotografia de uma peça
   com o nome de um cliente. */
const CARTAO = readdirSync(RAIZ + 'assets/marca').find((n) => /^franjakids-[0-9a-f]{10}-partilha\.jpg$/.test(n));
if (!CARTAO) throw new Error('falta o cartão de partilha: python3 scripts/cartao-de-partilha.py');
function imagemDePartilha(imagem, L) {
  const f = imagem && FOTOS[imagem];
  if (!f) return `<meta property="og:image" content="${absoluto('/assets/marca/' + CARTAO)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Franja Kids">`;
  return `<meta property="og:image" content="${fotoJpg(imagem)}">
<meta property="og:image:width" content="${f.jpg}">
<meta property="og:image:height" content="${alturaReduzida(f.largura, f.altura, f.jpg)}">
<meta property="og:image:alt" content="${esc(L.c(f, 'alt', f.alt))}">`;
}

/* JSON-LD dentro de um <script>: um «</script>» num nome fechava-o antes do tempo. */
const ld = (j) => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`;

/* O «SOBRE NÓS» DO MENU (o pedido da loja de 20 nov 2026): as páginas fixas, depois das secções do catálogo. */
export const SOBRE_NOS = Object.freeze({ nome: 'Sobre Nós', href: '/sobre/', itens: [
  ['A nossa história', '/sobre/'], ['Como funciona', '/como-funciona/'], ['Como personalizar', '/como-personalizar/'],
  ['Envios e prazos', '/envios/'], ['Perguntas frequentes', '/perguntas-frequentes/'], ['Contactos', '/contactos/'],
].map(([nome, href]) => ({ nome, href })) });

/* O MENU PRINCIPAL: cada entrada abre as suas categorias (no computador, por baixo, ao passar o rato ou no botão
   da seta; no telemóvel, no menu de ecrã inteiro). `menu` = [{ id, nome, href, itens: [{ nome, href }] }] (o
   build.mjs faz-o com as secções que têm produtos, e junta o «Sobre Nós»). A entrada da página onde se está fica
   marcada. */
const naEntrada = (m, caminho) => caminho === m.href || (m.id && caminho.startsWith(m.href)) || m.itens.some((i) => i.href === caminho);
/* O nome de uma entrada do menu: as secções e as categorias vêm do catálogo (conteúdo: o build.mjs já as traz na língua
   da página, com L.c); as páginas fixas do «Sobre Nós», do código. */
const nomeDe = (L, m, fixo) => (fixo ? L.t(m.nome) : m.nome);
function menuDoTopo(menu, caminho, L) {
  return `<ul class="contentor menu" data-menu-principal>${menu.map((m, k) => { const nome = nomeDe(L, m, !m.id); return `<li class="menu__entrada" data-entrada>
      <a class="menu__ligacao" href="${L.url(m.href)}"${naEntrada(m, caminho) ? ' aria-current="page"' : ''}>${esc(nome)}</a>${m.itens.length ? `<button class="menu__abrir" type="button" aria-expanded="false" aria-controls="sub-${k}"><span class="so-leitor">${esc(m.id ? L.t('Categorias de {nome}', { nome }) : L.t('Páginas de {nome}', { nome }))}</span>${icone('abaixo', 'icone icone--pequeno')}</button>
      <div class="menu__painel" id="sub-${k}"><ul>${m.id ? `<li class="menu__tudo"><a href="${L.url(m.href)}"${caminho === m.href ? ' aria-current="page"' : ''}>${esc(L.t('Tudo em {nome}', { nome }))}</a></li>` : ''}${m.itens.map((i) => `<li><a href="${L.url(i.href)}"${i.href === caminho ? ' aria-current="page"' : ''}>${esc(nomeDe(L, i, !m.id))}</a></li>`).join('')}</ul></div>` : ''}
    </li>`; }).join('')}</ul>`;
}
function menuDoTelemovel(menu, caminho, L) {
  return `<ul class="contentor">${menu.map((m) => { const nome = nomeDe(L, m, !m.id); return (m.itens.length
    ? `<li><details${naEntrada(m, caminho) ? ' open' : ''}><summary>${esc(nome)}${icone('abaixo', 'icone')}</summary><ul class="menu-telemovel__sub">${m.id ? `<li><a href="${L.url(m.href)}"${caminho === m.href ? ' aria-current="page"' : ''}>${esc(L.t('Tudo em {nome}', { nome }))}</a></li>` : ''}${m.itens.map((i) => `<li><a href="${L.url(i.href)}"${i.href === caminho ? ' aria-current="page"' : ''}>${esc(nomeDe(L, i, !m.id))}</a></li>`).join('')}</ul></details></li>`
    : `<li><a href="${L.url(m.href)}"${caminho === m.href ? ' aria-current="page"' : ''}>${esc(nome)}${icone('seta', 'icone')}</a></li>`); }).join('')}</ul>`;
}

/* O seletor das línguas, «EN ⌄»: um <details>, que abre e fecha sem JS (o site.js fecha-o também com o Escape, um clique
   fora e o foco que sai). O botão mostra a língua da página; para o leitor de ecrã diz «Língua: PT». A lista dá a mesma
   página em cada língua (o caminho sem prefixo), com o nome de cada uma nela própria (translate="no": a tradução automática
   do navegador não os muda), e a da página marcada e com o «certo». */
const NOMES_DAS_LINGUAS = { pt: 'Português', en: 'English', fr: 'Français' };
const seletorDeLinguas = (L, caminho) => `<nav class="linguas" aria-label="${esc(L.t('Língua'))}"><details>`
  + `<summary>${icone('globo', 'icone icone--pequeno')}<span class="so-leitor">${esc(L.t('Língua:'))} </span>${L.lingua.toUpperCase()}${icone('abaixo', 'icone linguas__seta')}</summary>`
  + `<ul class="linguas__lista" translate="no">${LINGUAS.map((l) => `<li><a href="${url(PREFIXO[l] + caminho)}"${l === L.lingua ? ' aria-current="true"' : ''} hreflang="${HTML_LANG[l]}" lang="${HTML_LANG[l]}">${NOMES_DAS_LINGUAS[l]}${l === L.lingua ? icone('certo', 'icone icone--pequeno') : ''}</a></li>`).join('')}</ul>`
  + '</details></nav>';

/* O AVISO DO TOPO. O 1.º (o Samuel a 5 dez 2026) era o do Natal: encomendas até 13 dez. O de agora (o Samuel a 19 dez
   2026): as encomendas feitas a partir de 19 dez só seguem a partir de 4 jan, numa janela «do género do print» (a da
   devir.pt: uma caixa ao meio, à entrada, com o logótipo, o aviso, as Boas Festas e um X).
   - A faixa fica por cima do topo em todas as páginas (sai com a página a descer). Assim o aviso também está no
     carrinho e no finalizar, depois de a janela fechar.
   - A janela abre à entrada, uma vez por separador (o site.js, «A janela do aviso»). Fecha no X, no botão, no Esc e num
     clique fora (o data-fechar e o clique fora são os de todos os diálogos).
   Acabam à meia-noite de 4 jan 2027 em Lisboa (que no inverno é UTC). Muda-se a pedido, aqui: não está no painel,
   porque é um aviso que só muda de longe a longe. O site só se constrói quando alguém publica, por isso uma página
   feita antes do fim e aberta depois tira a faixa e a janela logo (o script em linha a seguir a elas, antes do
   primeiro desenho e antes do site.js). */
export const AVISO_ATE = Date.parse('2027-01-04T00:00:00Z');
export function avisoDoTopo(L, loja, agora = Date.now()) {
  if (agora >= AVISO_ATE) return '';
  const t = L.t;
  const frase = esc(t('As encomendas feitas a partir de 19 de dezembro só são enviadas a partir de 4 de janeiro.'));
  return `<div class="aviso-topo" role="region" aria-label="${esc(t('Aviso'))}"><p class="contentor">${frase}</p></div>
<dialog class="caixa aviso-janela" id="aviso-janela" aria-labelledby="aviso-janela-titulo" aria-describedby="aviso-janela-texto" data-aviso-janela>
  <button class="redondo aviso-janela__fechar" type="button" data-fechar aria-label="${esc(t('Fechar'))}">${icone('fechar')}</button>
  ${logotipo(132, 'logotipo aviso-janela__logo')}
  <h2 id="aviso-janela-titulo">${esc(t('Envios em pausa'))}</h2>
  <p id="aviso-janela-texto">${frase}</p>
  <p>${esc(t('Boas Festas e um Feliz Ano Novo!'))}</p>
  <button class="botao botao--cheio" type="button" data-fechar autofocus>${esc(t('Continuar a ver'))}</button>
</dialog>
<script>if(Date.now()>=${AVISO_ATE}){const s=document.currentScript;s.previousElementSibling.remove();s.previousElementSibling.remove()}</script>
`;
}

export function pagina({ loja, versao, versaoIcone, api = '', L, caminho, titulo, tituloSeo, descricao, corpo, imagem, jsonld = [], semRodape = false, indexar = true, menu = [SOBRE_NOS] }) {
  // a página 404 serve qualquer morada que não existe: não tem uma morada sua para dizer ao Google
  const t = L.t;
  const sem404 = (html) => (caminho === '/404.html' ? '' : html);
  // um nome comprido (os produtos têm os nomes que a dona escreve) vai sem « · Franja Kids»: o Google corta
  // o título a ~60 caracteres e já mostra o nome do site por cima do resultado
  const base = tituloSeo || titulo;
  const tituloCompleto = caminho === '/' ? `${loja.nome} · ${TITULO_INICIO[L.lingua]}` : `${base} · ${loja.nome}`.length > 65 ? base : `${base} · ${loja.nome}`;
  return `<!doctype html>
<html lang="${HTML_LANG[L.lingua]}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<script>document.documentElement.classList.add('js')</script>
<style>@media (prefers-reduced-motion: no-preference) { @view-transition { navigation: auto; } }</style>
<title>${esc(tituloCompleto)}</title>
<meta name="description" content="${esc(descricao || loja.descricao)}">
${robots(indexar)}${caminho === '/' ? Object.entries(VERIFICACOES).map(([n, v]) => `<meta name="${n}" content="${v}">\n`).join('') : ''}${sem404(`<link rel="canonical" href="${absoluto(L.prefixo + caminho)}">${LINGUAS.map((l) => `\n<link rel="alternate" hreflang="${HTML_LANG[l]}" href="${absoluto(PREFIXO[l] + caminho)}">`).join('')}\n<link rel="alternate" hreflang="x-default" href="${absoluto(caminho)}">`)}
<meta name="theme-color" content="#F7EEDF">
<meta property="og:type" content="website">
<meta property="og:locale" content="${OG_LOCALE[L.lingua]}">
<meta property="og:site_name" content="${esc(loja.nome)}">
<meta property="og:title" content="${esc(tituloCompleto)}">
<meta property="og:description" content="${esc(descricao || loja.descricao)}">
${sem404(`<meta property="og:url" content="${absoluto(L.prefixo + caminho)}">`)}
${imagemDePartilha(imagem, L)}
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="${url('/assets/marca/icone-32.png')}?v=${versaoIcone}" sizes="32x32">
<link rel="apple-touch-icon" href="${url('/assets/marca/icone-180.png')}?v=${versaoIcone}">
<link rel="preload" href="${url('/assets/fontes/varela-round-400.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${url('/assets/fontes/figtree-400-700.woff2')}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${url('/assets/fontes/fontes.css')}">
<link rel="stylesheet" href="${url('/assets/css/site.css')}?v=${versao}">
${jsonld.map(ld).join('\n')}
</head>
<body data-base="${BASE_ATTR()}" data-api="${esc(api)}" data-lingua="${L.lingua}">
<a class="saltar" href="#conteudo">${esc(t('Saltar para o conteúdo'))}</a>
${avisoDoTopo(L, loja)}<header class="topo">
  <div class="contentor topo__barra">
    <a class="topo__marca" href="${L.url('/')}" aria-label="${esc(t('Franja Kids, início'))}">${logotipo(92)}</a>
    <div class="topo__accoes">
      ${seletorDeLinguas(L, caminho)}
      <a class="topo__procura" href="${L.url('/procurar/')}">${icone('procurar', 'icone icone--pequeno')}<span>${esc(t('Procurar'))}</span></a>
      <a class="redondo topo__procurar" href="${L.url('/procurar/')}" aria-label="${esc(t('Procurar'))}">${icone('procurar')}</a>
      <a class="redondo topo__saco" href="${L.url('/carrinho/')}" aria-label="${esc(t('Carrinho'))}" data-carrinho-ligacao>${icone('saco')}<span class="topo__conta" data-carrinho-conta hidden></span></a>
      <button class="redondo topo__menu" type="button" data-menu aria-expanded="false" aria-controls="menu-telemovel">${icone('menu', 'icone icone--abrir')}${icone('fechar', 'icone icone--fechar')}<span class="so-leitor">${esc(t('Menu'))}</span></button>
    </div>
  </div>
  <nav class="topo__nav" aria-label="${esc(t('Principal'))}">${menuDoTopo(menu, caminho, L)}</nav>
</header>
<nav id="menu-telemovel" class="menu-telemovel" aria-label="${esc(t('Principal'))}" hidden>
  ${menuDoTelemovel(menu, caminho, L)}
  <div class="contentor menu-telemovel__fim"><a href="https://www.instagram.com/${loja.instagram}/">${icone('instagram', 'icone icone--pequeno')}@${loja.instagram}</a><a href="${L.url('/contactos/')}">${esc(t('Contactos'))}</a></div>
</nav>
<script>/* o número do carrinho já no primeiro desenho (a passagem entre páginas não pisca); o site.js mantém-no. A chave é a do site.js (CHAVE). */try{const n=(JSON.parse(localStorage.getItem('franja:carrinho:v2'))||[]).reduce((s,i)=>s+(i&&typeof i==='object'&&typeof i.slug==='string'&&i.slug?Math.min(20,Math.max(1,Math.floor(Number(i.qtd))||1)):0),0);if(n>0){const b=document.querySelector('[data-carrinho-conta]');b.textContent=n;b.hidden=false}}catch(e){}</script>

<main id="conteudo">
${corpo}
</main>
${semRodape ? '' : rodape(loja, menu, L)}
<dialog class="gaveta" id="gaveta" aria-labelledby="gaveta-titulo">
  <div class="gaveta__topo"><h2 id="gaveta-titulo">${esc(t('Juntámos ao carrinho'))}</h2><button class="redondo" type="button" data-fechar aria-label="${esc(t('Fechar'))}">${icone('fechar')}</button></div>
  <div class="gaveta__corpo" data-gaveta-corpo></div>
  <div class="gaveta__fim">
    <p class="progresso" data-progresso></p>
    <a class="botao botao--cheio" href="${L.url('/carrinho/')}">${esc(t('Ver o carrinho'))}</a>
    <button class="botao botao--linha" type="button" data-fechar>${esc(t('Continuar a ver'))}</button>
  </div>
</dialog>
<p class="so-leitor" aria-live="polite" data-anuncio></p>
<script src="${url('/assets/js/site.js')}?v=${versao}" defer></script>
</body>
</html>
`;
}

// O BASE vai no body para o JavaScript montar caminhos (fotografias e ligações do carrinho).
const BASE_ATTR = () => esc(url(''));

/* O Livro de Reclamações (legal-comum, que só tem português e não muda): o nome da plataforma fica em português, e o
   «(abre numa nova janela)» que o leitor de ecrã lê vai na língua da página. */
const NOVA_JANELA = '<span class="lr-sr"> (abre numa nova janela)</span>';
const livro = (L) => (L.lingua === 'pt' ? livroReclamacoes()
  : livroReclamacoes().replace(NOVA_JANELA, `<span class="lr-sr" lang="${HTML_LANG[L.lingua]}"> ${esc(L.t('(abre numa nova janela)'))}</span>`));

export function rodape(loja, menu = [], L) {
  const t = L.t;
  return `<footer class="rodape">
  <div class="contentor rodape__grelha">
    <div class="rodape__marca">
      <a href="${L.url('/')}" aria-label="${esc(t('Franja Kids, início'))}">${logotipo(140, 'logotipo logotipo--rodape')}</a>
      <p>${L.ch(loja, 'slogan', loja.slogan)}</p>
      <div class="rodape__redes">
        <a class="redondo" href="https://www.instagram.com/${loja.instagram}/" aria-label="${esc(t('Instagram da Franja Kids'))}">${icone('instagram')}</a>
        <a class="redondo" href="https://ig.me/m/${loja.instagram}" aria-label="${esc(t('Enviar uma mensagem'))}">${icone('mensagem')}</a>
      </div>
    </div>
    <nav class="rodape__coluna" aria-labelledby="rodape-loja">
      <h2 id="rodape-loja">${esc(t('Loja'))}</h2>
      <ul>${menu.filter((m) => m.id).map((m) => `<li><a href="${L.url(m.href)}">${esc(m.nome)}</a></li>`).join('')}<li><a href="${L.url('/procurar/')}">${esc(t('Procurar'))}</a></li></ul>
    </nav>
    <nav class="rodape__coluna" aria-labelledby="rodape-ajuda">
      <h2 id="rodape-ajuda">${esc(t('Ajuda'))}</h2>
      <ul><li><a href="${L.url('/como-funciona/')}">${esc(t('Como funciona'))}</a></li><li><a href="${L.url('/envios/')}">${esc(t('Envios e prazos'))}</a></li><li><a href="${L.url('/trocas-e-devolucoes/')}">${esc(t('Trocas e devoluções'))}</a></li><li><a href="${L.url('/contactos/')}">${esc(t('Contactos'))}</a></li><li><a href="${L.url('/informacoes-legais/')}">${esc(t('Informações legais'))}</a></li></ul>
    </nav>
  </div>
  <div class="contentor rodape__legal">
    <p>© ${new Date().getFullYear()} ${esc(loja.nome)}</p>
    <ul>
      <li><a href="${L.url('/termos/')}">${esc(t('Termos e condições'))}</a></li>
      <li><a href="${L.url('/privacidade/')}">${esc(t('Política de privacidade'))}</a></li>
      <li>${livro(L)}</li>
    </ul>
  </div>
  ${assinatura({ lingua: L.lingua })}
</footer>`;
}
