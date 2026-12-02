// O QUE O GOOGLE LÊ: os títulos e as descrições das páginas de linha, de categoria e de ocasião, a frase de
// abertura de cada uma, e os dados estruturados (JSON-LD) da loja, do site, das migalhas e dos produtos.
//
// As linhas, as categorias e as ocasiões são fixas: o painel muda-lhes os nomes, não os ids (regras.mjs,
// mudancasBloqueadas). Por isso as frases daqui podem ser escritas à mão. Um id que não esteja aqui usa o
// nome e a frase do catálogo.
//
// Os títulos vão sem « · Franja Kids», que o layout junta. O testar.mjs confere que nenhum título passa de
// 65 caracteres e que as descrições ficam entre 50 e 160.
import { absoluto, fotoJpg } from './util.mjs';
import { precoMinimo } from './lib/regras.mjs';
import { criarContextoDeLingua } from './i18n/contexto.mjs';
import { HTML_LANG } from './i18n/frases.mjs';

const PT = criarContextoDeLingua('pt');

export const TITULO_INICIO = {
  pt: 'Roupa e presentes personalizados para bebé',
  en: 'Personalised clothes and gifts for babies',
  fr: 'Vêtements et cadeaux personnalisés pour bébé',
};

/* A posse do site nos motores de busca (10 nov 2026), na página inicial: o Google Search Console (propriedade
   «https://franjakids.com/», conta renato.lima.valente@gmail.com) e o Bing Webmaster Tools (a conta do Renato,
   entrada com o Google; o código é o da conta, o mesmo da Mimices). Tirar uma delas desvalida a propriedade. */
export const VERIFICACOES = Object.freeze({
  'google-site-verification': 'jw1EH9YxON3Q3i3G1Ode_bT4Dt04dntD07s0Kyf06yo',
  'msvalidate.01': 'DE1BA388910A8DC62D873CAEEF7B2BB8',
});

/* A chave do IndexNow (22 nov 2026): avisa o Bing (e quem partilha a rede: Yandex, Seznam, Naver) de que as páginas
   mudaram. É pública por desenho: o build escreve-a em /<chave>.txt, e é assim que se prova quem manda no domínio.
   O envio faz-se com scripts/indexnow.mjs, depois de publicar em produção. */
export const INDEXNOW = 'e86004be6e1174843d06829d5429f2b4';

/* OS TÍTULOS PARA O GOOGLE das secções do menu e das suas categorias (o <title>; a descrição é a `frase` de cada
   uma, no content/catalogo.json, que a dona muda no painel). Uma secção ou uma categoria que não está aqui (uma que
   a dona juntou) leva o nome dela, com a secção: «Gorros · Personalizados». */
