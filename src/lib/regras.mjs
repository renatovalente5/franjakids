/* AS REGRAS DOS DADOS DA FRANJA KIDS, NUM SÓ SÍTIO.
 *
 * Quatro leitores, e os quatro têm de ouvir o mesmo:
 *   · o gerador do site (src/build.mjs), antes de escrever as páginas;
 *   · o painel, no browser (o erro aparece por baixo do campo, antes de gravar);
 *   · o Worker do painel, ao gravar (recusa os problemas NOVOS que não sejam lembretes);
 *   · o Worker das encomendas (worker/encomendas/), que refaz as contas de cada encomenda.
 * O painel usa uma CÓPIA BYTE A BYTE deste ficheiro (estatico/js/regras.js no repositório
 * franjakids-painel), com um teste de SHA-256 que falha se divergirem. Por isso é um ES module
 * puro: nenhum import, nada de node:*, fs, process ou require. Corre tal e qual no browser, num
 * Worker e no Node. (A forma vem das regras da LF Mobile, que vieram da Mimices e da Pokóto.)
 *
 * CADA PROBLEMA TEM UMA CLASSE:
 *   · bloqueia   — a publicação pára e o site fica como estava. Só a estrutura (um JSON que não
 *                  se lê, um ficheiro sem a forma que o gerador precisa) e o que todas as páginas
 *                  usam (a marca, as zonas de entrega, as linhas da loja). Em PRODUÇÃO, também os
 *                  dados que a lei pede (identificação, NIF, morada, email — DL 7/2004, art. 10.º;
 *                  os portes — DL 24/2014, art. 4.º).
 *   · neutraliza — um produto, só na cópia que o gerador lê (o ficheiro do repositório não muda —
 *                  ver neutralizar()): sem nome, sem frase, sem fotografia, numa categoria que não
 *                  existe — e, em produção, sem preço — fica escondido do site; uma fotografia que
 *                  não existe não aparece. Um problema de UM produto nunca pára os outros.
 *   · avisa      — só aviso. No painel, os que não são lembrete são erro de campo (valor fora da
 *                  lista, número fora dos limites, texto comprido de mais): o painel não os deixa
 *                  gravar. Os LEMBRETES (lembrete: true) não são erro de ninguém: o painel grava na
 *                  mesma e mostra-os no Início.
 *
 * dados = {
 *   loja:     texto | objecto | null,               content/loja.json
 *   catalogo: texto | objecto | null,               content/catalogo.json
 *   fotos:    texto | objecto | null,               content/fotos.json
 *   artigos:  { <nome>: texto | objecto | null },   content/produtos/<nome>.json
 *   ficheirosFotos: [nome],  os nomes (sem .jpg) dos ficheiros em media/fotos/
 * }
 *   <nome> é o nome do ficheiro sem «.json», que é o endereço da página (/produtos/<nome>/).
 *   texto = o conteúdo do ficheiro; null = não existe. Uma chave de topo AUSENTE não se confere (o
 *   painel pode conferir só um produto); presente e null é «falta o ficheiro».
 *   (Os produtos chamam-se «artigos» no código, como nos outros painéis; no ecrã são «Produtos».)
 *
 * problema = {
 *   classe:   'bloqueia' | 'neutraliza' | 'avisa',
 *   chave:    estável ('artigo:<slug>:<regra>', 'loja:<campo>[:<regra>]'…). O Worker compara as
 *             chaves do HEAD com as da gravação e recusa só as novas; por isso UMA CHAVE TEM SEMPRE
 *             A MESMA CLASSE (o que muda com a produção tem uma chave própria, com «:producao» ou
 *             «:previa»).
 *   ficheiro: o caminho do ficheiro;
 *   ecra:     o ecrã do painel onde se corrige («Produtos › Babygrow»);
 *   mensagem: para a dona, em português simples, sem caminhos de JSON;
 *   campo?:   o campo onde o painel mostra o erro ('preco', 'opcoes.0.nome');
 *   efeito?:  só nos «neutraliza»: 'esconder' | 'sem_fotografia';
 *   slug?, foto?, indice?, lembrete?
 * }
 *
 * «NÃO FOI DITO» E NULL SÃO O MESMO. E o vazio testa-se ANTES de converter: Number(null) é 0, e 0
 * é uma escolha (memória numero-zero-nao-e-nao-foi-dito).
 */

/* ------------------------------------------------------------------ */
/* Onde estão as coisas                                                */
/* ------------------------------------------------------------------ */

export const FICHEIROS = Object.freeze({
  loja: 'content/loja.json',
  catalogo: 'content/catalogo.json',
  fotos: 'content/fotos.json',
});
export const PASTAS = Object.freeze({ artigos: 'content/produtos', fotos: 'media/fotos' });
export const ficheiroDoArtigo = (nome) => `${PASTAS.artigos}/${nome}.json`;
export const ficheiroDaFoto = (nome) => `${PASTAS.fotos}/${nome}.jpg`;

/* As fotografias que as páginas usam pelo nome (a capa da página inicial, o «Do nosso Instagram»,
   o Sobre nós): estão em src/paginas.mjs e nunca saem da biblioteca. As das secções e das categorias
   vêm do content/catalogo.json; a de «A nossa história», do content/loja.json (fotoHistoria). */
export const FOTOS_FIXAS = Object.freeze(['vais-ser-avo', 'donas', 'ig-forro-fado', 'ig-sonho', 'ig-mapa', 'ig-maior-sonho', 'ig-coracao']);
/* A fotografia de «A nossa história» quando a loja não escolheu outra. */
export const FOTO_HISTORIA = 'mercadinho';

/* AS ZONAS DE ENTREGA (content/loja.json, entrega.zonas): sempre estas cinco, por esta ordem (o pedido
   da loja de 20 nov 2026: a União Europeia a parte, e os restantes países sob consulta). Os portes são
   da encomenda, não de cada produto. Os restantes países são sempre «sob consulta», e qualquer zona SEM
   portes (null) também: aparece no finalizar, mas não se encomenda no site (o finalizar leva ao Instagram
   e o Worker recusa), nos dois modos. O
   levantamento em mão não leva morada; a União Europeia leva o país de PAISES_UE. Os portes grátis
   valem só para Portugal continental. */
export const ZONAS = Object.freeze(['continente', 'ilhas', 'ue', 'estrangeiro', 'mao']);
export const NOMES_ZONAS = Object.freeze({ continente: 'Portugal continental', ilhas: 'Açores e Madeira', ue: 'União Europeia', estrangeiro: 'Restantes países', mao: 'Levantamento em mão' });
export const ZONA_GRATIS = 'continente';
export const zonaComMorada = (id) => id !== 'mao';
/* Sob consulta (os portes e o prazo combinam-se pelo Instagram, e a encomenda não se faz no site): os restantes
   países, sempre (o pedido da loja), e uma zona sem os portes escritos. */
export const ZONA_SEMPRE_SOB_CONSULTA = 'estrangeiro';
export const zonaSobConsulta = (z) => !(z !== null && typeof z === 'object' && z.id !== ZONA_SEMPRE_SOB_CONSULTA && typeof z.portes === 'number' && Number.isFinite(z.portes));
/* Os países da União Europeia, menos Portugal (que tem as suas zonas), pela ordem alfabética portuguesa. */
export const PAISES_UE = Object.freeze(['Alemanha', 'Áustria', 'Bélgica', 'Bulgária', 'Chéquia', 'Chipre', 'Croácia', 'Dinamarca', 'Eslováquia', 'Eslovénia', 'Espanha', 'Estónia', 'Finlândia', 'França', 'Grécia', 'Hungria', 'Irlanda', 'Itália', 'Letónia', 'Lituânia', 'Luxemburgo', 'Malta', 'Países Baixos', 'Polónia', 'Roménia', 'Suécia']);

/* Os campos de um produto, PELA ORDEM DO FORMULÁRIO. Uma chave nova entra por esta ordem
   (ordenarComo()); as que já estão no ficheiro ficam onde estão. */
export const CAMPOS_ARTIGO = Object.freeze([
  'nome', 'categorias', 'preco', 'resumo', 'frase', 'fotos',
  'tamanhos', 'suplementosTamanho', 'tamanhosEsgotados', 'cores', 'opcoes', 'personalizacao', 'detalhes',
  'destaque', 'publicado', 'esgotado', 'ordem',
]);
/* Sempre escritos pelo painel, com o valor explícito. Ausentes valem o valor por omissão (é o que
   o gerador faz). */
export const BOOLEANOS_ARTIGO = Object.freeze(['destaque', 'publicado']);
export const POR_OMISSAO = Object.freeze({ publicado: true, destaque: false, ordem: 500 });

export const NOMES_CAMPOS = Object.freeze({
  nome: 'Nome do produto', categorias: 'Categorias', preco: 'Preço', resumo: 'Frase curta', frase: 'Frase estampada', fotos: 'Fotografias',
  tamanhos: 'Tamanhos', suplementosTamanho: 'Acréscimos por tamanho', cores: 'Cores', opcoes: 'Escolhas', personalizacao: 'Personalização', detalhes: 'Detalhes',
  destaque: 'Em «Mais pedidos» na página inicial', publicado: 'Publicado no site', ordem: 'Posição na lista',
  esgotado: 'Esgotado', tamanhosEsgotados: 'Tamanhos esgotados', i18n: 'Traduções (EN · FR)',
});

/* ------------------------------------------------------------------ */
/* Limites                                                             */
/* ------------------------------------------------------------------ */

/* Os números: [mínimo, máximo]. */
export const LIMITES = Object.freeze({ preco: [0.01, 10000], suplemento: [0, 1000], portes: [0, 1000], gratis: [0, 10000], ordem: [0, 9999], max: [1, 200] });
/* Tamanhos máximos dos textos, em caracteres (e das listas, em linhas). */
export const TAMANHOS = Object.freeze({
  nome: 100, resumo: 300, fraseEstampada: 160, detalhes: 12, detalhe: 120,
  opcoes: 4, valores: 16, opcaoNome: 40, valorNome: 60,
  cores: 16, corNome: 30, categorias: 12, fotos: 12, nomeFoto: 120, alt: 300,
  rotulo: 60, pista: 100, opcional: 60,
  slogan: 120, descricao: 300, instagram: 30, producao: 60, preparacao: 60, prazo: 60, concelho: 60,
  empresaNome: 160, nif: 20, morada: 200, email: 160, telefone: 20, zonaNome: 60,
  seccoes: 10, itens: 24, seccaoNome: 40, itemNome: 50, frase: 200,
  conjuntos: 20, conjuntoNome: 60, tamanhoValores: 20, tamanhoValor: 30, paleta: 60,
});
/* O que o Worker do painel aceita gravar (recusa acima); aqui só se lembra, a partir de 80 %. */
export const TECTOS = Object.freeze({ artigoBytes: 64 * 1024, aviso: 0.8 });

/* As palavras que a lei só deixa usar com prova (Diretiva (UE) 2024/825, aplicável desde 27 set
   2026: alegações ambientais genéricas) e as certificações que a loja não nos mostrou. */
export const RE_ALEGACOES = /\b(ecol[óo]gic[oa]s?|sustent[áa]ve(l|is)|sustentabilidade|amig[oa]s? do ambiente|eco-?friendly|biodegrad[áa]ve(l|is)|neutr[oa]s? em carbono|certificad[oa]s?)\b/i;

/* Os modos da loja online: «encomenda» (o site regista a encomenda e a loja combina o pagamento
   com o cliente) e «online» (paga-se na Stripe, no próprio site). O Worker das encomendas lê o mesmo
   valor do catálogo publicado. */
export const MODOS_PAGAMENTO = Object.freeze({ encomenda: 'Encomenda (a loja confirma e combina o pagamento)', online: 'Pagamento no site (Stripe: MB WAY, Multibanco, cartão, Apple Pay e Google Pay)' });
/* Os meios de pagamento do modo «online»: os que estão ligados na Stripe (11 nov 2026; o Worker não os
   fixa, a conta é que manda). Mudam-se aqui e na Stripe ao mesmo tempo. */
export const MEIOS_ONLINE = Object.freeze(['MB WAY', 'Multibanco', 'cartão', 'Apple Pay', 'Google Pay']);

/* ------------------------------------------------------------------ */
/* Ajudantes que o painel e os Workers também usam                     */
/* ------------------------------------------------------------------ */

const eObjecto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const ausente = (x) => x === null || x === undefined;
const vazio = (x) => ausente(x) || (typeof x === 'string' && x.trim() === '') || (Array.isArray(x) && x.length === 0);
const temTexto = (x) => typeof x === 'string' && x.trim() !== '';
const tem = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** A amostra (#hex) de uma cor na paleta, sem ligar a maiúsculas, ou undefined. A loja escreve «Rosa bebé» nos
    produtos e tem «Rosa Bebé» na paleta (30 nov 2026: 15 cores ficavam sem a bolinha); o painel já as contava
    assim (usamCor). O nome exacto ganha a um que só difere nas maiúsculas. */
export function amostraDaCor(cores, nome) {
  if (!eObjecto(cores) || typeof nome !== 'string' || !nome.trim()) return undefined;
  const n = nome.trim();
  if (tem(cores, n)) return cores[n];
  const k = Object.keys(cores).find((x) => x.trim().toLocaleLowerCase('pt-PT') === n.toLocaleLowerCase('pt-PT'));
  return k === undefined ? undefined : cores[k];
}
const duasCasas = (n) => Math.abs(Math.round(n * 100) - n * 100) < 1e-6;
const bytesDe = (s) => new TextEncoder().encode(s).length;
const numeroEm = (n, [min, max]) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max && duasCasas(n);

export const terminacaoDe = (texto) => (typeof texto === 'string' && texto.endsWith('\n') ? '\n' : '');
/* Como os ficheiros estão escritos: 2 espaços e a terminação de cada um (todos com \n no fim).
   Abrir e gravar sem mexer deixa o ficheiro igual, byte a byte. */
export function serializar(obj, terminacao = '\n') { return JSON.stringify(obj, null, 2) + (terminacao || ''); }

/* O endereço da página, a partir do nome do ficheiro — IGUAL ao do gerador, que usa o nome tal e
   qual. */
export const slugDoFicheiro = (nome) => String(nome).replace(/\.json$/, '');
const RE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const slugValido = (s) => typeof s === 'string' && s.length <= 100 && RE_SLUG.test(s);

/* NIF português: 9 algarismos (com ou sem espaços), o primeiro nunca é 0, e o de controlo
   (módulo 11). */
export function nifValido(nif) {
  const s = String(nif ?? '').replace(/\s/g, '');
  if (!/^[1-9][0-9]{8}$/.test(s)) return false;
  let soma = 0;
  for (let i = 0; i < 8; i++) soma += Number(s[i]) * (9 - i);
  const resto = soma % 11;
  return (resto < 2 ? 0 : 11 - resto) === Number(s[8]);
}

/* O SLUG DE UM PRODUTO NOVO: gerado UMA vez, ao criar, a partir do nome, e nunca mais muda — é o
   endereço da página que a loja partilha no Instagram. Minúsculas, sem acentos, o resto passa a
   hífen («Body «Olá mundo»» → body-ola-mundo). Repetido: -2, -3… */
export const MAX_SLUG_NOVO = 80;
export function gerarSlug(nome, existentes = [], vazio = 'produto') {
  const ja = existentes instanceof Set ? existentes : new Set(existentes);
  let base = String(ausente(nome) ? '' : nome)
    .normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').replace(/-+$/, '');
  if (!base) base = vazio;  // um nome só de emoji ou de sinais: «produto», ou o que quem chama disser («ocasiao»)
  /* Até 80 caracteres COM o «-2» de um repetido (com 82, as fotografias do produto não tinham onde ir: o caminho
     delas aceita até 80), cortado no fim de uma palavra («…laco-cetim», e não «…laco-cet»). */
  const ate = (n) => {
    if (base.length <= n) return base;
    const k = base.lastIndexOf('-', n);
    return (k >= n / 2 ? base.slice(0, k) : base.slice(0, n)).replace(/-+$/, '');
  };
  let slug = ate(MAX_SLUG_NOVO);
  for (let n = 2; ja.has(slug); n++) slug = `${ate(MAX_SLUG_NOVO - String(n).length - 1)}-${n}`;
  return slug;
}

/* O NOME DE UMA FOTOGRAFIA: o do ficheiro em media/fotos/, sem «.jpg». Só minúsculas, algarismos
   e hífens (um espaço num nome parte o srcset — memória srcset-nome-com-espaco). */
export const nomeDeFotoValido = (n) => typeof n === 'string' && n.length <= TAMANHOS.nomeFoto && RE_SLUG.test(n);

/* Os juntores de emojis (U+200C, U+200D), por código e nunca literais no código (memória bytes-de-controlo-no-codigo). */
const JUNTORES = [String.fromCodePoint(0x200c), String.fromCodePoint(0x200d)];

/* Caracteres de controlo, por escape e nunca literais no código. */
const RE_CONTROLO_LINHA = /[\u0000-\u001F\u007F]/;
const RE_CONTROLO_TEXTO = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
/* «</script» e «<!--»: dentro de um <script> do JSON-LD, um fecha o elemento a meio e o outro
   muda a forma como o browser o lê. Não há texto honesto que os precise. */
const RE_PARTE_A_PAGINA = /<\/script|<!--/i;

export const RE_EMAIL = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;
export const emailValido = (v) => typeof v === 'string' && v.length <= TAMANHOS.email && RE_EMAIL.test(v.trim());

/* Um número português de 9 algarismos, ou com o indicativo (+351, 00351, 351). → os 9
   algarismos, ou null. */
export function numeroPortugues(v) {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  let d = String(v).replace(/[\s.-]/g, '');
  if (d.startsWith('+351')) d = d.slice(4); else if (d.startsWith('00351')) d = d.slice(5); else if (/^351\d{9}$/.test(d)) d = d.slice(3);
  return /^[29]\d{8}$/.test(d) ? d : null;
}
export const eTelemovel = (v) => /^9[1236]\d{7}$/.test(numeroPortugues(v) ?? '');
const RE_INSTAGRAM = /^[A-Za-z0-9._]{1,30}$/;
const RE_HEX = /^#[0-9A-Fa-f]{6}$/;
const RE_FOCO = /^(\d{1,3})% (\d{1,3})%$/;
export const focoValido = (f) => { const m = RE_FOCO.exec(String(f ?? '')); return Boolean(m) && Number(m[1]) <= 100 && Number(m[2]) <= 100; };

/* Em cêntimos inteiros: 0.1 + 0.2 !== 0.3 em vírgula flutuante. */
export const centimos = (v) => Math.round(v * 100);

/* Igualdade de valores lidos de JSON, com null ≡ ausente e sem ligar à ordem das chaves. */
export function mesmoValor(a, b) {
  if (ausente(a) && ausente(b)) return true;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => mesmoValor(x, b[i]));
  }
  if (eObjecto(a) || eObjecto(b)) {
    if (!eObjecto(a) || !eObjecto(b)) return false;
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (!mesmoValor(a[k], b[k])) return false;
    return true;
  }
  return a === b;
}

