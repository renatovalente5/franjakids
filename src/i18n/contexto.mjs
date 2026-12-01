// O contexto de língua que cada página recebe: L = { lingua, t, c, url, prefixo }.
//  t(pt, vars)      as frases do código (o português é a chave; sem tradução, fica o português)
//  c(obj, chave, pt) o conteúdo editado no painel (produtos, catálogo, loja), com a tradução que vale
//  url(caminho)     a ligação para uma PÁGINA, na língua (BASE + prefixo + caminho); os ficheiros (/assets/, /media/…) usam url() de util.mjs
import { PREFIXO, linguaValida, criarFrases } from './frases.mjs';
import { emLingua } from './conteudo.mjs';
import { BASE } from '../util.mjs';

export function criarContextoDeLingua(lingua) {
  const l = linguaValida(lingua);
  const prefixo = PREFIXO[l];
  return {
    lingua: l,
    prefixo,
    t: criarFrases(l),
    c: (obj, chave, pt) => emLingua(obj, chave, pt, l),
    url: (caminho = '/') => BASE + prefixo + caminho,
  };
}