export const SECCOES = {
  bebe: {
    titulo: 'Roupa de bebé, mantas e primeira roupinha', descricao: 'Bodies e babygrows, conjuntos de malha, mantas, toalhas e a bolsa da primeira roupinha, para os primeiros dias do bebé.',
    en: { titulo: 'Baby clothes, blankets and first outfit', descricao: 'Bodies and babygrows, knitted sets, blankets, towels and the first outfit bag, for your baby’s first days.' },
    fr: { titulo: 'Vêtements de bébé, couvertures, première tenue', descricao: 'Bodies et babygrows, ensembles en maille, couvertures, serviettes et la pochette de la première tenue, pour les premiers jours de bébé.' },
  },
  personalizados: {
    titulo: 'Personalizados para bebé com nome', descricao: 'Bodies, babygrows, babetes e toalhas com o nome, a data ou a frase que escolheres, feitos por encomenda.',
    en: { titulo: 'Personalised baby items with a name', descricao: 'Bodies, babygrows, bibs and towels with the name, date or phrase you choose, made to order.' },
    fr: { titulo: 'Articles de bébé personnalisés avec prénom', descricao: 'Bodies, babygrows, bavoirs et serviettes avec le prénom, la date ou la phrase de votre choix, faits sur commande.' },
  },
  'crianca-e-familia': {
    titulo: 'T-shirts e sweatshirts personalizadas', descricao: 'T-shirts, sweatshirts e conjuntos a combinar, com o nome ou a frase que escolheres, para crianças e adultos.',
    en: { titulo: 'Personalised T-shirts and sweatshirts', descricao: 'T-shirts, sweatshirts and matching sets, with the name or phrase you choose, for children and adults.' },
    fr: { titulo: 'T-shirts et sweatshirts personnalisés', descricao: 'T-shirts, sweatshirts et ensembles assortis, avec le prénom ou la phrase de votre choix, pour enfants et adultes.' },
  },
  presentes: {
    titulo: 'Presentes personalizados para bebés e família', descricao: 'Para anunciar a gravidez, convidar os padrinhos, surpreender os avós e celebrar o nascimento: presentes com a frase que escolheres.',
    en: { titulo: 'Personalised gifts for babies and families', descricao: 'To announce a pregnancy, ask the godparents, surprise the grandparents and celebrate a birth: gifts with the phrase you choose.' },
    fr: { titulo: 'Cadeaux personnalisés pour bébés et familles', descricao: 'Pour annoncer une grossesse, demander aux parrains, surprendre les grands-parents et fêter une naissance\u00a0: cadeaux avec la phrase de votre choix.' },
  },
  colecoes: {
    titulo: 'Coleções: Natal, Dia da Mãe, Dia do Pai e mais',
    en: { titulo: 'Collections: Christmas, Mother’s Day, Father’s Day' },
    fr: { titulo: 'Collections\u00a0: Noël, fête des Mères, fête des Pères' },
  },
  promocoes: {
    titulo: 'Promoções e últimas unidades',
    en: { titulo: 'Sale and last items in stock' },
    fr: { titulo: 'Promotions et dernières pièces' },
  },
};
/** O título e a descrição de uma secção, na língua (o português está na própria entrada); {} se não está escrita à mão. */
export const seccaoSeo = (id, lingua) => (lingua === 'pt' ? SECCOES[id] : SECCOES[id]?.[lingua]) || {};
/* Os títulos das categorias, por língua. */
export const TITULOS = {
  pt: {
    'personalizados/bodies': 'Bodies personalizados para bebé',
    'personalizados/babygrows': 'Babygrows personalizados com nome',
    'personalizados/babetes': 'Babetes personalizados',
    'personalizados/toalhas-de-banho': 'Toalhas de banho personalizadas com nome',
    'crianca-e-familia/t-shirts-de-crianca': 'T-shirts de criança personalizadas',
    'crianca-e-familia/t-shirts-de-adulto': 'T-shirts de adulto personalizadas',
    'crianca-e-familia/sweatshirts-de-crianca': 'Sweatshirts de criança personalizadas',
    'crianca-e-familia/sweatshirts-de-adulto': 'Sweatshirts de adulto personalizadas',
    'bebe/primeira-roupinha': 'Bolsa da primeira roupinha',
    'bebe/conjuntos-de-malha': 'Conjuntos de malha para bebé',
    'bebe/mantas-e-cobertores': 'Mantas e cobertores para bebé',
    'presentes/anunciar-gravidez': 'Anúncio de gravidez: bodies e presentes',
    'presentes/padrinhos': 'Pedido aos padrinhos: bodies e caixas surpresa',
    'presentes/avos-e-bisavos': 'Presentes personalizados para os avós',
    'presentes/papas': 'Presentes personalizados para o pai',
    'presentes/irmaos': 'T-shirts e bodies para irmãos',
    'presentes/caixas-presente': 'Caixas surpresa personalizadas',
    'colecoes/entre-paises': 'Bodies para bebés de dois países',
    'colecoes/natal': 'Personalizados de Natal para bebé e família',
    'colecoes/dia-da-mae': 'Presentes para o Dia da Mãe',
    'colecoes/dia-do-pai': 'Presentes para o Dia do Pai',
    // as do menu novo (20 nov 2026) que ainda não tinham título: o que as pessoas escrevem no Google (as sugestões da
    // pesquisa a 22 nov: «babygrow personalizado com nome», «toalha bebé personalizada com nome», «body anúncio
    // gravidez», «t-shirts personalizadas pai e filho»)
    'bebe/bodies-e-babygrows': 'Bodies e babygrows para bebé',
    'bebe/lencois-de-cama': 'Lençóis para cama de bebé',
    'bebe/toalhas-de-banho-e-fraldinhas': 'Toalhas de banho e fraldinhas para bebé',
    'personalizados/fraldinhas': 'Fraldinhas personalizadas com nome',
    'personalizados/gorros': 'Gorros personalizados para bebé',
    'personalizados/tapa-ovos': 'Tapa-ovos personalizados para bebé',
    'crianca-e-familia/conjuntos-a-combinar': 'Conjuntos personalizados para pais e filhos',
    'presentes/nascimento': 'Presentes de nascimento personalizados',
    'colecoes/baby-2027': 'Baby 2027: bodies para anunciar a gravidez',
    'colecoes/desporto-e-clubes': 'Personalizados de desporto e clubes',
    'promocoes/ultimas-unidades': 'Últimas unidades em promoção',
  },
  en: {
    'personalizados/bodies': 'Personalised baby bodies',
    'personalizados/babygrows': 'Personalised babygrows with a name',
    'personalizados/babetes': 'Personalised bibs',
    'personalizados/toalhas-de-banho': 'Personalised bath towels with a name',
    'crianca-e-familia/t-shirts-de-crianca': 'Personalised children’s T-shirts',
    'crianca-e-familia/t-shirts-de-adulto': 'Personalised adult T-shirts',
    'crianca-e-familia/sweatshirts-de-crianca': 'Personalised children’s sweatshirts',
    'crianca-e-familia/sweatshirts-de-adulto': 'Personalised adult sweatshirts',
    'bebe/primeira-roupinha': 'First outfit bag',
    'bebe/conjuntos-de-malha': 'Knitted sets for babies',
    'bebe/mantas-e-cobertores': 'Baby blankets and throws',
    'presentes/anunciar-gravidez': 'Pregnancy announcement: bodies and gifts',
    'presentes/padrinhos': 'Godparent proposal: bodies and surprise boxes',
    'presentes/avos-e-bisavos': 'Personalised gifts for grandparents',
    'presentes/papas': 'Personalised gifts for dad',
    'presentes/irmaos': 'T-shirts and bodies for siblings',
    'presentes/caixas-presente': 'Personalised surprise boxes',
    'colecoes/entre-paises': 'Bodies for babies from two countries',
    'colecoes/natal': 'Personalised Christmas items for baby and family',
    'colecoes/dia-da-mae': 'Gifts for Mother’s Day',
    'colecoes/dia-do-pai': 'Gifts for Father’s Day',
    'bebe/bodies-e-babygrows': 'Bodies and babygrows for babies',
    'bebe/lencois-de-cama': 'Cot sheets for babies',
    'bebe/toalhas-de-banho-e-fraldinhas': 'Bath towels and burp cloths for babies',
    'personalizados/fraldinhas': 'Personalised burp cloths with a name',
    'personalizados/gorros': 'Personalised baby beanies',
    'crianca-e-familia/conjuntos-a-combinar': 'Personalised matching sets for parents and kids',
    'presentes/nascimento': 'Personalised new baby gifts',
    'colecoes/baby-2027': 'Baby 2027: bodies to announce a pregnancy',
    'colecoes/desporto-e-clubes': 'Personalised sports and club items',
    'promocoes/ultimas-unidades': 'Last items on sale',
  },
  fr: {
    'personalizados/bodies': 'Bodies personnalisés pour bébé',
    'personalizados/babygrows': 'Babygrows personnalisés avec prénom',
    'personalizados/babetes': 'Bavoirs personnalisés',
    'personalizados/toalhas-de-banho': 'Serviettes de bain personnalisées avec prénom',
    'crianca-e-familia/t-shirts-de-crianca': 'T-shirts personnalisés pour enfant',
    'crianca-e-familia/t-shirts-de-adulto': 'T-shirts personnalisés pour adulte',
    'crianca-e-familia/sweatshirts-de-crianca': 'Sweatshirts personnalisés pour enfant',
    'crianca-e-familia/sweatshirts-de-adulto': 'Sweatshirts personnalisés pour adulte',
    'bebe/primeira-roupinha': 'Pochette de la première tenue',
    'bebe/conjuntos-de-malha': 'Ensembles en maille pour bébé',
    'bebe/mantas-e-cobertores': 'Couvertures pour bébé',
    'presentes/anunciar-gravidez': 'Annonce de grossesse\u00a0: bodies et cadeaux',
    'presentes/padrinhos': 'Demande aux parrains\u00a0: bodies et coffrets surprise',
    'presentes/avos-e-bisavos': 'Cadeaux personnalisés pour les grands-parents',
    'presentes/papas': 'Cadeaux personnalisés pour papa',
    'presentes/irmaos': 'T-shirts et bodies pour frères et sœurs',
    'presentes/caixas-presente': 'Coffrets surprise personnalisés',
    'colecoes/entre-paises': 'Bodies pour bébés de deux pays',
    'colecoes/natal': 'Personnalisés de Noël pour bébé et famille',
    'colecoes/dia-da-mae': 'Cadeaux pour la fête des Mères',
    'colecoes/dia-do-pai': 'Cadeaux pour la fête des Pères',
    'bebe/bodies-e-babygrows': 'Bodies et babygrows pour bébé',
    'bebe/lencois-de-cama': 'Draps pour lit de bébé',
    'bebe/toalhas-de-banho-e-fraldinhas': 'Serviettes de bain et langes pour bébé',
    'personalizados/fraldinhas': 'Langes personnalisés avec prénom',
    'personalizados/gorros': 'Bonnets personnalisés pour bébé',
    'crianca-e-familia/conjuntos-a-combinar': 'Ensembles personnalisés parents-enfants',
    'presentes/nascimento': 'Cadeaux de naissance personnalisés',
    'colecoes/baby-2027': 'Baby 2027\u00a0: bodies pour annoncer la grossesse',
    'colecoes/desporto-e-clubes': 'Personnalisés sport et clubs',
    'promocoes/ultimas-unidades': 'Dernières pièces en promotion',
  },
};

