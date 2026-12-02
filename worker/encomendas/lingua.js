/* A LÍNGUA DO CLIENTE NO WORKER (a parte 1 das línguas): o site manda `lingua: 'pt'|'en'|'fr'` no corpo do /checkout,
 * do /cupao e do /aviso; o Worker grava-a na encomenda e dá-lhe tudo o que o cliente vê (a página da Stripe, os emails,
 * os erros, as linhas do «obrigado»). O português é a chave dos dicionários do site (src/i18n/en.mjs e fr.mjs, os
 * mesmos): uma frase sem tradução sai em português, nunca em branco. O email à loja fica sempre em português.
 */

import { criarFrases, linguaValida, frase } from '../../src/i18n/frases.mjs';
import EN from '../../src/i18n/en.mjs';
import FR from '../../src/i18n/fr.mjs';

const DICIONARIOS = { en: EN, fr: FR };
const eObjecto = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

/* A língua de um corpo de pedido: qualquer coisa que não seja pt, en ou fr dá o português. */
export const linguaDoCorpo = (corpo) => linguaValida(eObjecto(corpo) ? corpo.lingua : undefined);

/* A função de traduzir de uma língua: t(«português», { marcadores }). */
export const frasesDe = (lingua) => criarFrases(linguaValida(lingua));

/* AS FRASES COM MARCADORES QUE NÃO SÃO DO WORKER. As recusas de R.conferirEscolha (src/lib/regras.mjs), do contas.js e do
   cupoes.js saem em português, já com o nome do produto e o código dentro. Cada chave do dicionário com marcadores serve de
   molde: «Escolhe o tamanho de «{nome}».» reconhece-se a frase, tiram-se os valores e a tradução recompõe-se com eles. Os
   moldes mais compridos (com mais texto fixo) tentam-se primeiro, para «“G: v” de “p” está esgotado» não se confundir com
   «“p” está esgotado». Um molde só com marcadores e pouco texto não serve (apanhava qualquer frase). */
const MOLDES = {};
function moldesDe(lingua) {
  if (MOLDES[lingua]) return MOLDES[lingua];
  const moldes = [];
  for (const chave of Object.keys(DICIONARIOS[lingua])) {
    if (!/\{\w+\}/.test(chave)) continue;
    const partes = chave.split(/\{(\w+)\}/);   // texto, nome, texto, nome, …, texto
    const fixo = partes.filter((_, i) => i % 2 === 0).join('');
    if (fixo.length < 12) continue;
    const nomes = partes.filter((_, i) => i % 2 === 1);
    const re = new RegExp(`^${partes.map((p, i) => (i % 2 ? '(.+?)' : p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))).join('')}$`);
    moldes.push({ chave, re, nomes, peso: fixo.length });
  }
  moldes.sort((a, b) => b.peso - a.peso);
  return (MOLDES[lingua] = moldes);
}

/* A frase de uma recusa, na língua. `nomes`: { «português»: «tradução» } do que pode vir dentro dela (o nome do produto, o
   tamanho, a cor, o rótulo…); o que não estiver, fica como veio. Uma frase sem tradução fica em português. */
export function traduzirMensagem(lingua, mensagem, nomes = {}) {
  const m = String(mensagem ?? '');
  lingua = linguaValida(lingua);
  if (lingua === 'pt') return m;
  const d = DICIONARIOS[lingua];
  if (typeof d[m] === 'string' && d[m]) return d[m];
  for (const molde of moldesDe(lingua)) {
    const r = molde.re.exec(m);
    if (!r) continue;
    const vars = {};
    molde.nomes.forEach((n, i) => { vars[n] = Object.hasOwn(nomes, r[i + 1]) ? nomes[r[i + 1]] : r[i + 1]; });
    return frase(d, molde.chave, vars);
  }
  return m;
}

/* O dicionário de uma língua (para quem precisa das chaves). */
export const dicionarioDe = (lingua) => DICIONARIOS[linguaValida(lingua)] || {};