/* Os textos de um valor (em profundidade), com o caminho de cada um. Juntam-se numa lista só, sem listas pelo caminho:
   cada produto leva as traduções, e o painel percorre-os todos a cada gravação. */
function textosDe(v, caminho = '', fora = []) {
  if (typeof v === 'string') fora.push([caminho, v]);
  else if (Array.isArray(v)) for (let i = 0; i < v.length; i++) textosDe(v[i], caminho ? `${caminho}.${i}` : String(i), fora);
  else if (eObjecto(v)) for (const k of Object.keys(v)) textosDe(v[k], caminho ? `${caminho}.${k}` : String(k), fora);
  return fora;
}

/* Lê um ficheiro: o TEXTO (string), o objecto já lido, ou null/undefined. */
function lerJson(valor) {
  if (ausente(valor)) return { ausente: true };
  if (typeof valor !== 'string') return { obj: valor, texto: null };
  try { return { obj: JSON.parse(valor), texto: valor }; } catch (e) { return { ilegivel: String((e && e.message) || e).slice(0, 120), texto: valor }; }
}

/* As fotografias que existem para o site: as que têm ficheiro em media/fotos/ E entrada em
   content/fotos.json (o gerador precisa das duas: o ficheiro para as versões web, a entrada para o
   texto alternativo). → Set de nomes, ou null se não se sabe (sem a lista dos ficheiros). */
export function fotosQueExistem(dados) {
  const d = eObjecto(dados) ? dados : {};
  if (!Array.isArray(d.ficheirosFotos)) return null;
  const f = lerJson(d.fotos);
  const meta = eObjecto(f.obj) ? f.obj : {};
  return new Set(d.ficheirosFotos.filter((n) => eObjecto(meta[n])));
}

/* ------------------------------------------------------------------ */
/* O catálogo: as secções do menu, as categorias, tamanhos e cores     */
/* ------------------------------------------------------------------ */

/* O MENU (o pedido da loja de 20 nov 2026; docs/MENU-E-CATEGORIAS.md): `seccoes` = as entradas do menu
   principal (Bebé, Personalizados…), cada uma uma página /<secção>/, com os seus `itens` (as categorias,
   cada uma uma página /<secção>/<item>/). A dona junta, muda o nome, ordena e tira, no painel; o id
   nasce do nome e não muda (é o endereço). Um produto aparece em várias (`categorias`: as chaves
   «<secção>/<item>»). */