/* O <title> de uma ficha (22 nov 2026). O que as pessoas escrevem é «body personalizado», «babygrow personalizado com
   nome»… (as sugestões da pesquisa do Google). Fica a primeira destas que cabe nos 65 caracteres:
   1) o nome e o título da categoria: «Body «Preparem o colinho» · Bodies personalizados para bebé» (a principal; num
      artigo personalizável, uma dos Personalizados com título passa à frente);
   2) num artigo que se personaliza, o tipo de peça com «personalizado/a»: «Body personalizado «Aceitas ser meu
      padrinho?»» (só os tipos de PERSONALIZADO, que dizem o género);
   3) o nome.
   Um nome que já diz «personaliz…» fica como está. O layout junta « · Franja Kids» quando ainda cabe.
   Em inglês e em francês: o nome na língua da página e o título da categoria nessa língua (a 1.ª forma), ou o nome;
   a 2.ª forma é do português (o tipo de peça e o género). */
const PERSONALIZADO = {
  Body: 'personalizado', Babygrow: 'personalizado', Babete: 'personalizado', Gorro: 'personalizado', Conjunto: 'personalizado',
  'T-shirt': 'personalizada', Sweatshirt: 'personalizada', Camisola: 'personalizada', Toalha: 'personalizada',
  Fraldinha: 'personalizada', Manta: 'personalizada', Caixa: 'personalizada', Placa: 'personalizada', Bolsa: 'personalizada',
};
export function tituloDoProduto(p, L = PT) {
  const titulos = TITULOS[L.lingua];
  const nome = String(L.c(p, 'nome', p.nome) ?? '').trim();
  if (/personali[sz]|personnalis/i.test(nome)) return nome;
  const comTitulo = (p._categorias || p.categorias || []).filter((k) => titulos[k]);
  const escolhida = (p._pers && comTitulo.find((k) => k.startsWith('personalizados/'))) || comTitulo[0];
  const tipo = nome.split(/\s/)[0];
  const candidatos = [
    escolhida && `${nome} · ${titulos[escolhida]}`,
    L.lingua === 'pt' && p._pers && PERSONALIZADO[tipo] && `${tipo} ${PERSONALIZADO[tipo]}${nome.slice(tipo.length)}`,
  ];
  return candidatos.find((c) => c && c.length <= 65) || nome;
}

