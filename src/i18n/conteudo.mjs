// As traduções do conteúdo (produtos, catálogo, loja, fotografias), para o gerador e os scripts. As regras são as de
// src/lib/regras.mjs («As traduções do conteúdo»: o hash, os textos que se traduzem, o plano e os problemas), as mesmas do
// painel e dos Workers; aqui fica só o que lê ficheiros, o glossário, que os embrulhos dão por omissão.
// Cada tradução guarda o hash do português de que saiu: se o português mudar, a tradução deixa de valer.
import fs from 'node:fs';
import * as R from '../lib/regras.mjs';

export { hashDoTexto, traducaoDe, nomeNoTexto, coresDosProdutos } from '../lib/regras.mjs';

export const emLingua = (obj, chave, pt, lingua) => R.traducaoDe(obj, chave, pt, lingua) ?? pt;

/* A lista `manter` do glossário (content/i18n/glossario.json): os nomes que nunca se traduzem («Body», «Baby 2027»). */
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

/* Os embrulhos: R.eTraduzivel e R.textosTraduziveis com o glossário do site por omissão. */
export const eTraduzivel = (pt, manter = manterDoGlossario()) => R.eTraduzivel(pt, manter);
export const textosTraduziveis = (tipo, obj, manter = manterDoGlossario(), coresExtra = []) => R.textosTraduziveis(tipo, obj, manter, coresExtra);