/* Os endereços das páginas fixas: uma secção não os pode ter. */
export const ENDERECOS_RESERVADOS = Object.freeze(['produtos', 'carrinho', 'finalizar', 'obrigado', 'procurar', 'sobre', 'como-funciona', 'como-personalizar', 'envios', 'trocas-e-devolucoes', 'contactos', 'termos', 'privacidade', 'informacoes-legais', 'perguntas-frequentes', 'assets', 'ocasioes', 'media', 'admin']);
const RE_CHAVE_CATEGORIA = /^[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const chaveDaCategoria = (seccao, item) => `${seccao}/${item}`;
export const seccaoDaChave = (k) => String(k).split('/')[0];
export const chaveValida = (k) => typeof k === 'string' && k.length <= 120 && RE_CHAVE_CATEGORIA.test(k);

/* As secções do menu, limpas: só as que têm um id válido (a primeira de cada id, e nunca um endereço
   reservado), cada uma com os itens de id válido (o primeiro de cada id). O nome em falta é o id.
   `c` = o catálogo (texto ou objecto). */
export function seccoesDe(c) {
  const o = lerJson(c).obj;
  const lista = eObjecto(o) && Array.isArray(o.seccoes) ? o.seccoes : [];
  const vistas = new Set();
  const out = [];
  for (const s of lista) {
    if (!eObjecto(s) || !slugValido(s.id) || vistas.has(s.id) || ENDERECOS_RESERVADOS.includes(s.id)) continue;
    vistas.add(s.id);
    const vistos = new Set();
    const itens = (Array.isArray(s.itens) ? s.itens : [])
      .filter((i) => { if (!eObjecto(i) || !slugValido(i.id) || vistos.has(i.id)) return false; vistos.add(i.id); return true; })
      .map((i) => ({ id: i.id, nome: temTexto(i.nome) ? i.nome.trim() : i.id, frase: temTexto(i.frase) ? i.frase.trim() : '', foto: temTexto(i.foto) ? i.foto.trim() : null,
        ...(CORES_DOS_CARTOES.includes(i.cor) ? { cor: i.cor } : {}) }));
    out.push({ id: s.id, nome: temTexto(s.nome) ? s.nome.trim() : s.id, frase: temTexto(s.frase) ? s.frase.trim() : '', foto: temTexto(s.foto) ? s.foto.trim() : null, itens });
  }
  return out;
}

/* O que o resto das regras precisa do catálogo, já limpo (ou null, se não se lê):
   { seccoes: seccoesDe(), categorias: ['<secção>/<item>'] (as chaves que um produto pode usar),
     nomes: { '<secção>': nome, '<secção>/<item>': nome }, tamanhos: { id: [valores] },
     tamanhosEsgotados: { id: [os valores esgotados em todos os produtos do conjunto] }, cores: { nome: '#hex' } } */
export function catalogoDe(valor) {
  const l = lerJson(valor);
  const c = l.obj;
  if (!eObjecto(c)) return null;
  const seccoes = seccoesDe(c);
  const categorias = seccoes.flatMap((x) => x.itens.map((i) => chaveDaCategoria(x.id, i.id)));
  const nomes = {};
  for (const x of seccoes) { nomes[x.id] = x.nome; for (const i of x.itens) nomes[chaveDaCategoria(x.id, i.id)] = i.nome; }
  const tamanhos = {};
  const tamanhosEsgotados = {};
  if (eObjecto(c.tamanhos)) for (const [id, t] of Object.entries(c.tamanhos)) if (eObjecto(t) && Array.isArray(t.valores)) {
    tamanhos[id] = t.valores.filter(temTexto).map((v) => v.trim());
    // o stock do conjunto (9 dez 2026): só os tamanhos que o conjunto tem
    const esgotados = Array.isArray(t.esgotados) ? t.esgotados.filter(temTexto).map((v) => v.trim()) : [];
    tamanhosEsgotados[id] = tamanhos[id].filter((v) => esgotados.includes(v));
  }
  const cores = eObjecto(c.cores) ? Object.fromEntries(Object.entries(c.cores).filter(([, h]) => RE_HEX.test(String(h)))) : {};
  return { seccoes, categorias, nomes, tamanhos, tamanhosEsgotados, cores };
}

/* As categorias de um produto: as chaves com a forma certa (e, com o catálogo, as que existem), pela
   ordem do produto e sem repetidas. A primeira é a principal (as migalhas, a etiqueta da ficha). */
export function categoriasDe(a, cat = null) {
  if (!eObjecto(a) || !Array.isArray(a.categorias)) return [];
  const existem = cat && Array.isArray(cat.categorias) ? new Set(cat.categorias) : null;
  const out = [];
  for (const k of a.categorias) if (chaveValida(k) && (!existem || existem.has(k)) && !out.includes(k)) out.push(k);
  return out;
}

/* ------------------------------------------------------------------ */
/* Um produto: o que se escolhe e quanto custa                         */
/* ------------------------------------------------------------------ */

/* O preço de um produto. Sem promoções (a Franja Kids não as tem): a mesma forma das outras lojas
   para o painel. Sem preço (ainda por dizer), atual é null. */
export function precoDe(p) {
  return { atual: eObjecto(p) && typeof p.preco === 'number' && Number.isFinite(p.preco) ? p.preco : null, anterior: null, ate: '' };
}

/* As escolhas de um produto (a manga, o desenho, as peças), já limpas: só os grupos com nome e
   com dois valores ou mais, e só os valores com nome. Cada valor tem o suplemento (0 se não foi
   dito). O primeiro valor SEM suplemento é o que a ficha marca à partida: assim o preço anunciado
   é o que se paga (memória preco-anunciado-tem-de-ser-obtenivel). */
export function opcoesDe(a) {
  if (!eObjecto(a)) return [];
  const grupos = limparOpcoes(a);
  /* A «Língua da frase» junta-se ao fim quando o produto leva uma frase estampada e ainda não a tem
     (o catálogo publicado já a leva e passa outra vez por aqui: dá o mesmo). */
  if (temFraseEstampada(a, grupos) && !grupos.some((g) => g.nome === GRUPO_LINGUA_DA_FRASE)) {
    grupos.push({ nome: GRUPO_LINGUA_DA_FRASE, valores: LINGUAS_DA_FRASE.map((nome) => ({ nome, suplemento: 0 })) });
  }
  return grupos;
}

/* Um grupo que se lê (com nome e a lista dos valores) e um valor com nome: as regras do opcoesDe, que os textos das
   traduções também seguem (textosDoConteudo, com os índices do ficheiro). */
const grupoComNome = (g) => eObjecto(g) && temTexto(g.nome) && Array.isArray(g.valores);
const valorComNome = (v) => eObjecto(v) && temTexto(v.nome);

function limparOpcoes(a) {
  if (!Array.isArray(a.opcoes)) return [];
  return a.opcoes
    .filter((g) => grupoComNome(g))
    .map((g) => ({
      nome: g.nome.trim(),
      valores: g.valores.filter((v) => valorComNome(v)).map((v) => ({
        nome: v.nome.trim(),
        suplemento: typeof v.suplemento === 'number' && Number.isFinite(v.suplemento) && v.suplemento > 0 ? v.suplemento : 0,
        ...(v.esgotado === true ? { esgotado: true } : {}),
      })),
      ...(g.estampado === true ? { estampado: true } : {}),
    }))
    .filter((g) => g.valores.length >= 2);
}

/* A FRASE ESTAMPADA: o texto que vem impresso no produto (em português, tal como está no desenho).
   A cliente escolhe em que língua o quer: «Língua da frase», um grupo de escolhas que o produto não
   escreve (junta-o opcoesDe). Os valores são o nome de cada língua na própria língua. */
/* A chave das traduções (en, fr) nos ficheiros de conteúdo (a secção «As traduções do conteúdo»): não é um campo desconhecido, e o painel pode mudá-la ao gravar. */
export const CHAVE_DAS_TRADUCOES = 'i18n';
export const GRUPO_LINGUA_DA_FRASE = 'Língua da frase';
export const LINGUAS_DA_FRASE = Object.freeze(['Português', 'Français', 'English']);
/* `frase` com texto, ou algum grupo marcado com `estampado: true` (o texto que muda é o estampado).
   `grupos` = os grupos já limpos, se quem chama já os tem. */
export function temFraseEstampada(a, grupos = null) {
  if (!eObjecto(a)) return false;
  if (temTexto(a.frase)) return true;
  return (grupos || limparOpcoes(a)).some((g) => g.estampado === true);
}

/* Os tamanhos de um produto: os do conjunto que ele escolheu no catálogo (content/catalogo.json,
   tamanhos), ou nenhum. `cat` é o catalogoDe(). */
export function tamanhosDe(a, cat) {
  if (!eObjecto(a) || !temTexto(a.tamanhos) || !cat || !eObjecto(cat.tamanhos)) return [];
  return cat.tamanhos[a.tamanhos] || [];
}

/* OS ACRÉSCIMOS POR TAMANHO (20 nov 2026: «como colocamos preços diferentes para peças de tamanhos
   diferentes na mesma imagem?»): `suplementosTamanho` = { '<tamanho>': € } no produto. Só contam os
   tamanhos que o produto tem e os acréscimos maiores do que 0. `tamanhos` é a lista dos tamanhos do
   produto (tamanhosDe(), ou a da entrada do catálogo publicado). */
export function suplementosTamanhoDe(a, tamanhos) {
  const s = eObjecto(a) && eObjecto(a.suplementosTamanho) ? a.suplementosTamanho : {};
  const out = {};
  for (const t of Array.isArray(tamanhos) ? tamanhos : []) {
    const v = Object.hasOwn(s, t) ? s[t] : undefined;
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[t] = v;
  }
  return out;
}

/* As cores de um produto: [{ nome, foto? }] (a fotografia que a ficha mostra quando se escolhe a
   cor; só se for uma das fotografias do produto). */
export function coresDe(a) {
  if (!eObjecto(a) || !Array.isArray(a.cores)) return [];
  const fotos = Array.isArray(a.fotos) ? a.fotos : [];
  const vistas = new Set();
  const out = [];
  for (const c of a.cores) {
    if (!eObjecto(c) || !temTexto(c.nome)) continue;
    const nome = c.nome.trim();
    if (vistas.has(nome.toLowerCase())) continue;
    vistas.add(nome.toLowerCase());
    out.push({ nome, ...(temTexto(c.foto) && fotos.includes(c.foto) ? { foto: c.foto } : {}), ...(c.esgotado === true ? { esgotado: true } : {}) });
  }
  return out;
}

/* O STOCK (11 nov 2026): a dona marca no painel o que acabou.
   - o produto inteiro: `esgotado: true`;
   - um tamanho: `tamanhosEsgotados: ['3 meses']` no produto (os tamanhos vêm de um conjunto do catálogo);
   - um tamanho em todos os produtos de um conjunto (9 dez 2026: os bodies são todos feitos no mesmo body liso,
     e quando acaba um tamanho acaba em todos): `esgotados: ['0-1 meses']` no conjunto, no catálogo; soma-se aos
     do produto;
   - uma cor: `cores[i].esgotado: true`; um valor de uma escolha: `opcoes[g].valores[v].esgotado: true`.
   Um produto em que acabou um grupo inteiro (todos os tamanhos, todas as cores, todos os valores de uma
   escolha) também está esgotado. No site fica, com «Esgotado» e sem botão de compra; o carrinho e o Worker
   recusam o que estiver esgotado (conferirEscolha). `tamanhos` é a lista de tamanhos do produto (a entrada do
   catálogo publicado já a traz, com os esgotados do conjunto nos `tamanhosEsgotados` dela; no content/ é o id
   do conjunto e precisa do `cat`, que também traz os esgotados do conjunto). */
export function tamanhosEsgotadosDe(a, tamanhos, cat = null) {
  const marcados = eObjecto(a) && Array.isArray(a.tamanhosEsgotados) ? a.tamanhosEsgotados.filter(temTexto).map((t) => t.trim()) : [];
  const doConjunto = esgotadosDoConjunto(a, cat);
  return (Array.isArray(tamanhos) ? tamanhos : []).filter((t) => marcados.includes(t) || doConjunto.includes(t));
}
/* Os tamanhos esgotados no conjunto do produto (em todos os produtos que o usam), pelo catalogoDe(); [] sem ele, e
   numa entrada do catálogo publicado (que já os traz nos `tamanhosEsgotados` dela). */
export function esgotadosDoConjunto(a, cat) {
  if (!eObjecto(a) || !temTexto(a.tamanhos) || !cat || !eObjecto(cat.tamanhosEsgotados) || !Object.hasOwn(cat.tamanhosEsgotados, a.tamanhos)) return [];
  const l = cat.tamanhosEsgotados[a.tamanhos];
  return Array.isArray(l) ? l : [];
}
export function esgotadoDe(a, cat = null) {
  if (!eObjecto(a)) return false;
  if (a.esgotado === true) return true;
  const tamanhos = Array.isArray(a.tamanhos) ? a.tamanhos : tamanhosDe(a, cat);
  if (tamanhos.length && tamanhosEsgotadosDe(a, tamanhos, cat).length === tamanhos.length) return true;
  const cores = coresDe(a);
  if (cores.length && cores.every((c) => c.esgotado)) return true;
  return opcoesDe(a).some((g) => g.valores.every((v) => v.esgotado));
}

/* A personalização de um produto, já limpa, ou null:
   { rotulo, pista, max, obrigatoria, opcional, suplemento }
     · opcional (texto da caixa, ex.: «Bordar um nome»): a personalização é uma caixa que se marca,
       com o acréscimo `suplemento`; marcada, o texto é obrigatório;
     · sem `opcional`: o campo de texto está sempre à vista; `obrigatoria` diz se é preciso. */
export function personalizacaoDe(a) {
  const ps = eObjecto(a) ? a.personalizacao : null;
  if (!eObjecto(ps) || !temTexto(ps.rotulo)) return null;
  const opcional = temTexto(ps.opcional) ? ps.opcional.trim() : null;
  const max = Number.isInteger(ps.max) && ps.max >= LIMITES.max[0] && ps.max <= LIMITES.max[1] ? ps.max : 40;
  const suplemento = opcional && typeof ps.suplemento === 'number' && Number.isFinite(ps.suplemento) && ps.suplemento > 0 ? ps.suplemento : 0;
  return { rotulo: ps.rotulo.trim(), pista: temTexto(ps.pista) ? ps.pista.trim() : '', max, obrigatoria: !opcional && ps.obrigatoria === true, opcional, suplemento };
}

/* O rótulo da caixa de texto já diz que é opcional (a loja escreveu «Pedido dos manos (opcional)», 23 nov 2026):
   a página não lhe junta outro «(opcional)». «Opcionalmente» não conta. */
export const rotuloDizOpcional = (rotulo) => /(^|[^\p{L}])opcional(?![\p{L}])/iu.test(rotulo || '');

/* «Desde»: só quando alguma escolha pode fazer o preço subir (uma escolha, a personalização ou um
   tamanho). `tamanhos`: a lista dos tamanhos do produto (sem ela, a da entrada do catálogo publicado). */
export const temSuplementos = (a, tamanhos = null) => opcoesDe(a).some((g) => g.valores.some((v) => v.suplemento > 0))
  || (personalizacaoDe(a)?.suplemento || 0) > 0
  || Object.keys(suplementosTamanhoDe(a, Array.isArray(tamanhos) ? tamanhos : eObjecto(a) && Array.isArray(a.tamanhos) ? a.tamanhos : [])).length > 0;

/* O PREÇO MAIS BAIXO QUE SE PODE PAGAR (o «desde» do cartão, o preço da ficha e o do Google; a revisão de 20 nov
   2026): o preço, mais o acréscimo mais pequeno dos tamanhos que não estão esgotados, e o mais pequeno de cada
   escolha entre os valores que não estão esgotados. Com os tamanhos sem acréscimo esgotados, o preço do produto já
   não se paga, e anunciá-lo era anunciar um preço que não existe (memória preco-anunciado-tem-de-ser-obtenivel). A
   personalização opcional não conta (é uma caixa que não se marca). null sem preço. `tamanhos`: a lista dos
   tamanhos do produto (sem ela, a da entrada do catálogo publicado). `cat`: o catalogoDe(), para os tamanhos
   esgotados no conjunto (a entrada do catálogo publicado já os traz). */
export function precoMinimo(a, tamanhos = null, cat = null) {
  const preco = precoDe(a).atual;
  if (preco === null) return null;
  const ts = Array.isArray(tamanhos) ? tamanhos : eObjecto(a) && Array.isArray(a.tamanhos) ? a.tamanhos : [];
  let cents = centimos(preco);
  const esgotados = tamanhosEsgotadosDe(a, ts, cat);
  const livres = ts.filter((t) => !esgotados.includes(t));
  if (livres.length) {
    const sup = suplementosTamanhoDe(a, ts);
    cents += Math.min(...livres.map((t) => centimos(sup[t] || 0)));
  }
  for (const g of opcoesDe(a)) {
    const valores = g.valores.filter((v) => !v.esgotado);
    if (valores.length) cents += Math.min(...valores.map((v) => centimos(v.suplemento)));
  }
  return cents / 100;
}

/* No site, como o gerador decide: tudo menos `publicado: false`. */
export const noSite = (a) => eObjecto(a) && a.publicado !== false;
/* Compra-se no site (vai para o carrinho)? Publicado e com preço. */
export const compravel = (a) => noSite(a) && typeof a.preco === 'number' && Number.isFinite(a.preco);

/* O nome que o ecrã mostra, numa linha só, cortado a 80. */
export const nomeDoArtigo = (a, slug) => {
  const n = eObjecto(a) && temTexto(a.nome) ? a.nome.replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
  const curto = n.length > 80 ? `${n.slice(0, 79)}…` : n;
  return curto || slug || 'produto sem nome';
};
const ecraDoArtigo = (a, slug) => `Produtos › ${nomeDoArtigo(a, slug)}`;

/* A ESCOLHA DE UMA LINHA DO CARRINHO, conferida e com o preço de uma unidade. A mesma conta no
   carrinho do site (assets/js/site.js), no gerador (o catálogo publicado) e no Worker das
   encomendas — o site, o carrinho e a Stripe nunca discordam.
     a       — o produto (o ficheiro, ou a entrada do catálogo publicado, que tem a mesma forma);
     escolha — { tamanho?, cor?, opcoes?: { <grupo>: <valor> }, personalizar?, texto? }
     cat     — o catalogoDe() (para os tamanhos), ou, numa entrada do catálogo publicado, nada
               (a entrada já traz `tamanhos` como lista).
   → { ok: true, unidade_cents, escolhas: ['Tamanho: 1 mês', …], texto, personalizada }
   | { ok: false, campo, mensagem }   (a frase vai tal e qual para o site) */
export function conferirEscolha(a, escolha = {}, cat = null) {
  const e = eObjecto(escolha) ? escolha : {};
  const nome = nomeDoArtigo(a, '');
  if (!compravel(a)) return { ok: false, campo: 'produto', mensagem: `«${nome}» já não se vende no site.` };
  const escolhas = [];
  let cents = centimos(a.preco);

  if (esgotadoDe(a, cat)) return { ok: false, campo: 'produto', mensagem: `«${nome}» está esgotado.` };
  const tamanhos = Array.isArray(a.tamanhos) ? a.tamanhos : tamanhosDe(a, cat);
  if (tamanhos.length) {
    if (!tamanhos.includes(e.tamanho)) return { ok: false, campo: 'tamanho', mensagem: `Escolhe o tamanho de «${nome}».` };
    if (tamanhosEsgotadosDe(a, tamanhos, cat).includes(e.tamanho)) return { ok: false, campo: 'tamanho', mensagem: `O tamanho ${e.tamanho} de «${nome}» está esgotado.` };
    escolhas.push(`Tamanho: ${e.tamanho}`);
    cents += centimos(suplementosTamanhoDe(a, tamanhos)[e.tamanho] || 0);
  }
  const deCor = coresDe(a);
  const cores = deCor.map((c) => c.nome);
  if (cores.length) {
    const cor = cores.length === 1 && ausente(e.cor) ? cores[0] : e.cor;
    if (!cores.includes(cor)) return { ok: false, campo: 'cor', mensagem: `Escolhe a cor de «${nome}».` };
    if (deCor.find((c) => c.nome === cor).esgotado) return { ok: false, campo: 'cor', mensagem: `A cor ${cor} de «${nome}» está esgotada.` };
    escolhas.push(`Cor: ${cor}`);
  }
  const pedidas = eObjecto(e.opcoes) ? e.opcoes : {};
  let personalizadaPorLingua = false;
  for (const g of opcoesDe(a)) {
    // só as chaves do próprio pedido («constructor» não é uma escolha)
    const pedida = Object.hasOwn(pedidas, g.nome) ? pedidas[g.nome] : undefined;
    let v = g.valores.find((x) => x.nome === pedida);
    if (!v && !ausente(pedida)) return { ok: false, campo: 'opcoes', mensagem: `«${pedida}» já não é uma escolha de «${nome}». Escolhe outra vez.` };
    // sem escolha, vale a primeira sem acréscimo que não esteja esgotada
    if (!v) v = g.valores.find((x) => !x.suplemento && !x.esgotado) || g.valores.find((x) => !x.esgotado) || g.valores[0];
    if (v.esgotado) return { ok: false, campo: 'opcoes', mensagem: `«${g.nome}: ${v.nome}» de «${nome}» está esgotado.` };
    /* Uma frase noutra língua é personalizada (sem direito de livre resolução). O grupo reconhece-se pelo
       nome: o produto publicado não leva a `frase`. O português é o desenho, e não se escreve. */
    if (g.nome === GRUPO_LINGUA_DA_FRASE) {
      cents += centimos(v.suplemento);   // o grupo padrão custa 0; um escrito pela dona pode ter acréscimo (o site soma-o)
      if (v.nome !== LINGUAS_DA_FRASE[0]) { escolhas.push(`${g.nome}: ${v.nome}`); personalizadaPorLingua = true; }
      continue;
    }
    escolhas.push(`${g.nome}: ${v.nome}`);
    cents += centimos(v.suplemento);
  }
  const ps = personalizacaoDe(a);
  let texto = '';
  let personalizada = false;
  if (ps) {
    /* Os invisíveis (espaços de largura zero, marcas de direcção) saem antes do trim, que não os tira:
       um nome feito só deles não é um nome, e não se cobra (memória trim-nao-tira-invisiveis). */
    /* Os juntores (U+200C e U+200D) ficam: compõem emojis (a mãe com o biberão é três símbolos juntos) e escritas
       como o persa, como no limpar() do Worker; um texto só deles fica vazio. */
    const t0 = typeof e.texto === 'string' ? e.texto.replace(/\p{Cf}/gu, (c) => (JUNTORES.includes(c) ? c : '')).replace(/\s+/g, ' ').trim() : '';
    const t = [...t0].every((c) => JUNTORES.includes(c) || /\s/.test(c)) ? '' : t0;
    if (ps.opcional) {
      if (e.personalizar === true) {
        if (!t) return { ok: false, campo: 'texto', mensagem: `Escreve «${ps.rotulo}» de «${nome}», ou tira a personalização.` };
        texto = t; personalizada = true;
        cents += centimos(ps.suplemento);
      }
    } else {
      if (ps.obrigatoria && !t) return { ok: false, campo: 'texto', mensagem: `Escreve «${ps.rotulo}» de «${nome}».` };
      texto = t; personalizada = Boolean(t);
    }
    if (texto.length > ps.max) return { ok: false, campo: 'texto', mensagem: `«${ps.rotulo}» de «${nome}» tem mais de ${ps.max} caracteres.` };
    if (RE_CONTROLO_LINHA.test(texto) || RE_PARTE_A_PAGINA.test(texto)) return { ok: false, campo: 'texto', mensagem: `«${ps.rotulo}» de «${nome}» tem caracteres que não se podem usar.` };
    if (personalizada) escolhas.push(`${ps.rotulo}: ${texto}`);
  }
  return { ok: true, unidade_cents: cents, escolhas, texto, personalizada: personalizada || personalizadaPorLingua };
}

/* Os portes de uma encomenda, em cêntimos, ou null quando estão por confirmar (a zona sem
   portes). `zona` = { id, portes }; os portes grátis só valem para Portugal continental. */
export function portesDe(zona, artigosCents, gratisAPartirDe) {
  if (!eObjecto(zona)) return null;
  /* Acima do valor dos portes grátis, o continente é grátis mesmo sem os portes escritos: o carrinho já dizia «Tens
     portes grátis no continente» e o finalizar dizia «A confirmar» (revisão de 11 nov 2026). */
  if (zona.id === ZONA_GRATIS && typeof gratisAPartirDe === 'number' && artigosCents >= centimos(gratisAPartirDe)) return 0;
  if (typeof zona.portes !== 'number') return null;
  return centimos(zona.portes);
}

/* ------------------------------------------------------------------ */
/* As traduções do conteúdo                                            */
/* ------------------------------------------------------------------ */

/* O CONTEÚDO EM INGLÊS E EM FRANCÊS (o desenho das línguas, §2): cada objecto de conteúdo (um produto, o catálogo, a loja,
   uma entrada de content/fotos.json) leva as suas traduções em `i18n` (CHAVE_DAS_TRADUCOES):
     i18n = { en: { <chave>: { t, h, auto } }, fr: { … } }
       t     a tradução;
       h     o hash do português de que saiu (hashDoTexto): se o português mudar, a tradução deixa de valer e o site mostra o
             português;
       auto  false numa tradução que a dona escreveu ou corrigiu no painel (nunca vai à IA, e as ferramentas não lhe tocam).
   As mesmas regras no gerador (src/i18n/conteudo.mjs, que junta o glossário), no painel e nos Workers. */
export const LINGUAS_DAS_TRADUCOES = Object.freeze(['en', 'fr']);

/* O SHA-256 em JavaScript puro e síncrono (o da Picnic Club, estatico/js/traduziveis.js): o mesmo no browser, num Worker e
   no Node, sem node:crypto e sem as esperas do crypto.subtle (num Worker do plano gratuito, centenas de campos em 10 ms de
   CPU). Os testes comparam-no com o node:crypto, que fez os `h` gravados. As letras (a…h, H, K, W) são as da norma. */
const K_SHA256 = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
const CODIFICADOR = new TextEncoder();
/** O SHA-256 de um texto (em UTF-8), em 64 hexadecimais. */
export function sha256hex(texto) {
  const dados = CODIFICADOR.encode(texto);
  const n = dados.length;
  // os dados, o bit 1 (0x80) e o tamanho em bits (8 bytes no fim), em blocos de 64 bytes
  const total = Math.ceil((n + 9) / 64) * 64;
  const m = new Uint8Array(total);
  m.set(dados); m[n] = 0x80;
  const bits = n * 8;
  const dv = new DataView(m.buffer);
  dv.setUint32(total - 8, Math.floor(bits / 0x100000000));
  dv.setUint32(total - 4, bits >>> 0);
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x, k) => (x >>> k) | (x << (32 - k));
  for (let o = 0; o < total; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const t1 = (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K_SHA256[i] + W[i]) >>> 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  let fora = '';
  for (const x of H) fora += x.toString(16).padStart(8, '0');
  return fora;
}

/* O hash do português (sem espaços nas pontas), como vai no `h`: os 12 primeiros hexadecimais do SHA-256. */
export const hashDoTexto = (pt) => sha256hex(String(pt).trim()).slice(0, 12);

/* obj.i18n[lingua][chave] = { t, h, auto }. Devolve a tradução só se existir, não for vazia e o h for o do português de hoje. */
export const traducaoDe = (obj, chave, pt, lingua) => {
  const e = obj?.i18n?.[lingua]?.[chave];
  if (!e || typeof e.t !== 'string' || e.t.trim() === '' || typeof pt !== 'string') return null;
  return e.h === hashDoTexto(pt) ? e.t : null;
};

/* O nome do glossário, inteiro (não colado a outras letras ou números). */
export const nomeNoTexto = (texto, nome) => new RegExp(`(?<![\\p{L}\\p{N}])${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(texto);

/* Um texto que se traduz: tem letras, e não é só nomes do glossário (`manter`: «Body», «Baby 2027»). A lista é obrigatória:
   sem ela, «Body» ou «Dad» passavam por texto a traduzir. */
export const eTraduzivel = (pt, manter) => {
  if (!Array.isArray(manter)) throw new TypeError('eTraduzivel: falta a lista «manter» do glossário');
  if (typeof pt !== 'string') return false;
  let resto = pt;
  for (const nome of [...manter].sort((a, b) => b.length - a.length)) resto = resto.split(nome).join(' ');
  return /\p{L}/u.test(resto);
};

/* Os nomes de cor que os produtos usam (cada produto escreve o seu: «Rosa bebé» num, «Rosa Bebé» na paleta do catálogo).
   A página procura `cores.<nome do produto>`, à letra, por isso estes nomes entram nas cores do catálogo. */
export const coresDosProdutos = (produtos) => [...new Set(produtos.flatMap((p) => coresDe(p).map((c) => c.nome)))];

/* OS TEXTOS DO CONTEÚDO de um objecto: [{ chave, pt, campo, modo, caminho }], sem repetir uma chave.
     chave    a das traduções, a que as páginas leem por L.c (paginas.mjs, build.mjs, seo.mjs, util.mjs, legal/dados.mjs;
              um teste confere que não falta nenhuma):
       'produto'  um ficheiro de content/produtos/: nome, resumo, frase, detalhes.<n> (n conta só as linhas com texto),
                  personalizacao.rotulo|pista|opcional, opcoes.<grupo> e opcoes.<grupo>.<valor> (os grupos que a ficha
                  mostra; a «Língua da frase» é do código, e não entra);
       'catalogo' content/catalogo.json: seccoes.<secção>.nome|frase, seccoes.<secção>.<categoria>.nome|frase,
                  tamanhos.<conjunto>.<valor>, cores.<nome> (as da paleta e, em `coresExtra`, as que os produtos usam:
                  coresDosProdutos());
       'loja'     content/loja.json: slogan, descricao, producao, preparacao, entrega.prazoContinente, entrega.<zona>.nome;
       'foto'     uma entrada de content/fotos.json: alt.
     pt       o português, sem espaços nas pontas (os textos vazios ficam de fora);
     campo    a chave de TAMANHOS do campo português (dá o limite da tradução: limiteDaTraducao);
     modo     'frase' (a frase estampada: traduz-se o significado), 'estampado' (um valor de um grupo com `estampado: true`:
              «Mamã (Mum)») ou 'texto';
     caminho  onde está o português no ficheiro, com os índices do ficheiro (os de antes da limpeza do opcoesDe):
              'detalhes.2', 'personalizacao.pista', 'opcoes.1.valores.0.nome', 'seccoes.3.itens.2.frase',
              'tamanhos.body.valores.4', 'entrega.zonas.1.nome', 'alt'; numa cor, 'cores' se for da paleta, e null se só um
              produto a escreve assim. */
export function textosDoConteudo(tipo, obj, coresExtra = []) {
  const fora = [];
  if (!eObjecto(obj)) return fora;
  /* Com ciclos simples: o painel percorre todos os textos a cada gravação, a frio, num Worker com 10 ms de CPU. */
  const vistas = new Set();
  const mete = (chave, pt, campo, caminho, modo) => {
    if (typeof pt !== 'string' || vistas.has(chave)) return;
    const limpo = pt.trim();
    if (limpo === '') return;
    vistas.add(chave);
    fora.push({ chave, pt: limpo, campo, modo, caminho });
  };
  if (tipo === 'produto') {
    mete('nome', obj.nome, 'nome', 'nome', 'texto');
    mete('resumo', obj.resumo, 'resumo', 'resumo', 'texto');
    mete('frase', obj.frase, 'fraseEstampada', 'frase', 'frase');
    const detalhes = Array.isArray(obj.detalhes) ? obj.detalhes : [];
    for (let i = 0, n = 0; i < detalhes.length; i++) if (temTexto(detalhes[i])) mete(`detalhes.${n++}`, detalhes[i], 'detalhe', `detalhes.${i}`, 'texto');
    const ps = personalizacaoDe(obj);
    if (ps) {
      mete('personalizacao.rotulo', ps.rotulo, 'rotulo', 'personalizacao.rotulo', 'texto');
      mete('personalizacao.pista', ps.pista, 'pista', 'personalizacao.pista', 'texto');
      mete('personalizacao.opcional', ps.opcional, 'opcional', 'personalizacao.opcional', 'texto');
    }
    // os grupos do opcoesDe (com nome e dois valores ou mais), pelas mesmas regras, com os índices do ficheiro
    const opcoes = Array.isArray(obj.opcoes) ? obj.opcoes : [];
    for (let i = 0; i < opcoes.length; i++) {
      const g = opcoes[i];
      if (!grupoComNome(g)) continue;
      const grupo = g.nome.trim();
      if (grupo === GRUPO_LINGUA_DA_FRASE) continue;
      let comNome = 0;
      for (let j = 0; j < g.valores.length; j++) if (valorComNome(g.valores[j])) comNome++;
      if (comNome < 2) continue;
      mete(`opcoes.${grupo}`, grupo, 'opcaoNome', `opcoes.${i}.nome`, 'texto');
      const modo = g.estampado === true ? 'estampado' : 'texto';
      for (let j = 0; j < g.valores.length; j++) {
        if (!valorComNome(g.valores[j])) continue;
        const valor = g.valores[j].nome.trim();
        mete(`opcoes.${grupo}.${valor}`, valor, 'valorNome', `opcoes.${i}.valores.${j}.nome`, modo);
      }
    }
  } else if (tipo === 'catalogo') {
    const seccoes = Array.isArray(obj.seccoes) ? obj.seccoes : [];
    for (let i = 0; i < seccoes.length; i++) {
      const s = seccoes[i];
      if (!eObjecto(s)) continue;
      mete(`seccoes.${s.id}.nome`, s.nome, 'seccaoNome', `seccoes.${i}.nome`, 'texto');
      mete(`seccoes.${s.id}.frase`, s.frase, 'frase', `seccoes.${i}.frase`, 'texto');
      const itens = Array.isArray(s.itens) ? s.itens : [];
      for (let j = 0; j < itens.length; j++) {
        const it = itens[j];
        if (!eObjecto(it)) continue;
        mete(`seccoes.${s.id}.${it.id}.nome`, it.nome, 'itemNome', `seccoes.${i}.itens.${j}.nome`, 'texto');
        mete(`seccoes.${s.id}.${it.id}.frase`, it.frase, 'frase', `seccoes.${i}.itens.${j}.frase`, 'texto');
      }
    }
    const tamanhos = eObjecto(obj.tamanhos) ? obj.tamanhos : {};
    for (const id of Object.keys(tamanhos)) {
      const valores = tamanhos[id]?.valores;
      if (!Array.isArray(valores)) continue;
      for (let j = 0; j < valores.length; j++) mete(`tamanhos.${id}.${valores[j]}`, valores[j], 'tamanhoValor', `tamanhos.${id}.valores.${j}`, 'texto');
    }
    for (const nome of Object.keys(eObjecto(obj.cores) ? obj.cores : {})) mete(`cores.${nome}`, nome, 'corNome', 'cores', 'texto');
    for (const nome of Array.isArray(coresExtra) ? coresExtra : []) mete(`cores.${nome}`, nome, 'corNome', null, 'texto');
  } else if (tipo === 'loja') {
    for (const k of ['slogan', 'descricao', 'producao', 'preparacao']) mete(k, obj[k], k, k, 'texto');
    const e = eObjecto(obj.entrega) ? obj.entrega : {};
    mete('entrega.prazoContinente', e.prazoContinente, 'prazo', 'entrega.prazoContinente', 'texto');
    const zonas = Array.isArray(e.zonas) ? e.zonas : [];
    for (let i = 0; i < zonas.length; i++) if (eObjecto(zonas[i]) && temTexto(zonas[i].id)) mete(`entrega.${zonas[i].id}.nome`, zonas[i].nome, 'zonaNome', `entrega.zonas.${i}.nome`, 'texto');
  } else if (tipo === 'foto') {
    mete('alt', obj.alt, 'alt', 'alt', 'texto');
  }
  return fora;
}

/* Os textos que se traduzem: os textosDoConteudo que não são só nomes do glossário (`manter`, obrigatório). */
export const textosTraduziveis = (tipo, obj, manter, coresExtra = []) => textosDoConteudo(tipo, obj, coresExtra).filter((u) => eTraduzivel(u.pt, manter));

/* O tamanho máximo de uma tradução: o dobro do campo português, mais 20 (o inglês e o francês são mais compridos, e um valor
   estampado leva o português e o significado: «Mamã (Mum)»). */
export const limiteDaTraducao = (campo) => 2 * TAMANHOS[campo] + 20;

/* As entradas de uma língua (um objecto, ou nenhumas) e uma entrada que se lê (um objecto com o `t` em texto; a forma do resto
   é dos problemas). */
const entradasDe = (obj, lingua) => {
  const i18n = eObjecto(obj) ? obj[CHAVE_DAS_TRADUCOES] : null;
  return eObjecto(i18n) && eObjecto(i18n[lingua]) ? i18n[lingua] : {};
};
const entradaDe = (entradas, chave) => {
  const e = tem(entradas, chave) ? entradas[chave] : null;
  return eObjecto(e) && typeof e.t === 'string' ? e : null;
};
/* Os caminhos de um nome que é também a chave (o de uma escolha, de um valor, de um tamanho): mudar o nome muda a chave. */
const RE_NOME_NA_CHAVE = /^(?:opcoes\.\d+\.nome|opcoes\.\d+\.valores\.\d+\.nome|tamanhos\..+\.valores\.\d+)$/;

/* O PLANO DAS TRADUÇÕES, ao gravar no painel: o que fica, o que vai à IA e o que ficou desatualizado. `antes` é o objecto
   gravado (o do HEAD), `depois` o que se vai gravar, com o `i18n` que o painel tem. Para cada texto que se traduz e cada
   língua (h = o hash do português de agora; e = a entrada de `depois` na chave dele), vale a primeira regra que servir:
     1. e com o t vazio (a dona apagou a tradução no painel): vai à IA;
     2. e com o h de agora: fica («editada» com auto: false; «automática» se não);
     3. outra entrada com o mesmo h e com t, numa chave do mesmo modo (as de `depois` primeiro, depois as de `antes`; o modo
        de uma chave é o dos textos de `depois` ou, se já não for texto, o dos de `antes`): passa para esta chave, com o auto
        dela. Reordenar, tirar ou repetir uma linha nunca vai à IA;
     4. sem e, e em `antes` o mesmo caminho tinha outra chave, que já não existe, com uma tradução da dona (auto: false): ela
        passa para esta chave, desatualizada. Só nos nomes que são a chave (RE_NOME_NA_CHAVE): a dona corrigiu o nome de
        uma escolha, de um valor ou de um tamanho, e a tradução dela não se perde;
     5. e da dona (auto: false), de outro português: fica, desatualizada (nunca vai à IA);
     6. memoria(lingua, modo, h) dá um texto (a tradução do mesmo português noutro ficheiro): fica, automática;
     7. senão, vai à IA, e não fica entrada.
   As entradas das chaves que já não são textos que se traduzem saem; as que ficam não mudam de lugar, e as novas entram no
   fim. Uma entrada sem o t em texto conta como não haver entrada.
   → { i18n: { en: { <chave>: { t, h, auto } }, fr: { … } }   o que se grava antes da IA;
       pedidos: [{ lingua, chave, pt, modo, max }]            o que vai à IA (max = limiteDaTraducao do campo);
       desatualizadas: [{ lingua, chave, pt, t }];
       unidades: as de textosTraduziveis, com en e fr = { estado, t }: estado 'automatica', 'editada', 'desatualizada' ou
                 'por-traduzir' (t vazio) } */
export function planoDasTraducoes(tipo, antes, depois, { manter, coresExtra = [], memoria = null } = {}) {
  const unidades = textosTraduziveis(tipo, depois, manter, coresExtra);
  const textosDepois = textosDoConteudo(tipo, depois, coresExtra);
  const textosAntes = textosDoConteudo(tipo, antes, coresExtra);
  const modoDe = new Map(textosAntes.map((u) => [u.chave, u.modo]));
  for (const u of textosDepois) modoDe.set(u.chave, u.modo);
  const existe = new Set(textosDepois.map((u) => u.chave));
  const antesNoCaminho = new Map(textosAntes.filter((u) => RE_NOME_NA_CHAVE.test(u.caminho ?? '')).map((u) => [u.caminho, u]));
  const i18n = {};
  const pedidos = [];
  const desatualizadas = [];
  const estados = unidades.map(() => ({}));
  for (const lingua of LINGUAS_DAS_TRADUCOES) {
    const deDepois = entradasDe(depois, lingua);
    const deAntes = entradasDe(antes, lingua);
    // 3: a tradução do mesmo português, noutra chave do mesmo modo
    const doMesmoTexto = (h, modo) => {
      for (const entradas of [deDepois, deAntes]) {
        for (const k of Object.keys(entradas)) {
          const o = entradaDe(entradas, k);
          if (o && temTexto(o.t) && o.h === h && modoDe.get(k) === modo) return o;
        }
      }
      return null;
    };
    // 4: a da dona, no nome que ela mudou
    const doNomeAntigo = (u) => {
      const velha = antesNoCaminho.get(u.caminho);
      if (!velha || velha.chave === u.chave || existe.has(velha.chave)) return null;
      const o = entradaDe(deDepois, velha.chave) ?? entradaDe(deAntes, velha.chave);
      return o && o.auto === false && temTexto(o.t) ? o : null;
    };
    // → { fica: a entrada que se grava, estado }, ou null: vai à IA
    const decidir = (u) => {
      const h = hashDoTexto(u.pt);
      const e = entradaDe(deDepois, u.chave);
      if (e && e.t.trim() === '') return null;                                                          // 1
      if (e && e.h === h) return { fica: { ...e }, estado: e.auto === false ? 'editada' : 'automatica' };   // 2
      const igual = doMesmoTexto(h, u.modo);                                                            // 3
      if (igual) return { fica: { t: igual.t, h, auto: igual.auto !== false }, estado: igual.auto === false ? 'editada' : 'automatica' };
      const velha = e ? null : doNomeAntigo(u);                                                         // 4
      if (velha) return { fica: { t: velha.t, h: velha.h, auto: false }, estado: 'desatualizada' };
      if (e && e.auto === false) return { fica: { ...e }, estado: 'desatualizada' };                    // 5
      const t = memoria ? memoria(lingua, u.modo, h) : null;                                            // 6
      return temTexto(t) ? { fica: { t, h, auto: true }, estado: 'automatica' } : null;                // 7
    };
    const ficam = new Map();
    unidades.forEach((u, n) => {
      const d = decidir(u);
      if (!d) pedidos.push({ lingua, chave: u.chave, pt: u.pt, modo: u.modo, max: limiteDaTraducao(u.campo) });
      else {
        ficam.set(u.chave, d.fica);
        if (d.estado === 'desatualizada') desatualizadas.push({ lingua, chave: u.chave, pt: u.pt, t: d.fica.t });
      }
      estados[n][lingua] = d ? { estado: d.estado, t: d.fica.t } : { estado: 'por-traduzir', t: '' };
    });
    const fora = {};
    for (const k of Object.keys(deDepois)) if (ficam.has(k)) fora[k] = ficam.get(k);
    for (const [k, v] of ficam) if (!tem(fora, k)) fora[k] = v;
    i18n[lingua] = fora;
  }
  return { i18n, pedidos, desatualizadas, unidades: unidades.map((u, n) => ({ ...u, ...estados[n] })) };
}

const NOME_DA_LINGUA = Object.freeze({ en: 'inglês', fr: 'francês' });
const TRADUCOES_DE = Object.freeze({ produto: 'deste produto', catalogo: 'desta categoria', loja: 'dos dados da loja', foto: 'desta fotografia' });
const RE_HASH_DO_TEXTO = /^[0-9a-f]{12}$/;
/* O português dentro de uma mensagem: numa linha, e cortado aos 40 (sem partir um emoji ao meio). */
const citar = (pt) => {
  const letras = [...pt.replace(/\s+/g, ' ')];
  return letras.length > 40 ? `${letras.slice(0, 39).join('')}…` : letras.join('');
};

/* OS PROBLEMAS DAS TRADUÇÕES de um objecto (um produto, o catálogo, a loja, uma entrada de content/fotos.json). Só avisam,
   nunca bloqueiam nem escondem: uma tradução nunca pára a publicação, e sem uma que valha o site mostra o português.
     forma          o i18n ou uma língua não é um objecto, ou uma entrada sem o t em texto, sem o h de 12 hexadecimais ou sem
                    o auto sim ou não (só o Renato a pode corrigir);
     tamanho        mais caracteres do que limiteDaTraducao;
     controlo       caracteres invisíveis, com as regras de linha do campo português (o resumo pode mudar de linha);
     desatualizada  (lembrete) uma tradução da dona feita para outro português.
   Só se conferem as entradas dos textos de agora (as outras, o painel tira-as ao gravar), e null é o mesmo que não haver.
   → [{ regra, lingua, chave, caminho, mensagem, lembrete? }]: num problema do i18n inteiro, lingua, chave e caminho são null;
     no de uma língua, chave e caminho. O caminho é o do campo português: o painel leva lá o foco. */
export function problemasDasTraducoes(tipo, obj, { coresExtra = [] } = {}) {
  const out = [];
  const i18n = eObjecto(obj) ? obj[CHAVE_DAS_TRADUCOES] : null;
  if (ausente(i18n)) return out;
  const forma = (lingua, u) => out.push({ regra: 'forma', lingua, chave: u ? u.chave : null, caminho: u ? u.caminho : null,
    mensagem: `As traduções ${TRADUCOES_DE[tipo] || 'deste ficheiro'} não estão gravadas como deve ser. Só o Renato as pode corrigir.` });
  if (!eObjecto(i18n)) { forma(null, null); return out; }
  let textos = null;   // procuram-se só quando há entradas para conferir
  for (const lingua of LINGUAS_DAS_TRADUCOES) {
    const entradas = i18n[lingua];
    if (ausente(entradas)) continue;
    if (!eObjecto(entradas)) { forma(lingua, null); continue; }
    textos ??= textosDoConteudo(tipo, obj, coresExtra);
    /* O painel confere todas as entradas a cada gravação, num Worker com 10 ms de CPU: uma entrada boa só passa pelas
       contas abaixo, e as mensagens escrevem-se só quando há problema. */
    for (let i = 0; i < textos.length; i++) {
      const u = textos[i];
      if (!Object.hasOwn(entradas, u.chave)) continue;
      const e = entradas[u.chave];
      if (e === null || e === undefined) continue;
      if (typeof e !== 'object' || Array.isArray(e) || typeof e.t !== 'string' || typeof e.h !== 'string' || !RE_HASH_DO_TEXTO.test(e.h) || typeof e.auto !== 'boolean') { forma(lingua, u); continue; }
      const max = limiteDaTraducao(u.campo);
      const linha = u.campo !== 'resumo';
      const comprida = e.t.length > max;
      const invisiveis = (linha ? RE_CONTROLO_LINHA : RE_CONTROLO_TEXTO).test(e.t);
      const desatualizada = e.auto === false && temTexto(e.t) && e.h !== hashDoTexto(u.pt);
      if (!comprida && !invisiveis && !desatualizada) continue;
      const base = { lingua, chave: u.chave, caminho: u.caminho };
      const de = `A tradução em ${NOME_DA_LINGUA[lingua]} de «${citar(u.pt)}»`;
      if (comprida) out.push({ regra: 'tamanho', ...base, mensagem: `${de} tem mais de ${max} caracteres.` });
      if (invisiveis) out.push({ regra: 'controlo', ...base, mensagem: `${de} tem caracteres invisíveis${linha ? ' (ex.: uma mudança de linha)' : ''}. Escreva-a outra vez.` });
      if (desatualizada) out.push({ regra: 'desatualizada', ...base, mensagem: `${de} foi escrita para outro português: veja se ainda está certa. Até lá, o site mostra o português.`, lembrete: true });
    }
  }
  return out;
}
/* O fim da chave de um problema das traduções, 'i18n[:<língua>][:<chave até 80>]:<regra>' (o princípio, 'artigo:<slug>:',
   'loja:'…, é de quem o junta). */
const regraDaTraducao = (p) => ['i18n', p.lingua, p.chave === null ? null : p.chave.slice(0, 80), p.regra].filter((x) => x !== null).join(':');

/* ------------------------------------------------------------------ */
/* Os problemas de um produto                                          */
/* ------------------------------------------------------------------ */

/* Os problemas de UM produto. O painel usa-o campo a campo.
   ctx = { nome, catalogo?: catalogoDe() | null, fotos?: Set | null (as que existem), producao? }
   O que falta no ctx não se confere. */
export function problemasDoArtigo(a, ctx = {}) {
  const nome = typeof ctx.nome === 'string' ? ctx.nome : '';
  const slug = slugDoFicheiro(nome);
  const ficheiro = ficheiroDoArtigo(nome);
  const cat = ctx.catalogo && typeof ctx.catalogo === 'object' ? ctx.catalogo : null;
  const fotosExistem = ctx.fotos instanceof Set ? ctx.fotos : null;
  const out = [];
  const ecra = ecraDoArtigo(a, slug);
  const base = { ficheiro, ecra, slug };
  const chave = (regra) => `artigo:${slug}:${regra}`;
  const neutraliza = (regra, efeito, campo, mensagem, extra = {}) => out.push({ classe: 'neutraliza', chave: chave(regra), campo, efeito, mensagem, ...base, ...extra });
  const avisa = (regra, campo, mensagem, extra = {}) => out.push({ classe: 'avisa', chave: chave(regra), campo, mensagem, ...base, ...extra });
  const lembra = (regra, campo, mensagem, extra = {}) => avisa(regra, campo, mensagem, { lembrete: true, ...extra });
  if (!eObjecto(a)) return out;   // a forma do ficheiro é do problemas(): bloqueia

  // --- neutraliza: o que o site não pode mostrar --------------------------
  for (const [campo, falta, genero] of [['nome', 'o nome do produto', 'o'], ['resumo', 'a frase curta', 'a']]) {
    const x = a[campo];
    if (vazio(x)) neutraliza(campo, 'esconder', campo, `Falta ${falta}: o produto fica escondido do site até estar preenchid${genero}.`);
    else if (typeof x !== 'string') neutraliza(campo, 'esconder', campo, `«${NOMES_CAMPOS[campo]}» tem de ser texto: o produto fica escondido do site até ser corrigido.`);
  }
  /* AS CATEGORIAS (onde o produto aparece no menu): sem nenhuma que exista, o produto não tem onde
     aparecer e fica escondido; uma que já não existe só não aparece (um lembrete). */
  const cs0 = a.categorias;
  if (vazio(cs0)) neutraliza('categorias', 'esconder', 'categorias', 'Falta escolher as categorias: o produto fica escondido do site até estar em pelo menos uma.');
  else if (!Array.isArray(cs0)) neutraliza('categorias:forma', 'esconder', 'categorias', 'As categorias não estão gravadas como uma lista: o produto fica escondido do site até as escolher outra vez.');
  else {
    if (!categoriasDe(a, cat).length) neutraliza('categorias:nenhuma', 'esconder', 'categorias', 'Nenhuma das categorias do produto existe no site: fica escondido até escolher uma da lista.');
    if (cs0.length > TAMANHOS.categorias) avisa('categorias:quantas', 'categorias', `O produto está em ${cs0.length} categorias; o máximo é ${TAMANHOS.categorias}.`);
    if (new Set(cs0).size !== cs0.length) avisa('categorias:repetida', 'categorias', 'Há uma categoria repetida. Tire uma delas.');
    for (const k of cs0) {
      if (!chaveValida(k)) avisa(`categorias:${String(k).slice(0, 60)}`, 'categorias', `«${String(k).slice(0, 60)}» não é uma categoria. Escolha-as outra vez.`);
      else if (cat && !cat.categorias.includes(k)) lembra(`categorias:${k}:sem-categoria`, 'categorias', `A categoria «${k}» já não existe: o produto não aparece lá. Tire-a do produto.`);
    }
  }

  /* O preço: sem ele, o cartão e o carrinho não têm o que mostrar. Na pré-visualização aparece
     «preço por confirmar» e a ficha pede por mensagem; no site a sério fica escondido até haver um
     (DL 138/90: um produto à venda tem de ter o preço). */
  const p = a.preco;
  if (vazio(p)) {
    if (ctx.producao) neutraliza('preco:producao', 'esconder', 'preco', 'Falta o preço: o produto fica escondido do site até o escrever.');
    else lembra('preco:previa', 'preco', 'Falta o preço: na pré-visualização aparece «preço por confirmar», e no site a sério o produto fica escondido até o escrever.');
  } else if (!numeroEm(p, LIMITES.preco)) {
    neutraliza('preco', 'esconder', 'preco', 'O preço é só o número, sem € (ex.: 12 ou 16,90): o produto fica escondido do site até ser corrigido.');
  }

  // uma passagem pelos textos serve às duas regras (o «</script» e as alegações)
  const partem = [];
  const alegam = [];
  for (const [caminho, t] of textosDe(a)) {
    if (RE_PARTE_A_PAGINA.test(t)) partem.push(caminho.split('.')[0]);
    const m = t.match(RE_ALEGACOES);
    if (m) alegam.push([caminho.split('.')[0], m[0]]);
  }
  if (partem.length) {
    const campos = [...new Set(partem)];
    neutraliza('partia-a-pagina', 'esconder', campos[0], `${campos.map((c) => `«${NOMES_CAMPOS[c] || c}»`).join(', ')}: tem «</script» ou «<!--», que não podem ir para o site. O produto fica escondido do site até isso ser corrigido.`, { campos });
  }
  if (alegam.length) {
    const naTraducao = alegam[0][0] === 'i18n';
    neutraliza('alegacoes', 'esconder', alegam[0][0], `«${alegam[0][1]}»${naTraducao ? ', numa tradução (EN · FR),' : ''} é uma palavra que a lei só deixa usar com prova (ou uma certificação que não temos): o produto fica escondido do site até a tirar.`, { campos: [...new Set(alegam.map((x) => x[0]))] });
  }

  // --- fotografias ---------------------------------------------------------
  const fotos = a.fotos;
  const lista = Array.isArray(fotos) ? fotos : [];
  if (!ausente(fotos) && !Array.isArray(fotos)) avisa('fotos', 'fotos', 'As fotografias não estão gravadas como uma lista. Escolha-as outra vez.');
  const vistos = new Set();
  let boas = 0;
  lista.forEach((f, indice) => {
    const extra = { foto: f, indice };
    if (!nomeDeFotoValido(f)) {
      neutraliza(`foto-invalida:${String(f).slice(0, 80)}`, 'sem_fotografia', 'fotos', `«${String(f).slice(0, 60)}» não é uma fotografia da biblioteca: não aparece no site. Tire-a do produto e escolha-a outra vez.`, extra);
      return;
    }
    if (vistos.has(f)) { avisa(`foto-repetida:${f}`, 'fotos', 'Há uma fotografia duas vezes no produto. Tire uma delas.', extra); return; }
    vistos.add(f);
    if (fotosExistem && !fotosExistem.has(f)) {
      neutraliza(`foto-em-falta:${f}`, 'sem_fotografia', 'fotos', 'Uma das fotografias já não está na biblioteca: não aparece no site. Tire-a do produto, ou carregue-a outra vez.', extra);
      return;
    }
    boas++;
  });
  if (lista.length > TAMANHOS.fotos) avisa('fotos-a-mais', 'fotos', `O produto tem ${lista.length} fotografias; o máximo é ${TAMANHOS.fotos}. Tire as que estão a mais.`);
  /* Sem nenhuma fotografia boa, o cartão da loja não tem imagem: o produto fica escondido até ter
     uma. */
  if (!boas) neutraliza('sem-fotos', 'esconder', 'fotos', 'O produto não tem fotografias: fica escondido do site até ter pelo menos uma (a primeira é a capa).');

  // --- interruptores, números e listas fechadas ------------------------------------
  for (const b of BOOLEANOS_ARTIGO) {
    if (!ausente(a[b]) && typeof a[b] !== 'boolean') avisa(b, b, `«${NOMES_CAMPOS[b]}» tem de ser sim ou não.`);
  }
  const o = a.ordem;
  if (!ausente(o) && o !== '' && (typeof o !== 'number' || !Number.isInteger(o) || o < LIMITES.ordem[0] || o > LIMITES.ordem[1])) {
    avisa('ordem', 'ordem', `A posição é um número inteiro de 0 a ${LIMITES.ordem[1]} (mais baixo aparece primeiro).`);
  }
  const t = a.tamanhos;
  if (!ausente(t) && t !== '' && (typeof t !== 'string' || (cat && !tem(cat.tamanhos, t)))) avisa('tamanhos', 'tamanhos', 'Os tamanhos escolhidos já não existem: escolha outros da lista (ou nenhuns).');
  /* Os acréscimos por tamanho: só dos tamanhos do produto, números como os das escolhas, e pelo menos
     um tamanho sem acréscimo (o preço anunciado é o desse tamanho: memória preco-anunciado-tem-de-ser-obtenivel). */
  const st = a.suplementosTamanho;
  if (!ausente(st)) {
    if (!eObjecto(st)) avisa('suplementosTamanho', 'suplementosTamanho', 'Os acréscimos por tamanho não estão gravados como deve ser. Escreva-os outra vez.');
    else {
      const doConjunto = cat && typeof t === 'string' && tem(cat.tamanhos, t) ? cat.tamanhos[t] : null;
      for (const [tam, v] of Object.entries(st)) {
        if (!ausente(v) && v !== '' && !numeroEm(v, LIMITES.suplemento)) avisa(`suplementosTamanho.${tam.slice(0, 30)}`, 'suplementosTamanho', `O acréscimo do tamanho «${tam.slice(0, 30)}» é só o número, sem € (ex.: 5), ou fica vazio.`);
        else if (doConjunto && !doConjunto.includes(tam)) lembra(`suplementosTamanho.${tam.slice(0, 30)}:sem-tamanho`, 'suplementosTamanho', `O tamanho «${tam.slice(0, 30)}» já não está nos tamanhos do produto: o acréscimo dele não conta.`);
      }
      if (doConjunto && doConjunto.length && doConjunto.every((x) => typeof st[x] === 'number' && st[x] > 0)) avisa('suplementosTamanho:sem-base', 'suplementosTamanho', 'Pelo menos um tamanho tem de ficar sem acréscimo (o preço do produto é o desse tamanho).');
    }
  }
  if (!ausente(a.esgotado) && typeof a.esgotado !== 'boolean') avisa('esgotado', 'esgotado', '«Esgotado» tem de ser sim ou não.');
  const te = a.tamanhosEsgotados;
  if (!ausente(te) && (!Array.isArray(te) || te.some((x) => typeof x !== 'string'))) avisa('tamanhosEsgotados', 'tamanhosEsgotados', 'Os tamanhos esgotados não estão gravados como uma lista. Marque-os outra vez.');

  // --- detalhes (uma linha cada) -------------------------------------------------
  const det = a.detalhes;
  if (!ausente(det)) {
    if (!Array.isArray(det)) avisa('detalhes', 'detalhes', '«Detalhes» não está gravado como uma lista. Escreva-o outra vez.');
    else {
      if (det.length > TAMANHOS.detalhes) avisa('detalhes:quantos', 'detalhes', `«Detalhes» tem ${det.length} linhas; o máximo é ${TAMANHOS.detalhes}.`);
      det.forEach((x, i) => {
        if (typeof x !== 'string' || !x.trim()) avisa(`detalhes.${i}`, 'detalhes', `A linha ${i + 1} de «Detalhes» está vazia: escreva-a ou tire-a.`);
        else if (x.length > TAMANHOS.detalhe) avisa(`detalhes.${i}:tamanho`, 'detalhes', `A linha ${i + 1} de «Detalhes» tem mais de ${TAMANHOS.detalhe} caracteres.`);
        else if (RE_CONTROLO_LINHA.test(x)) avisa(`detalhes.${i}:controlo`, 'detalhes', `A linha ${i + 1} de «Detalhes» tem caracteres invisíveis. Escreva-a outra vez.`);
      });
    }
  }

  // --- cores ---------------------------------------------------------------------
  const cs = a.cores;
  if (!ausente(cs)) {
    if (!Array.isArray(cs)) avisa('cores', 'cores', 'As cores não estão gravadas como uma lista. Escreva-as outra vez.');
    else {
      if (cs.length > TAMANHOS.cores) avisa('cores:quantas', 'cores', `O produto tem ${cs.length} cores; o máximo é ${TAMANHOS.cores}.`);
      const nomes = new Set();
      cs.forEach((c, i) => {
        const onde = `cores.${i}`;
        if (!eObjecto(c) || !temTexto(c.nome)) { avisa(`${onde}.nome`, `${onde}.nome`, `A cor ${i + 1} não tem nome.`); return; }
        if (c.nome.length > TAMANHOS.corNome) avisa(`${onde}.nome:tamanho`, `${onde}.nome`, `O nome da cor ${i + 1} tem mais de ${TAMANHOS.corNome} caracteres.`);
        const k = c.nome.trim().toLowerCase();
        if (nomes.has(k)) avisa(`${onde}.nome:repetido`, `${onde}.nome`, `A cor «${c.nome.trim()}» está repetida.`);
        nomes.add(k);
        if (!ausente(c.foto) && c.foto !== '' && !lista.includes(c.foto)) avisa(`${onde}.foto`, `${onde}.foto`, `A fotografia da cor «${c.nome.trim()}» já não é uma das fotografias do produto: escolha outra, ou nenhuma.`);
        if (cat && amostraDaCor(cat.cores, c.nome) === undefined && noSite(a)) lembra(`cor-sem-amostra:${k}`, `${onde}.nome`, `A cor «${c.nome.trim()}» não tem amostra: na ficha aparece só o nome. Pode juntá-la em Categorias › Cores.`);
      });
    }
  }

  // --- escolhas (a manga, o desenho; com ou sem acréscimo) ----------------------------
  const ops = a.opcoes;
  if (!ausente(ops)) {
    if (!Array.isArray(ops)) avisa('opcoes', 'opcoes', 'As escolhas não estão gravadas como uma lista. Escreva-as outra vez.');
    else {
      if (ops.length > TAMANHOS.opcoes) avisa('opcoes:quantas', 'opcoes', `O produto tem ${ops.length} escolhas; o máximo é ${TAMANHOS.opcoes}.`);
      const nomesG = new Set();
      ops.forEach((g, i) => {
        const onde = `A escolha ${i + 1}`;
        if (!eObjecto(g) || !Array.isArray(g.valores)) { avisa(`opcoes.${i}`, `opcoes.${i}`, `${onde} não está como deve ser: escreva-a outra vez.`); return; }
        if (!temTexto(g.nome)) avisa(`opcoes.${i}.nome`, `opcoes.${i}.nome`, `${onde} não tem nome (ex.: Manga).`);
        else {
          if (g.nome.length > TAMANHOS.opcaoNome) avisa(`opcoes.${i}.nome:tamanho`, `opcoes.${i}.nome`, `O nome da escolha ${i + 1} tem mais de ${TAMANHOS.opcaoNome} caracteres.`);
          const k = g.nome.trim().toLowerCase();
          if (['tamanho', 'cor'].includes(k)) avisa(`opcoes.${i}.nome:reservado`, `opcoes.${i}.nome`, `«${g.nome.trim()}» já tem o seu campo no produto (Tamanhos, Cores): use-o em vez de uma escolha.`);
          if (nomesG.has(k)) avisa(`opcoes.${i}.nome:repetido`, `opcoes.${i}.nome`, `Há duas escolhas com o nome «${g.nome.trim()}».`);
          nomesG.add(k);
        }
        if (g.valores.length < 2) avisa(`opcoes.${i}:poucos`, `opcoes.${i}.valores`, `${onde} tem de ter pelo menos dois valores para escolher (com um só não aparece).`);
        if (g.valores.length > TAMANHOS.valores) avisa(`opcoes.${i}:muitos`, `opcoes.${i}.valores`, `${onde} tem ${g.valores.length} valores; o máximo é ${TAMANHOS.valores}.`);
        /* Uma escolha sem nenhum valor sem acréscimo faria o preço anunciado impossível de pagar. */
        if (g.valores.length && g.valores.every((v) => eObjecto(v) && typeof v.suplemento === 'number' && v.suplemento > 0)) {
          avisa(`opcoes.${i}:sem-base`, `opcoes.${i}.valores`, `${onde}: pelo menos um valor tem de ser sem acréscimo (o preço do produto é o desse valor).`);
        }
        const nomesV = new Set();
        g.valores.forEach((v, j) => {
          const ondeV = `opcoes.${i}.valores.${j}`;
          if (!eObjecto(v) || !temTexto(v.nome)) { avisa(`${ondeV}.nome`, ondeV, `${onde}: o valor ${j + 1} não tem nome.`); return; }
          if (v.nome.length > TAMANHOS.valorNome) avisa(`${ondeV}.nome:tamanho`, ondeV, `${onde}: o valor «${v.nome.slice(0, 30)}» tem mais de ${TAMANHOS.valorNome} caracteres.`);
          const kv = v.nome.trim().toLowerCase();
          if (nomesV.has(kv)) avisa(`${ondeV}.nome:repetido`, ondeV, `${onde}: o valor «${v.nome.trim()}» está repetido.`);
          nomesV.add(kv);
          const s = v.suplemento;
          if (!ausente(s) && s !== '' && !numeroEm(s, LIMITES.suplemento)) {
            avisa(`${ondeV}.suplemento`, `${ondeV}.suplemento`, `${onde}: o acréscimo de «${v.nome.trim()}» é só o número, sem € (ex.: 5), ou fica vazio (sem acréscimo).`);
          }
        });
      });
    }
  }

  // --- personalização ----------------------------------------------------------------
  const ps = a.personalizacao;
  if (!ausente(ps)) {
    if (!eObjecto(ps)) avisa('personalizacao', 'personalizacao', 'A personalização não está gravada como deve ser: escreva-a outra vez.');
    else {
      const campoTexto = (k, max, rotulo) => {
        const x = ps[k];
        if (ausente(x) || x === '') return;
        if (typeof x !== 'string' || x.length > max || RE_CONTROLO_LINHA.test(x)) avisa(`personalizacao.${k}`, `personalizacao.${k}`, `«${rotulo}» tem de ser um texto numa linha, até ${max} caracteres.`);
      };
      if (!temTexto(ps.rotulo)) avisa('personalizacao.rotulo', 'personalizacao.rotulo', 'Falta o nome do campo da personalização (ex.: Nome a bordar).');
      campoTexto('rotulo', TAMANHOS.rotulo, 'Nome do campo');
      campoTexto('pista', TAMANHOS.pista, 'Exemplo por baixo do campo');
      campoTexto('opcional', TAMANHOS.opcional, 'Texto da caixa');
      if (!ausente(ps.max) && ps.max !== '' && (!Number.isInteger(ps.max) || ps.max < LIMITES.max[0] || ps.max > LIMITES.max[1])) avisa('personalizacao.max', 'personalizacao.max', `O máximo de letras é um número inteiro de ${LIMITES.max[0]} a ${LIMITES.max[1]}.`);
      if (!ausente(ps.obrigatoria) && typeof ps.obrigatoria !== 'boolean') avisa('personalizacao.obrigatoria', 'personalizacao.obrigatoria', '«Obrigatória» tem de ser sim ou não.');
      if (temTexto(ps.opcional) && ps.obrigatoria === true) avisa('personalizacao:opcional-e-obrigatoria', 'personalizacao.obrigatoria', 'A personalização não pode ser ao mesmo tempo opcional (com a caixa) e obrigatória: escolha uma.');
      const s = ps.suplemento;
      if (!ausente(s) && s !== '') {
        if (!numeroEm(s, LIMITES.suplemento)) avisa('personalizacao.suplemento', 'personalizacao.suplemento', 'O acréscimo da personalização é só o número, sem € (ex.: 3), ou fica vazio.');
        else if (s > 0 && !temTexto(ps.opcional)) avisa('personalizacao.suplemento:sem-caixa', 'personalizacao.suplemento', 'O acréscimo só vale quando a personalização é opcional (a caixa que se marca). Sem caixa, ponha o valor no preço.');
      }
    }
  }

  // --- textos -------------------------------------------------------------
  const texto = (campo, max, { linha = true } = {}) => {
    const x = a[campo];
    if (ausente(x) || typeof x !== 'string') return;
    if (x.length > max) avisa(`${campo}:tamanho`, campo, `«${NOMES_CAMPOS[campo]}» tem mais de ${max} caracteres (tem ${x.length}).`);
    if ((linha ? RE_CONTROLO_LINHA : RE_CONTROLO_TEXTO).test(x)) avisa(`${campo}:controlo`, campo, `«${NOMES_CAMPOS[campo]}» tem caracteres invisíveis${linha ? ' (ex.: uma mudança de linha)' : ''}. Escreva-o outra vez.`);
  };
  texto('nome', TAMANHOS.nome);
  texto('resumo', TAMANHOS.resumo, { linha: false });
  texto('frase', TAMANHOS.fraseEstampada);

  // --- as traduções (en, fr): avisam, e nunca escondem o produto ----------------------
  for (const p of problemasDasTraducoes('produto', a)) (p.lembrete ? lembra : avisa)(regraDaTraducao(p), p.caminho ?? undefined, p.mensagem);
  return out;
}

/* ------------------------------------------------------------------ */
/* content/loja.json                                                   */
/* ------------------------------------------------------------------ */

export const SECCOES_LOJA = Object.freeze({ marca: 'A marca', entrega: 'Entregas e portes', pagamentos: 'Pagamento', empresa: 'Dados legais' });
/* O que o painel nunca muda: o nome da marca (nos textos legais e no Google), o concelho (o centro
   de arbitragem dos Termos depende dele) e as zonas de entrega (os ids e a ordem: o finalizar e o
   Worker conhecem-nas pelo id). Os portes e os nomes das zonas mudam-se. */
export const BLOQUEADOS_LOJA = Object.freeze(['nome', 'entrega.concelho']);
const CAMPOS_LOJA = Object.freeze(['nome', 'slogan', 'descricao', 'instagram', 'producao', 'preparacao', 'fotoHistoria', 'entrega', 'pagamentos', 'empresa']);

export function problemasDaLoja(d, { producao = false } = {}) {
  const ficheiro = FICHEIROS.loja;
  const out = [];
  const ecraDe = (s) => `Dados da loja › ${SECCOES_LOJA[s] || s}`;
  const bloqueia = (chave, s, campo, mensagem) => out.push({ classe: 'bloqueia', chave: `loja:${chave}`, ficheiro, ecra: ecraDe(s), campo, mensagem });
  const avisa = (chave, s, campo, mensagem, extra = {}) => out.push({ classe: 'avisa', chave: `loja:${chave}`, ficheiro, ecra: ecraDe(s), campo, mensagem, ...extra });
  const legal = (chave, s, campo, mensagem) => (producao ? bloqueia(`${chave}:producao`, s, campo, mensagem) : avisa(chave, s, campo, mensagem, { lembrete: true }));
  if (!eObjecto(d)) { bloqueia('forma', 'marca', undefined, 'Os dados da loja não têm a forma certa. Só o Renato os pode corrigir.'); return out; }

  if (!temTexto(d.nome)) bloqueia('nome', 'marca', 'nome', 'Falta o nome da marca. Só o Renato o pode repor.');
  const linha = (k, s, max, rotulo, { obrigatorio = false } = {}) => {
    const x = d[k];
    if (vazio(x)) { if (obrigatorio) avisa(k, s, k, `Falta «${rotulo}».`); return; }
    if (typeof x !== 'string' || x.length > max || RE_CONTROLO_LINHA.test(x)) avisa(`${k}:forma`, s, k, `«${rotulo}» tem de ser um texto numa linha, até ${max} caracteres.`);
  };
  linha('slogan', 'marca', TAMANHOS.slogan, 'Frase da marca');
  linha('descricao', 'marca', TAMANHOS.descricao, 'Descrição para o Google', { obrigatorio: true });
  linha('producao', 'entrega', TAMANHOS.producao, 'Tempo de produção', { obrigatorio: true });
  linha('preparacao', 'entrega', TAMANHOS.preparacao, 'Preparação dos artigos sem personalização', { obrigatorio: true });
  if (!vazio(d.fotoHistoria) && !nomeDeFotoValido(d.fotoHistoria)) avisa('fotoHistoria', 'marca', 'fotoHistoria', 'A fotografia de «A nossa história» não é uma da biblioteca: escolha outra.');
  /* Todas as páginas levam o Instagram (o rodapé, os contactos, o «Pedir por mensagem» dos produtos sem
     preço): sem ele as ligações partiam-se. */
  if (vazio(d.instagram)) bloqueia('instagram:vazio', 'marca', 'instagram', 'Falta o Instagram da loja: todas as páginas levam a ligação para lá e para as mensagens.');
  else if (!(typeof d.instagram === 'string' && RE_INSTAGRAM.test(d.instagram))) avisa('instagram', 'marca', 'instagram', 'O Instagram é só o nome da conta, sem @ nem endereço (ex.: franjakids).');

  // --- entrega ------------------------------------------------------------------------
  const e = d.entrega;
  if (!eObjecto(e)) bloqueia('entrega:forma', 'entrega', 'entrega', 'A secção «Entregas e portes» não está gravada, e sem ela o site não se consegue gerar. Só o Renato a pode repor.');
  else {
    const zonas = e.zonas;
    if (!Array.isArray(zonas) || zonas.length !== ZONAS.length || zonas.some((z, i) => !eObjecto(z) || z.id !== ZONAS[i])) {
      bloqueia('entrega.zonas:forma', 'entrega', 'entrega.zonas', 'As zonas de entrega não estão como o site precisa. Só o Renato as pode repor.');
    } else {
      zonas.forEach((z, i) => {
        const onde = `entrega.zonas.${i}`;
        if (!temTexto(z.nome) || z.nome.length > TAMANHOS.zonaNome || RE_CONTROLO_LINHA.test(z.nome)) avisa(`${onde}.nome`, 'entrega', `${onde}.nome`, `O nome da entrega ${i + 1} tem de ser um texto numa linha, até ${TAMANHOS.zonaNome} caracteres.`);
        if (!ausente(z.portes) && z.portes !== '' && !numeroEm(z.portes, LIMITES.portes)) avisa(`${onde}.portes`, 'entrega', `${onde}.portes`, 'Os portes são só o número, sem € (ex.: 3,50), 0 para grátis, ou ficam vazios (por confirmar).');
        if (z.id === 'mao' && typeof z.portes === 'number' && z.portes > 0) avisa(`${onde}.portes:mao`, 'entrega', `${onde}.portes`, 'O levantamento em mão é sem custo: deixe 0.');
      });
      const continente = zonas[0];
      /* Chave própria (:vazio): a do campo, sem mais nada, é a do aviso «os portes são só o número». Com a
         mesma chave, um valor mau escrito ali não contava como novo para o Worker do painel, porque o
         HEAD já tinha o lembrete (achado pelo painel, 9 nov 2026). */
      if (ausente(continente.portes) || continente.portes === '') legal('entrega.zonas.0.portes:vazio', 'entrega', 'entrega.zonas.0.portes', 'Faltam os portes para Portugal continental: o site diz «por confirmar» e a lei pede-os antes da encomenda (DL 24/2014, art. 4.º).');
    }
    const g = e.gratisAPartirDe;
    if (!ausente(g) && g !== '' && !numeroEm(g, LIMITES.gratis)) avisa('entrega.gratisAPartirDe', 'entrega', 'entrega.gratisAPartirDe', 'O valor dos portes grátis é só o número, sem € (ex.: 50), ou fica vazio (sem portes grátis).');
    for (const [k, max, rotulo] of [['prazoContinente', TAMANHOS.prazo, 'Prazo dos CTT'], ['concelho', TAMANHOS.concelho, 'Concelho']]) {
      const x = e[k];
      if (vazio(x)) avisa(`entrega.${k}`, 'entrega', `entrega.${k}`, `Falta «${rotulo}».`);
      else if (typeof x !== 'string' || x.length > max || RE_CONTROLO_LINHA.test(x)) avisa(`entrega.${k}:forma`, 'entrega', `entrega.${k}`, `«${rotulo}» tem de ser um texto numa linha, até ${max} caracteres.`);
    }
  }

  // --- pagamento ----------------------------------------------------------------------
  const pg = d.pagamentos;
  if (!ausente(pg) && (!eObjecto(pg) || (!ausente(pg.modo) && !tem(MODOS_PAGAMENTO, pg.modo)))) avisa('pagamentos.modo', 'pagamentos', 'pagamentos.modo', 'O modo da loja online tem de ser um da lista.');

  // --- dados legais ---------------------------------------------------------------------
  const em = d.empresa;
  if (!eObjecto(em)) bloqueia('empresa:forma', 'empresa', 'empresa', 'A secção «Dados legais» não está gravada, e sem ela os Termos não se conseguem gerar. Só o Renato a pode repor.');
  else {
    const texto = (k, max, rotulo) => {
      const x = em[k];
      if (vazio(x)) return false;
      if (typeof x !== 'string' || x.length > max || RE_CONTROLO_LINHA.test(x)) { avisa(`empresa.${k}:forma`, 'empresa', `empresa.${k}`, `«${rotulo}» tem de ser um texto numa linha, até ${max} caracteres.`); return false; }
      return true;
    };
    if (!texto('nome', TAMANHOS.empresaNome, 'Nome ou firma')) { if (vazio(em.nome)) legal('empresa.nome', 'empresa', 'empresa.nome', 'Falta o nome de quem vende (a firma, ou o nome do empresário): a lei pede-o no site (DL 7/2004, art. 10.º).'); }
    if (!texto('morada', TAMANHOS.morada, 'Morada')) { if (vazio(em.morada)) legal('empresa.morada', 'empresa', 'empresa.morada', 'Falta a morada: a lei pede-a no site (DL 7/2004, art. 10.º).'); }
    if (vazio(em.nif)) legal('empresa.nif', 'empresa', 'empresa.nif', 'Falta o NIF: a lei pede-o no site (DL 7/2004, art. 10.º).');
    else if (!nifValido(em.nif)) avisa('empresa.nif:invalido', 'empresa', 'empresa.nif', 'O NIF não está certo (9 algarismos, e o último é de controlo).');
    if (vazio(em.email)) legal('empresa.email', 'empresa', 'empresa.email', 'Falta o email da loja: a lei pede um contacto por email no site (DL 7/2004, art. 10.º), e os clientes respondem para lá.');
    else if (!emailValido(em.email)) avisa('empresa.email:invalido', 'empresa', 'empresa.email', 'O email não parece estar certo (ex.: ola@franjakids.com).');
    if (!vazio(em.telefone) && !numeroPortugues(em.telefone)) avisa('empresa.telefone', 'empresa', 'empresa.telefone', 'O telefone tem de ser um número português de 9 algarismos.');
  }

  // --- as traduções (en, fr) ------------------------------------------------------------------
  for (const p of problemasDasTraducoes('loja', d)) {
    const s = p.chave === null || ['slogan', 'descricao'].includes(p.chave) ? 'marca' : 'entrega';
    avisa(regraDaTraducao(p), s, p.caminho ?? undefined, p.mensagem, p.lembrete ? { lembrete: true } : {});
  }
  for (const k of Object.keys(d)) if (k !== CHAVE_DAS_TRADUCOES && !CAMPOS_LOJA.includes(k)) avisa(`chave:${k.slice(0, 40)}`, 'marca', undefined, `Os dados da loja têm um campo que o site não conhece («${k.slice(0, 40)}»). Só o Renato o pode tirar.`);
  return out;
}

/* ------------------------------------------------------------------ */
/* content/catalogo.json                                               */
/* ------------------------------------------------------------------ */

export const SECCOES_CATALOGO = Object.freeze({ seccoes: 'Menu', tamanhos: 'Tamanhos', cores: 'Cores' });
/* A COR DO CARTÃO de uma categoria dos Presentes em «Para quem é?», na página inicial (30 nov 2026: «Dá para
   escolher se quero verde ou rosa no Backoffice?»). Sem nenhuma, a automática: o xadrez das 2 colunas do
   telemóvel, pela posição (src/paginas.mjs). */
export const CORES_DOS_CARTOES = Object.freeze(['rosa', 'verde']);

/* `coresExtra`: as cores que os produtos usam (coresDosProdutos), cujas traduções também estão no catálogo. */
export function problemasDoCatalogo(c, { fotos = null, coresExtra = [] } = {}) {
  const ficheiro = FICHEIROS.catalogo;
  const out = [];
  const ecraDe = (s) => `Categorias › ${SECCOES_CATALOGO[s] || s}`;
  const bloqueia = (chave, s, campo, mensagem) => out.push({ classe: 'bloqueia', chave: `catalogo:${chave}`, ficheiro, ecra: ecraDe(s), campo, mensagem });
  const avisa = (chave, s, campo, mensagem, extra = {}) => out.push({ classe: 'avisa', chave: `catalogo:${chave}`, ficheiro, ecra: ecraDe(s), campo, mensagem, ...extra });
  const fotoBoa = (f) => nomeDeFotoValido(f) && (!(fotos instanceof Set) || fotos.has(f));
  const textoNumaLinha = (x, max) => typeof x === 'string' && x.trim() !== '' && x.length <= max && !RE_CONTROLO_LINHA.test(x);
  if (!eObjecto(c)) { bloqueia('forma', 'seccoes', undefined, 'O catálogo não tem a forma certa. Só o Renato o pode corrigir.'); return out; }

  // --- as secções do menu e as suas categorias: a estrutura das páginas ----------------------
  const ss = c.seccoes;
  if (!Array.isArray(ss) || !ss.length) bloqueia('seccoes:forma', 'seccoes', 'seccoes', 'O menu não está gravado como o site precisa. Só o Renato o pode repor.');
  else {
    if (ss.length > TAMANHOS.seccoes) avisa('seccoes:quantas', 'seccoes', 'seccoes', `O menu tem ${ss.length} secções; o máximo é ${TAMANHOS.seccoes}.`);
    const ids = new Set();
    const nomes = new Set();
    ss.forEach((x, i) => {
      const k = `seccoes.${i}`;
      if (!eObjecto(x) || !slugValido(x.id)) { bloqueia(`${k}:id`, 'seccoes', k, `A secção ${i + 1} do menu não tem um endereço válido. Só o Renato a pode corrigir.`); return; }
      const rot = temTexto(x.nome) ? x.nome.trim() : x.id;
      if (ENDERECOS_RESERVADOS.includes(x.id)) bloqueia(`seccoes.${x.id}:reservado`, 'seccoes', k, `A secção «${rot}» tem o endereço de uma página do site (/${x.id}/). Só o Renato a pode corrigir.`);
      if (ids.has(x.id)) bloqueia(`seccoes.${x.id}:repetida`, 'seccoes', k, `Há duas secções com o endereço «${x.id}». Só o Renato as pode corrigir.`);
      ids.add(x.id);
      if (!textoNumaLinha(x.nome, TAMANHOS.seccaoNome)) avisa(`${k}.nome`, 'seccoes', `${k}.nome`, `O nome da secção ${i + 1} tem de ser um texto numa linha, até ${TAMANHOS.seccaoNome} caracteres.`);
      else {
        const n = x.nome.trim().toLowerCase();
        if (nomes.has(n)) avisa(`${k}.nome:repetido`, 'seccoes', `${k}.nome`, `Há duas secções com o nome «${x.nome.trim()}». Mude o nome de uma delas.`);
        nomes.add(n);
      }
      if (!ausente(x.frase) && x.frase !== '' && !textoNumaLinha(x.frase, TAMANHOS.frase)) avisa(`${k}.frase`, 'seccoes', `${k}.frase`, `A frase da secção «${rot}» tem de ser um texto numa linha, até ${TAMANHOS.frase} caracteres.`);
      if (!ausente(x.foto) && x.foto !== '' && !fotoBoa(x.foto)) avisa(`${k}.foto`, 'seccoes', `${k}.foto`, `A fotografia da secção «${rot}» não está na biblioteca: escolha outra, ou nenhuma.`);
      const its = x.itens;
      if (!Array.isArray(its)) { bloqueia(`${k}.itens:forma`, 'seccoes', `${k}.itens`, `As categorias da secção «${rot}» não estão gravadas como uma lista. Só o Renato as pode repor.`); return; }
      if (its.length > TAMANHOS.itens) avisa(`${k}.itens:quantos`, 'seccoes', `${k}.itens`, `A secção «${rot}» tem ${its.length} categorias; o máximo é ${TAMANHOS.itens}.`);
      if (!its.length) avisa(`${k}.itens:vazia`, 'seccoes', `${k}.itens`, `A secção «${rot}» não tem categorias: não aparece no site.`, { lembrete: true });
      const idsI = new Set();
      const nomesI = new Set();
      its.forEach((it, j) => {
        const kj = `${k}.itens.${j}`;
        if (!eObjecto(it) || !slugValido(it.id)) { bloqueia(`${kj}:id`, 'seccoes', kj, `A categoria ${j + 1} de «${rot}» não tem um endereço válido. Só o Renato a pode corrigir.`); return; }
        if (idsI.has(it.id)) bloqueia(`seccoes.${x.id}.${it.id}:repetida`, 'seccoes', kj, `Há duas categorias com o endereço «${it.id}» em «${rot}». Só o Renato as pode corrigir.`);
        idsI.add(it.id);
        if (!textoNumaLinha(it.nome, TAMANHOS.itemNome)) avisa(`${kj}.nome`, 'seccoes', `${kj}.nome`, `O nome da categoria ${j + 1} de «${rot}» tem de ser um texto numa linha, até ${TAMANHOS.itemNome} caracteres.`);
        else {
          const n = it.nome.trim().toLowerCase();
          if (nomesI.has(n)) avisa(`${kj}.nome:repetido`, 'seccoes', `${kj}.nome`, `Há duas categorias com o nome «${it.nome.trim()}» em «${rot}». Mude o nome de uma delas.`);
          nomesI.add(n);
        }
        if (!ausente(it.frase) && it.frase !== '' && !textoNumaLinha(it.frase, TAMANHOS.frase)) avisa(`${kj}.frase`, 'seccoes', `${kj}.frase`, `A frase da categoria «${temTexto(it.nome) ? it.nome.trim() : it.id}» tem de ser um texto numa linha, até ${TAMANHOS.frase} caracteres.`);
        if (!ausente(it.foto) && it.foto !== '' && !fotoBoa(it.foto)) avisa(`${kj}.foto`, 'seccoes', `${kj}.foto`, `A fotografia da categoria «${temTexto(it.nome) ? it.nome.trim() : it.id}» não está na biblioteca: escolha outra, ou nenhuma.`);
        if (!ausente(it.cor) && !CORES_DOS_CARTOES.includes(it.cor)) avisa(`${kj}.cor`, 'seccoes', `${kj}.cor`, `A cor do cartão da categoria «${temTexto(it.nome) ? it.nome.trim() : it.id}» tem de ser rosa ou verde.`);
      });
    });
  }
  for (const k of Object.keys(c)) if (k !== CHAVE_DAS_TRADUCOES && !Object.keys(SECCOES_CATALOGO).includes(k)) avisa(`chave:${k.slice(0, 40)}`, 'seccoes', undefined, `O catálogo tem um campo que o site não conhece («${k.slice(0, 40)}»). Só o Renato o pode tirar.`);

  // --- tamanhos ---------------------------------------------------------------------
  const ts = c.tamanhos;
  if (!eObjecto(ts)) bloqueia('tamanhos:forma', 'tamanhos', 'tamanhos', 'Os tamanhos não estão gravados como o site precisa. Só o Renato os pode repor.');
  else {
    const entradas = Object.entries(ts);
    if (entradas.length > TAMANHOS.conjuntos) avisa('tamanhos:quantos', 'tamanhos', 'tamanhos', `Há ${entradas.length} conjuntos de tamanhos; o máximo é ${TAMANHOS.conjuntos}.`);
    for (const [id, t] of entradas) {
      const onde = `tamanhos.${id}`;
      if (!slugValido(id) || !eObjecto(t) || !Array.isArray(t.valores)) { bloqueia(`${onde}:forma`, 'tamanhos', onde, `O conjunto de tamanhos «${id.slice(0, 40)}» não tem a forma certa. Só o Renato o pode corrigir.`); continue; }
      if (!textoNumaLinha(t.nome, TAMANHOS.conjuntoNome)) avisa(`${onde}.nome`, 'tamanhos', `${onde}.nome`, `O nome do conjunto «${id}» tem de ser um texto numa linha, até ${TAMANHOS.conjuntoNome} caracteres.`);
      if (!t.valores.length) avisa(`${onde}:vazio`, 'tamanhos', `${onde}.valores`, `O conjunto «${temTexto(t.nome) ? t.nome.trim() : id}» não tem tamanhos.`);
      if (t.valores.length > TAMANHOS.tamanhoValores) avisa(`${onde}:muitos`, 'tamanhos', `${onde}.valores`, `O conjunto «${temTexto(t.nome) ? t.nome.trim() : id}» tem ${t.valores.length} tamanhos; o máximo é ${TAMANHOS.tamanhoValores}.`);
      const vistos = new Set();
      t.valores.forEach((v, j) => {
        if (!textoNumaLinha(v, TAMANHOS.tamanhoValor)) { avisa(`${onde}.valores.${j}`, 'tamanhos', `${onde}.valores.${j}`, `O tamanho ${j + 1} de «${temTexto(t.nome) ? t.nome.trim() : id}» tem de ser um texto curto (até ${TAMANHOS.tamanhoValor} caracteres).`); return; }
        const k = v.trim().toLowerCase();
        if (vistos.has(k)) avisa(`${onde}.valores.${j}:repetido`, 'tamanhos', `${onde}.valores.${j}`, `O tamanho «${v.trim()}» está repetido em «${temTexto(t.nome) ? t.nome.trim() : id}».`);
        vistos.add(k);
      });
      // o stock do conjunto (9 dez 2026): os tamanhos esgotados em todos os produtos, uma lista de textos
      if (!ausente(t.esgotados) && (!Array.isArray(t.esgotados) || t.esgotados.some((x) => typeof x !== 'string'))) avisa(`${onde}.esgotados`, 'tamanhos', `${onde}.esgotados`, `Os tamanhos esgotados de «${temTexto(t.nome) ? t.nome.trim() : id}» não estão gravados como uma lista. Marque-os outra vez.`);
    }
  }

  // --- a paleta das cores (as amostras da ficha) ------------------------------------------
  const cores = c.cores;
  if (!ausente(cores)) {
    if (!eObjecto(cores)) avisa('cores:forma', 'cores', 'cores', 'As cores não estão gravadas como deve ser.');
    else {
      const entradas = Object.entries(cores);
      if (entradas.length > TAMANHOS.paleta) avisa('cores:quantas', 'cores', 'cores', `Há ${entradas.length} cores; o máximo é ${TAMANHOS.paleta}.`);
      for (const [nome, hex] of entradas) {
        if (!textoNumaLinha(nome, TAMANHOS.corNome)) avisa(`cores.${nome.slice(0, 30)}:nome`, 'cores', 'cores', `O nome da cor «${nome.slice(0, 30)}» tem de ser um texto curto (até ${TAMANHOS.corNome} caracteres).`);
        if (!RE_HEX.test(String(hex))) avisa(`cores.${nome.slice(0, 30)}:hex`, 'cores', 'cores', `A amostra da cor «${nome.slice(0, 30)}» não é uma cor (ex.: #F2B8C6).`);
      }
    }
  }

  // --- as traduções (en, fr): o ecrã é o da parte do catálogo (seccoes, tamanhos, cores) --------------
  for (const p of problemasDasTraducoes('catalogo', c, { coresExtra })) {
    avisa(regraDaTraducao(p), p.chave === null ? 'seccoes' : p.chave.split('.')[0], p.caminho ?? undefined, p.mensagem, p.lembrete ? { lembrete: true } : {});
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* content/fotos.json                                                  */
/* ------------------------------------------------------------------ */

/* { <nome>: { alt, foco } }: a descrição (o texto alternativo, que o leitor de ecrã lê e o Google
   indexa) e o ponto de foco («50% 45%», o que fica à vista quando a fotografia é cortada). */
export function problemasDasFotos(valor, ficheirosFotos = null) {
  const ficheiro = FICHEIROS.fotos;
  const out = [];
  const bloqueia = (chave, foto, mensagem, extra = {}) => out.push({ classe: 'bloqueia', chave: `fotos:${chave}`, ficheiro, ecra: foto ? `Fotografias › ${foto}` : 'Fotografias', campo: foto ? 'alt' : undefined, mensagem, ...extra });
  const avisa = (chave, foto, campo, mensagem, extra = {}) => out.push({ classe: 'avisa', chave: `fotos:${chave}`, ficheiro, ecra: `Fotografias › ${foto}`, campo, mensagem, foto, ...extra });
  const l = lerJson(valor);
  if (!eObjecto(l.obj)) { bloqueia('forma', null, 'As descrições das fotografias não têm a forma certa. Só o Renato as pode corrigir.'); return out; }
  for (const [n, d] of Object.entries(l.obj)) {
    if (!eObjecto(d)) { avisa(`${n.slice(0, 60)}:forma`, n, 'alt', `A descrição da fotografia «${n.slice(0, 60)}» não está gravada como deve ser: escreva-a outra vez.`); continue; }
    if (!temTexto(d.alt)) avisa(`${n.slice(0, 60)}:sem-alt`, n, 'alt', 'Falta a descrição desta fotografia (o que se vê nela, para quem não a vê).');
    else if (d.alt.length > TAMANHOS.alt || RE_CONTROLO_LINHA.test(d.alt)) avisa(`${n.slice(0, 60)}:alt`, n, 'alt', `A descrição tem de ser um texto numa linha, até ${TAMANHOS.alt} caracteres.`);
    if (!ausente(d.foco) && d.foco !== '' && !focoValido(d.foco)) avisa(`${n.slice(0, 60)}:foco`, n, 'foco', 'O ponto de foco não está certo: escolha-o outra vez na fotografia.');
    // as traduções da descrição (en, fr)
    for (const p of problemasDasTraducoes('foto', d)) avisa(`${n.slice(0, 60)}:${regraDaTraducao(p)}`, n, p.caminho ?? 'alt', p.mensagem, p.lembrete ? { lembrete: true } : {});
  }
  if (Array.isArray(ficheirosFotos)) {
    for (const n of ficheirosFotos) {
      /* Um ficheiro com um nome que o site não aceita (posto à mão: «Foto 1.jpg»): o painel não lhe
         consegue dar descrição — é do Renato. */
      if (!nomeDeFotoValido(n)) { bloqueia(`${String(n).slice(0, 60)}:nome-do-ficheiro`, undefined, `Há uma fotografia na biblioteca com um nome que o site não aceita («${String(n).slice(0, 60)}»: só minúsculas, algarismos e hífens). Só o Renato a pode corrigir.`, { foto: n }); continue; }
      if (!tem(l.obj, n)) bloqueia(`${n}:sem-entrada`, n, `A fotografia «${n}» não tem descrição: escreva-a.`, { foto: n });
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Todos                                                               */
/* ------------------------------------------------------------------ */

/* problemas(dados, opcoes) → [problema]
 *   opcoes: { producao?: boolean } */
export function problemas(dados = {}, opcoes = {}) {
  const lista = [];
  const d = eObjecto(dados) ? dados : {};
  // cada documento lê-se uma vez (as fotografias e o catálogo servem a mais de uma regra)
  const documentos = {};
  const ler = (k) => (documentos[k] ??= lerJson(d[k]));
  const fotos = fotosQueExistem({ ficheirosFotos: d.ficheirosFotos, fotos: ler('fotos').obj });
  const catalogo = tem(d, 'catalogo') ? catalogoDe(ler('catalogo').obj) : null;

  const umFicheiro = (k, rotulo, fn) => {
    if (!tem(d, k)) return;
    const l = ler(k);
    const ficheiro = FICHEIROS[k];
    if (l.ausente) lista.push({ classe: 'bloqueia', chave: `${k}:ausente`, ficheiro, ecra: rotulo, mensagem: `Falta o ficheiro ${ficheiro}: sem ele o site não se consegue gerar. Só o Renato o pode repor.` });
    else if (l.ilegivel) lista.push({ classe: 'bloqueia', chave: `${k}:ilegivel`, ficheiro, ecra: rotulo, mensagem: `${rotulo}: o ficheiro não se consegue ler (JSON inválido: ${l.ilegivel}). Só o Renato o pode corrigir.` });
    else lista.push(...fn(l.obj));
  };
  umFicheiro('loja', 'Dados da loja', (o) => problemasDaLoja(o, { producao: Boolean(opcoes.producao) }));
  umFicheiro('fotos', 'Fotografias', (o) => problemasDasFotos(o, Array.isArray(d.ficheirosFotos) ? d.ficheirosFotos : null));
  /* Cada produto lê-se uma vez. As cores que os produtos usam vão para o catálogo (as traduções delas estão lá), mas só
     quando o catálogo tem traduções: sem elas não há o que conferir. */
  const mapa = eObjecto(d.artigos) ? d.artigos : {};
  const lidos = Object.keys(mapa).sort().filter((nome) => !ausente(mapa[nome])).map((nome) => [nome, lerJson(mapa[nome])]);
  const comTraducoes = (o) => eObjecto(o) && eObjecto(o[CHAVE_DAS_TRADUCOES]);
  umFicheiro('catalogo', 'Categorias', (o) => problemasDoCatalogo(o, { fotos, coresExtra: comTraducoes(o) ? coresDosProdutos(lidos.map(([, l]) => l.obj).filter(eObjecto)) : [] }));

  for (const [nome, l] of lidos) {
    const slug = slugDoFicheiro(nome);
    const ficheiro = ficheiroDoArtigo(nome);
    const ecra = `Produtos › ${slug}`;
    const base = { ficheiro, slug };
    if (l.ilegivel) { lista.push({ classe: 'bloqueia', chave: `artigo:${slug}:ilegivel`, ecra, ...base, mensagem: `O ficheiro deste produto não se consegue ler (JSON inválido: ${l.ilegivel}). Só o Renato o pode corrigir.` }); continue; }
    if (!eObjecto(l.obj)) { lista.push({ classe: 'bloqueia', chave: `artigo:${slug}:forma`, ecra, ...base, mensagem: 'O ficheiro deste produto não tem a forma de um produto. Só o Renato o pode corrigir.' }); continue; }
    if (!slugValido(slug)) { lista.push({ classe: 'bloqueia', chave: `artigo:${slug}:endereco`, ecra, ...base, mensagem: `O nome do ficheiro («${nome}») não é um endereço válido (só minúsculas, algarismos e hífenes). Só o Renato o pode corrigir.` }); continue; }
    lista.push(...problemasDoArtigo(l.obj, { nome, catalogo, fotos, producao: Boolean(opcoes.producao) }));
    const bytes = l.texto !== null ? bytesDe(l.texto) : bytesDe(serializar(l.obj));
    if (bytes > TECTOS.artigoBytes * TECTOS.aviso) lista.push({ classe: 'avisa', lembrete: true, chave: `artigo:${slug}:tecto`, ecra: ecraDoArtigo(l.obj, slug), ...base, mensagem: `Este produto está a chegar ao limite do painel (${Math.round(bytes / 1024)} de ${TECTOS.artigoBytes / 1024} KB): encurte os textos.` });
  }
  return lista;
}

/* ------------------------------------------------------------------ */
/* A cópia que o gerador lê                                            */
/* ------------------------------------------------------------------ */

/* neutralizar(dados, lista) → { artigos: { <nome>: objecto }, efeitos, mudou }
 *   Os problemas «neutraliza» aplicados a uma CÓPIA dos produtos (o repositório não muda):
 *     · esconder       — publicado: false (sai do site, como um rascunho);
 *     · sem_fotografia — a fotografia sai da lista.
 *   efeitos: o que muda NO SITE, por produto: [{ ficheiro, slug, nome, efeitos, motivos }] */
export function neutralizar(dados = {}, lista = []) {
  const d = eObjecto(dados) ? dados : {};
  const porFicheiro = new Map();
  for (const p of Array.isArray(lista) ? lista : []) {
    if (p && p.classe === 'neutraliza' && typeof p.ficheiro === 'string') porFicheiro.set(p.ficheiro, [...(porFicheiro.get(p.ficheiro) || []), p]);
  }
  const artigos = {};
  const efeitos = [];
  let mudou = false;
  const mapa = eObjecto(d.artigos) ? d.artigos : {};
  for (const nome of Object.keys(mapa).sort()) {
    const l = lerJson(mapa[nome]);
    if (!eObjecto(l.obj)) continue;
    const a = JSON.parse(JSON.stringify(l.obj));
    const prs = porFicheiro.get(ficheiroDoArtigo(nome)) || [];
    const feitos = []; const motivos = [];
    if (prs.some((p) => p.efeito === 'esconder')) {
      if (a.publicado !== false) { a.publicado = false; feitos.push('esconder'); mudou = true; }
      motivos.push(...prs.filter((p) => p.efeito === 'esconder').map((p) => p.mensagem));
    }
    const tirar = new Set(prs.filter((p) => p.efeito === 'sem_fotografia').map((p) => String(p.foto)));
    if (tirar.size && Array.isArray(a.fotos)) {
      a.fotos = a.fotos.filter((f) => !tirar.has(String(f)));
      mudou = true;
      if (!feitos.includes('esconder')) { feitos.push('sem_fotografia'); motivos.push(...prs.filter((p) => p.efeito === 'sem_fotografia').map((p) => p.mensagem)); }
    }
    artigos[nome] = a;
    if (feitos.length) efeitos.push({ ficheiro: ficheiroDoArtigo(nome), slug: slugDoFicheiro(nome), nome: nomeDoArtigo(l.obj, slugDoFicheiro(nome)), efeitos: feitos, motivos });
  }
  return { artigos, efeitos, mudou };
}

const DESCRICAO_EFEITOS = { esconder: 'escondido do site', sem_fotografia: 'com fotografias que não aparecem' };
export const descreverEfeitos = (e) => e.efeitos.map((x) => DESCRICAO_EFEITOS[x] || x).join(' e ');

/* ------------------------------------------------------------------ */
/* O que o painel não pode mudar ao gravar                             */
/* ------------------------------------------------------------------ */

const valorEmCaminho = (o, caminho) => caminho.split('.').reduce((x, k) => (eObjecto(x) ? x[k] : undefined), o);

/* mudancasBloqueadas(antes, depois, qual) → [{ caminho, motivo }] ([] = pode gravar)
 *   'artigo':   as chaves que não são CAMPOS_ARTIGO não mudam (menos as traduções, CHAVE_DAS_TRADUCOES);
 *   'loja':     BLOQUEADOS_LOJA não mudam, as zonas são as mesmas pela mesma ordem (o id), e não
 *               aparecem campos novos (as traduções podem entrar);
 *   'catalogo': só não entram campos novos (as secções, as categorias, os tamanhos, as cores e as
 *               traduções são da dona). */
export function mudancasBloqueadas(antes, depois, qual = 'loja') {
  const out = [];
  const a = eObjecto(antes) ? antes : {}; const d = eObjecto(depois) ? depois : {};
  if (qual === 'artigo') {
    for (const k of new Set([...Object.keys(a), ...Object.keys(d)])) {
      if (CAMPOS_ARTIGO.includes(k) || k === CHAVE_DAS_TRADUCOES || mesmoValor(a[k], d[k])) continue;
      out.push({ caminho: k, motivo: tem(a, k) ? 'mudou' : 'chave_nova' });
    }
    return out;
  }
  if (qual === 'catalogo') {
    /* As secções e as categorias são da dona (juntar, mudar o nome, ordenar, tirar): o que não muda é o
       endereço das que ficam. Como são listas, um endereço «mudado» é uma que saiu e outra que entrou —
       e isso pode. Só os campos que o site não conhece não entram. */
    for (const k of Object.keys(d)) if (!tem(a, k) && k !== CHAVE_DAS_TRADUCOES && !Object.keys(SECCOES_CATALOGO).includes(k)) out.push({ caminho: k, motivo: 'chave_nova' });
    return out;
  }
  for (const caminho of BLOQUEADOS_LOJA) if (!mesmoValor(valorEmCaminho(a, caminho), valorEmCaminho(d, caminho))) out.push({ caminho, motivo: 'mudou' });
  const za = Array.isArray(a.entrega?.zonas) ? a.entrega.zonas.map((z) => (eObjecto(z) ? z.id : null)) : null;
  const zd = Array.isArray(d.entrega?.zonas) ? d.entrega.zonas.map((z) => (eObjecto(z) ? z.id : null)) : null;
  if (!mesmoValor(za, zd)) out.push({ caminho: 'entrega.zonas', motivo: 'mudou' });
  for (const k of Object.keys(d)) if (!tem(a, k) && k !== CHAVE_DAS_TRADUCOES && !CAMPOS_LOJA.includes(k)) out.push({ caminho: k, motivo: 'chave_nova' });
  return out;
}

/* A ORDEM DAS CHAVES AO GRAVAR: as que já estavam no ficheiro ficam onde estavam; uma nova entra
   antes da primeira que, na ordem do formulário, vem depois dela (e no fim, se nenhuma vier); as
   que o formulário não conhece vão para o fim. As que saíram, saem. */
export function ordenarComo(antes, depois, ordem = CAMPOS_ARTIGO) {
  if (!eObjecto(depois)) return depois;
  const a = eObjecto(antes) ? antes : {};
  const chaves = Object.keys(a).filter((k) => tem(depois, k));
  const novas = Object.keys(depois).filter((k) => !chaves.includes(k));
  for (const k of novas.filter((x) => ordem.includes(x))) {
    const i = ordem.indexOf(k);
    const j = chaves.findIndex((x) => ordem.includes(x) && ordem.indexOf(x) > i);
    if (j < 0) chaves.push(k); else chaves.splice(j, 0, k);
  }
  chaves.push(...novas.filter((x) => !ordem.includes(x)));
  const out = {};
  for (const k of chaves) out[k] = depois[k];
  return out;
}

/* AS FOTOGRAFIAS EM USO, em todo o conteúdo: as dos produtos, das secções e das categorias do
   catálogo, a de «A nossa história» (a loja) e as das páginas (FOTOS_FIXAS). Uma fotografia só sai
   da biblioteca se não estiver aqui. → Set */
export function fotosEmUso(dados = {}, extra = []) {
  const d = eObjecto(dados) ? dados : {};
  const usadas = new Set();
  /* Um nome com espaços à volta (escrito à mão) não aparece no site, mas conta como usado: na
     dúvida, uma fotografia nunca sai da biblioteca. */
  const juntar = (f) => { if (typeof f === 'string') { usadas.add(f); usadas.add(f.trim()); } };
  [...extra, ...FOTOS_FIXAS].forEach(juntar);
  if (eObjecto(d.artigos)) {
    for (const v of Object.values(d.artigos)) {
      const a = lerJson(v).obj;
      if (!eObjecto(a)) continue;
      if (Array.isArray(a.fotos)) a.fotos.forEach(juntar);
      if (Array.isArray(a.cores)) a.cores.forEach((c) => eObjecto(c) && juntar(c.foto));
    }
  }
  const c = lerJson(d.catalogo).obj;
  if (eObjecto(c) && Array.isArray(c.seccoes)) {
    for (const x of c.seccoes) {
      if (!eObjecto(x)) continue;
      juntar(x.foto);
      if (Array.isArray(x.itens)) x.itens.forEach((i) => eObjecto(i) && juntar(i.foto));
    }
  }
  // a fotografia de «A nossa história» (a da loja, ou a de origem)
  const lj = lerJson(d.loja).obj;
  juntar(eObjecto(lj) && temTexto(lj.fotoHistoria) ? lj.fotoHistoria : FOTO_HISTORIA);
  return usadas;
}