export function resumir(texto, max = 155) {
  const t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max - 1);
  return corte.slice(0, corte.lastIndexOf(' ')).replace(/[,;:.\s]+$/, '') + '…';
}

/** A descrição de um produto: o resumo dele (na língua da página), e o que vale para todos se o resumo for curto. */
export function descricaoDoProduto(p, L = PT) {
  const r = String(L.c(p, 'resumo', p.resumo) ?? '').trim();
  // sem género (o produto pode ser «o body» ou «a toalha»)
  const fim = p._pers ? L.t('A Franja Kids faz por encomenda, com o nome ou a frase que escolheres.') : p._porEncomenda === false ? L.t('Da Franja Kids, com envio para todo o país.') : L.t('A Franja Kids faz por encomenda e envia para todo o país.');
  return resumir(r.length < 110 ? `${r}${r && !/[.!?…]$/.test(r) ? '.' : ''} ${fim}`.trim() : r);
}

// ── Dados estruturados (schema.org) ─────────────────────────────────────────
const id = (marca) => absoluto('/') + '#' + marca;
// os endereços de uma página, na língua: o prefixo (/en, /fr) antes do caminho
const endereco = (L, caminho) => absoluto(L.prefixo + caminho);

/* As devoluções (Trocas e devoluções; a legal-comum: DL 24/2014). A livre resolução é de 14 dias, por correio, e
   quem paga os portes da devolução não vai aqui: as páginas não o dizem, e sem o dizer a lei põe-nos na loja
   (art. 13.º; a revisão de 20 nov 2026). Os artigos de personalização OBRIGATÓRIA não têm livre resolução (art. 17.º,
   n.º 1, c)): têm a política própria no Offer. */
