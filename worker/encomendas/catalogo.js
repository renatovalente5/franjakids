/* O CATÁLOGO PUBLICADO (assets/catalogo.json; a forma é a de `paraCarrinho` em src/build.mjs):
 * o modo, as zonas de entrega com os portes, os portes grátis e os produtos que se compram, cada
 * um com a forma que R.conferirEscolha() espera (preco, tamanhos, cores, opcoes, personalizacao).
 * Lê-se de CATALOGO_URL (por omissão SITE_URL/assets/catalogo.json) com a cache da Cloudflare a
 * 60 s no máximo: um preço mudado no painel vale no Worker um minuto depois de o site se publicar,
 * e um pico de pedidos não martela o site. Um .json não entra na cache por omissão, daí o
 * cacheEverything. */

import { PREFIXO, linguaValida, criarFrases } from '../../src/i18n/frases.mjs';

export const CACHE = Object.freeze({ cf: Object.freeze({ cacheTtl: 60, cacheEverything: true }) });

/* A versão da forma que este Worker sabe ler. Uma versão nova no build.mjs (outra forma dos
   produtos ou das zonas) pára as encomendas com um 503 e o motivo na /painel/saude, em vez de
   as contas saírem de uma forma que o Worker não conhece. Mudar as duas juntas. */
export const VERSAO_CATALOGO = 3;   // 3: o menu de 20 nov 2026 (as categorias, o preço por tamanho, a UE)

export const siteUrl = (env) => String(env.SITE_URL || '').replace(/\/+$/, '');
export const urlDoCatalogo = (env) => String(env.CATALOGO_URL || `${siteUrl(env)}/assets/catalogo.json`);

const eObjecto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

export async function lerCatalogo(env) {
  const url = urlDoCatalogo(env);
  const r = await fetch(url, CACHE);
  if (!r.ok) throw new Error(`catálogo ${url}: HTTP ${r.status}`);
  const cat = await r.json();
  if (!eObjecto(cat)) throw new Error(`catálogo ${url}: sem a forma esperada`);
  if (cat.v !== VERSAO_CATALOGO) throw new Error(`catálogo ${url}: versão ${cat.v}, e o Worker só conhece a ${VERSAO_CATALOGO}`);
  if (!eObjecto(cat.produtos) || !Array.isArray(cat.zonas) || !cat.zonas.length) throw new Error(`catálogo ${url}: sem a forma esperada`);
  return cat;
}

/* O modo vem do catálogo (content/loja.json → pagamentos.modo); a var MODO só o pode forçar para
   «encomenda», como travão de emergência — nunca o contrário. */
export const modoDe = (cat, env) => (env.MODO === 'encomenda' ? 'encomenda' : (cat && cat.modo === 'online' ? 'online' : 'encomenda'));

/* ---------------------------------------------------------------- a língua do cliente (a parte 1 das línguas)
   Os textos de cada língua (assets/catalogo.<l>.json, escritos pelo build a par do catalogo.json; a forma está em
   src/build.mjs): o nome, as escolhas e a ligação de cada produto, e o nome das zonas. As contas nunca os usam: são só
   para o que o cliente lê. Sem eles (a rede, uma forma que não se conhece), `null`, e o cliente lê o português. */

/* O endereço do site na língua: o do português, e o prefixo (/en, /fr) a seguir. */
export const siteDaLingua = (env, lingua) => siteUrl(env) + (PREFIXO[linguaValida(lingua)] || '');

