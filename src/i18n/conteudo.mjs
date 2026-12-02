// As traduções do conteúdo (produtos, catálogo, loja). Para o gerador e os scripts (usa node:crypto).
// Cada tradução guarda o hash do português de que saiu: se o português mudou, a tradução deixa de valer.
import crypto from 'node:crypto';
import fs from 'node:fs';
import * as R from '../lib/regras.mjs';

/* sha256 do português (sem espaços nas pontas), os 12 primeiros caracteres. */
export const hashDoTexto = (pt) => crypto.createHash('sha256').update(String(pt).trim()).digest('hex').slice(0, 12);

/* obj.i18n[lingua][chave] = { t, h, auto }. Devolve a tradução só se existir, não for vazia e o h for o do português de hoje. */
export const traducaoDe = (obj, chave, pt, lingua) => {
  const e = obj?.i18n?.[lingua]?.[chave];
  if (!e || typeof e.t !== 'string' || e.t.trim() === '' || typeof pt !== 'string') return null;
  return e.h === hashDoTexto(pt) ? e.t : null;
};

export const emLingua = (obj, chave, pt, lingua) => traducaoDe(obj, chave, pt, lingua) ?? pt;

/* OS TEXTOS DO CONTEÚDO QUE SE TRADUZEM, de cada objecto: [{ chave, pt }], com as chaves que as páginas leem por L.c
   (paginas.mjs, build.mjs, seo.mjs, util.mjs, legal/dados.mjs; um teste confere que não falta nenhuma).
     'produto'  o ficheiro de content/produtos/: nome, resumo, frase, detalhes.<n>, personalizacao.rotulo|pista|opcional,
                opcoes.<grupo> e opcoes.<grupo>.<valor> (a «Língua da frase» é do código, não entra);
     'catalogo' content/catalogo.json: seccoes.<secção>.nome|frase, seccoes.<secção>.<categoria>.nome|frase,
                tamanhos.<conjunto>.<valor>, cores.<nome> (as da paleta e, no 4.º argumento, as que os produtos usam:
                coresDosProdutos());
     'loja'     content/loja.json: slogan, descricao, producao, preparacao, entrega.prazoContinente, entrega.<zona>.nome;
     'foto'     uma entrada de content/fotos.json: alt.
   Ficam de fora os textos vazios, os sem letras e os que são só nomes do glossário (`manter`: «Body», «Baby 2027»). */
const GLOSSARIO = new URL('../../content/i18n/glossario.json', import.meta.url);
let manterDoSite = null;
/* Sem glossário que se leia, ou sem a lista `manter`, pára: com a lista vazia, «Body» ou «Dad» passavam por texto a traduzir. */
export const manterDoGlossario = () => {
  if (!manterDoSite) {
    let manter;
    try { manter = JSON.parse(fs.readFileSync(GLOSSARIO, 'utf8')).manter; } catch (e) { throw new Error(`content/i18n/glossario.json não se lê: ${e.message}`); }
    if (!Array.isArray(manter)) throw new Error('content/i18n/glossario.json não tem a lista «manter»');
    manterDoSite = manter;
  }
  return manterDoSite;
};

/* O nome do glossário, inteiro (não colado a outras letras ou números). */
export const nomeNoTexto = (texto, nome) => new RegExp(`(?<![\\p{L}\\p{N}])${nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u').test(texto);

/* Um texto que se traduz: tem letras, e não é só nomes do glossário. */
export const eTraduzivel = (pt, manter = manterDoGlossario()) => {
  if (typeof pt !== 'string') return false;
  let resto = pt;
  for (const nome of [...manter].sort((a, b) => b.length - a.length)) resto = resto.split(nome).join(' ');
  return /\p{L}/u.test(resto);
};

const temTexto = (x) => typeof x === 'string' && x.trim() !== '';

/* Os nomes de cor que os produtos usam (cada produto escreve o seu: «Rosa bebé» num, «Rosa Bebé» na paleta do catálogo).
   A página procura `cores.<nome do produto>`, à letra, por isso estes nomes entram nas cores do catálogo. */
export const coresDosProdutos = (produtos) => [...new Set(produtos.flatMap((p) => R.coresDe(p).map((c) => c.nome)))];

export function textosTraduziveis(tipo, obj, manter = manterDoGlossario(), coresExtra = []) {
  const fora = [];
  const mete = (chave, pt) => { if (temTexto(pt) && eTraduzivel(pt, manter) && !fora.some((x) => x.chave === chave)) fora.push({ chave, pt: pt.trim() }); };
  if (!obj || typeof obj !== 'object') return fora;
  if (tipo === 'produto') {
    mete('nome', obj.nome); mete('resumo', obj.resumo); mete('frase', obj.frase);
    (Array.isArray(obj.detalhes) ? obj.detalhes.filter(temTexto) : []).forEach((d, n) => mete(`detalhes.${n}`, d));
    const ps = R.personalizacaoDe(obj);
    if (ps) { mete('personalizacao.rotulo', ps.rotulo); mete('personalizacao.pista', ps.pista); mete('personalizacao.opcional', ps.opcional); }
    for (const g of R.opcoesDe(obj)) {
      if (g.nome === R.GRUPO_LINGUA_DA_FRASE) continue;
      mete(`opcoes.${g.nome}`, g.nome);
      for (const v of g.valores) mete(`opcoes.${g.nome}.${v.nome}`, v.nome);
    }
  } else if (tipo === 'catalogo') {
    for (const s of Array.isArray(obj.seccoes) ? obj.seccoes : []) {
      mete(`seccoes.${s.id}.nome`, s.nome); mete(`seccoes.${s.id}.frase`, s.frase);
      for (const i of Array.isArray(s.itens) ? s.itens : []) { mete(`seccoes.${s.id}.${i.id}.nome`, i.nome); mete(`seccoes.${s.id}.${i.id}.frase`, i.frase); }
    }
    for (const [id, g] of Object.entries(obj.tamanhos && typeof obj.tamanhos === 'object' ? obj.tamanhos : {})) for (const v of Array.isArray(g?.valores) ? g.valores : []) mete(`tamanhos.${id}.${v}`, v);
    for (const nome of [...Object.keys(obj.cores && typeof obj.cores === 'object' ? obj.cores : {}), ...coresExtra]) mete(`cores.${nome}`, nome);
  } else if (tipo === 'loja') {
    for (const k of ['slogan', 'descricao', 'producao', 'preparacao']) mete(k, obj[k]);
    mete('entrega.prazoContinente', obj.entrega?.prazoContinente);
    for (const z of Array.isArray(obj.entrega?.zonas) ? obj.entrega.zonas : []) if (z && temTexto(z.id)) mete(`entrega.${z.id}.nome`, z.nome);
  } else if (tipo === 'foto') {
    mete('alt', obj.alt);
  }
  return fora;
}