const LINK_DEVOLUCOES = (L) => endereco(L, '/trocas-e-devolucoes/');
const devolucoes = (L) => ({
  '@type': 'MerchantReturnPolicy', applicableCountry: 'PT', returnPolicyCountry: 'PT',
  returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow', merchantReturnDays: 14,
  returnMethod: 'https://schema.org/ReturnByMail',
  merchantReturnLink: LINK_DEVOLUCOES(L),
});
const semDevolucao = (L) => ({
  '@type': 'MerchantReturnPolicy', applicableCountry: 'PT', returnPolicyCountry: 'PT',
  returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted', merchantReturnLink: LINK_DEVOLUCOES(L),
});

/** O site (o nome que o Google mostra por cima dos resultados), na língua da página. */
export const ldSite = (loja, L = PT) => ({
  '@context': 'https://schema.org', '@type': 'WebSite', '@id': id('site'), name: loja.nome,
  // a forma colada, como se escreve no Instagram e no domínio (o Google aprende o nome do site por aqui)
  alternateName: loja.nome.replace(/\s+/g, ''), url: endereco(L, '/'),
  inLanguage: HTML_LANG[L.lingua], publisher: { '@id': id('loja') },
});

/** A loja. Os dados da empresa só entram quando a dona os escreve (em produção são obrigatórios). */
export function ldLoja(loja, L = PT) {
  const e = loja.empresa || {};
  const so = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const nif = so(e.nif)?.replace(/\s/g, '');
  // «…, 4100-083 Porto»: o código postal e a localidade vêm no fim da morada (a da empresa; o levantamento é noutro sítio)
  const cp = so(e.morada)?.match(/^(.+?),?\s+(\d{4}-\d{3})\s+(.+)$/);
  return {
    '@context': 'https://schema.org', '@type': 'OnlineStore', '@id': id('loja'), name: loja.nome, url: endereco(L, '/'), inLanguage: HTML_LANG[L.lingua],
    logo: absoluto('/assets/marca/logotipo-640.png'), description: L.c(loja, 'descricao', loja.descricao),
    sameAs: [`https://www.instagram.com/${loja.instagram}/`],
    address: { '@type': 'PostalAddress', ...(cp ? { streetAddress: cp[1], postalCode: cp[2], addressLocality: cp[3] } : { ...(so(e.morada) ? { streetAddress: so(e.morada) } : {}), addressLocality: loja.entrega.concelho }), addressCountry: 'PT' },
    ...(so(e.nome) ? { legalName: so(e.nome) } : {}),
    ...(nif ? { vatID: 'PT' + nif } : {}),
    ...(so(e.email) ? { email: so(e.email) } : {}),
    ...(so(e.telefone) ? { telephone: so(e.telefone) } : {}),
    hasMerchantReturnPolicy: devolucoes(L),
  };
}

