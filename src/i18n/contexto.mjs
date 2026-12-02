// O contexto de língua que cada página recebe: L = { lingua, t, c, url, prefixo }.
//  t(pt, vars)      as frases do código (o português é a chave; sem tradução, fica o português)
//  c(obj, chave, pt) o conteúdo editado no painel (produtos, catálogo, loja), com a tradução que vale
//  ch(obj, chave, pt) o mesmo que c, já em HTML (escapado): o que ficou em português por falta de tradução leva lang="pt-PT".
//                    Só para o texto dentro de uma página; nos atributos e no <title> usa-se c.
//  url(caminho)     a ligação para uma PÁGINA, na língua (BASE + prefixo + caminho); os ficheiros (/assets/, /media/…) usam url() de util.mjs
import { PREFIXO, linguaValida, criarFrases } from './frases.mjs';
import { emLingua, traducaoDe, eTraduzivel } from './conteudo.mjs';
import { BASE, esc } from '../util.mjs';

/* O português que fica numa página noutra língua (por falta de tradução) diz-se em português para quem lê (leitores de
   ecrã): <span lang="pt-PT">. */
export const emPortugues = (s) => `<span lang="pt-PT">${esc(s)}</span>`;
const temTexto = (pt) => { try { return eTraduzivel(pt); } catch { return /\p{L}/u.test(pt); } };

export function criarContextoDeLingua(lingua) {
  const l = linguaValida(lingua);
  const prefixo = PREFIXO[l];
  return {
    lingua: l,
    prefixo,
    t: criarFrases(l),
    c: (obj, chave, pt) => emLingua(obj, chave, pt, l),
    ch: (obj, chave, pt) => (l !== 'pt' && typeof pt === 'string' && traducaoDe(obj, chave, pt, l) === null && temTexto(pt) ? emPortugues(pt) : esc(emLingua(obj, chave, pt, l))),
    url: (caminho = '/') => BASE + prefixo + caminho,
  };
}
