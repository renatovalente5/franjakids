// As traduções do conteúdo (produtos, catálogo, loja). Para o gerador e os scripts (usa node:crypto).
// Cada tradução guarda o hash do português de que saiu: se o português mudou, a tradução deixa de valer.
import crypto from 'node:crypto';

/* sha256 do português (sem espaços nas pontas), os 12 primeiros caracteres. */
export const hashDoTexto = (pt) => crypto.createHash('sha256').update(String(pt).trim()).digest('hex').slice(0, 12);

/* obj.i18n[lingua][chave] = { t, h, auto }. Devolve a tradução só se existir, não for vazia e o h for o do português de hoje. */
export const traducaoDe = (obj, chave, pt, lingua) => {
  const e = obj?.i18n?.[lingua]?.[chave];
  if (!e || typeof e.t !== 'string' || e.t.trim() === '' || typeof pt !== 'string') return null;
  return e.h === hashDoTexto(pt) ? e.t : null;
};

export const emLingua = (obj, chave, pt, lingua) => traducaoDe(obj, chave, pt, lingua) ?? pt;