/** As migalhas: [[nome, caminho], …], da raiz à página; os nomes na língua da página e os caminhos sem o prefixo. */
export const ldMigalhas = (itens, L = PT) => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList', inLanguage: HTML_LANG[L.lingua],
  itemListElement: itens.map(([name, caminho], i) => ({ '@type': 'ListItem', position: i + 1, name, item: endereco(L, caminho) })),
});

/* Um produto com preço (sem preço não há Offer, e em produção ele nem está no site). Para as fichas de comerciante do
   Google: InStock e não MadeToOrder (que não é aceite; tudo aqui é feito por encomenda e está sempre à venda),
   NewCondition, o sku, até 6 fotografias, e o preço que a ficha mostra (o mais baixo que se pode pagar). */
export function ldProduto({ loja, catalogo = {} }, p, L = PT) {
  const pagina = absoluto(`/produtos/${p.slug}/`); // o @id é o mesmo nas três línguas
  const paginaDaLingua = endereco(L, `/produtos/${p.slug}/`);
  const categoria = p._nomeCategoria && p._categorias?.[0] ? L.c(catalogo, `seccoes.${p._categorias[0].replace('/', '.')}.nome`, p._nomeCategoria) : p._nomeCategoria;
  const preco = precoMinimo(p, p._tamanhos);
  /* Os portes para Portugal (o continente; as ilhas custam o mesmo hoje), para as fichas de comerciante do Google: só
     quando a dona os escreveu. Com o preço acima do limiar, grátis. */
  const continente = (loja.entrega?.zonas || []).find((z) => z.id === 'continente');
  const gratis = loja.entrega?.gratisAPartirDe;
  const portes = typeof continente?.portes === 'number' ? (typeof gratis === 'number' && preco >= gratis ? 0 : continente.portes) : null;
  return {
    '@context': 'https://schema.org', '@type': 'Product', '@id': pagina + '#produto', name: L.c(p, 'nome', p.nome), inLanguage: HTML_LANG[L.lingua],
    description: descricaoDoProduto(p, L), sku: p.slug, ...(categoria ? { category: categoria } : {}),
    image: p.fotos.slice(0, 6).map(fotoJpg).filter(Boolean), brand: { '@type': 'Brand', name: loja.nome },
    offers: {
      '@type': 'Offer', url: paginaDaLingua, price: preco.toFixed(2), priceCurrency: 'EUR',
      availability: p._esgotado ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock', itemCondition: 'https://schema.org/NewCondition',
      seller: { '@id': id('loja') },
      ...(portes != null ? { shippingDetails: { '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: portes.toFixed(2), currency: 'EUR' }, shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'PT' } } } : {}),
      ...(p._pers?.obrigatoria ? { hasMerchantReturnPolicy: semDevolucao(L) } : {}),
    },
  };
}