export async function lerTextosDaLingua(env, lingua) {
  lingua = linguaValida(lingua);
  if (lingua === 'pt') return null;
  const url = urlDoCatalogo(env).replace(/catalogo\.json(?=$|[?#])/, `catalogo.${lingua}.json`);
  try {
    const r = await fetch(url, CACHE);
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const textos = await r.json();
    if (!eObjecto(textos) || textos.v !== 1 || textos.lingua !== lingua || !eObjecto(textos.produtos)) throw new Error('sem a forma esperada');
    return textos;
  } catch (e) {
    console.error('textos da língua por ler (o cliente lê o português):', lingua, url, e.message);
    return null;
  }
}

const temProprio = (o, k) => eObjecto(o) && Object.hasOwn(o, k);
export const textoDe = (o, k, senao) => (temProprio(o, k) && typeof o[k] === 'string' && o[k].trim() ? o[k] : senao);

/* As escolhas de uma linha na língua. Cada uma é «Grupo: valor» (R.conferirEscolha): o grupo e o valor traduzem-se pelo
   que o site publicou para o produto; o texto da personalização (o que o cliente escreveu) nunca, só o rótulo dele; a
   «Língua da frase» só no grupo (o valor é o nome da língua, que não se traduz). O que não tiver tradução fica. */
function traduzirEscolha(escolha, l, tp, t) {
  const i = String(escolha).indexOf(': ');
  if (i < 1) return escolha;
  const grupo = escolha.slice(0, i), valor = escolha.slice(i + 2);
  const junta = (g, v) => t('{rotulo}: {valor}', { rotulo: g, valor: v });
  if (grupo === 'Tamanho') return junta(t('Tamanho'), textoDe(tp.tamanhos, valor, valor));
  if (grupo === 'Cor') return junta(t('Cor'), textoDe(tp.cores, valor, valor));
  if (temProprio(tp.opcoes, grupo)) {
    const og = tp.opcoes[grupo];
    return junta(textoDe(og, 'nome', grupo), textoDe(og && og.valores, valor, valor));
  }
  // o texto da personalização: a última escolha, com o que o cliente escreveu como valor
  if (l.texto && valor === l.texto && eObjecto(tp.personalizacao)) return junta(textoDe(tp.personalizacao, 'rotulo', grupo), valor);
  return escolha;
}

/* As linhas de uma encomenda na língua (o nome e as escolhas); não muda as de quem chama. Sem textos, as mesmas. */
export function traduzirLinhas(textos, linhas) {
  const ls = Array.isArray(linhas) ? linhas : [];
  if (!textos || !eObjecto(textos.produtos)) return ls;
  const t = criarFrases(textos.lingua);
  return ls.map((l) => {
    const tp = l && temProprio(textos.produtos, l.produto) && eObjecto(textos.produtos[l.produto]) ? textos.produtos[l.produto] : null;
    if (!tp) return l;
    return { ...l, nome: textoDe(tp, 'nome', l.nome), escolhas: (Array.isArray(l.escolhas) ? l.escolhas : []).map((e) => traduzirEscolha(e, l, tp, t)) };
  });
}

/* O que se traduz numa frase de recusa (o nome do produto, o tamanho, a cor, o rótulo da personalização): o português
   do catálogo publicado → a tradução dos textos. Para traduzirMensagem (lingua.js). */
export function nomesDaLingua(cat, textos) {
  const saida = {};
  if (!textos || !eObjecto(textos.produtos) || !cat || !eObjecto(cat.produtos)) return saida;
  const poe = (pt, t) => { if (typeof pt === 'string' && typeof t === 'string' && t.trim() && !Object.hasOwn(saida, pt)) saida[pt] = t; };
  for (const [slug, p] of Object.entries(cat.produtos)) {
    const tp = textos.produtos[slug];
    if (!eObjecto(p) || !eObjecto(tp)) continue;
    poe(p.nome, tp.nome);
    if (eObjecto(p.personalizacao) && eObjecto(tp.personalizacao)) poe(p.personalizacao.rotulo, tp.personalizacao.rotulo);
    for (const x of Array.isArray(p.tamanhos) ? p.tamanhos : []) poe(x, textoDe(tp.tamanhos, x, null));
    for (const c of Array.isArray(p.cores) ? p.cores : []) if (c) poe(c.nome, textoDe(tp.cores, c.nome, null));
  }
  return saida;
}
