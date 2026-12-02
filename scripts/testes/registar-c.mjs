// Para o teste da cobertura das traduções: `node --import scripts/testes/registar-c.mjs src/build.mjs` regista, no ficheiro
// REGISTAR_C, cada chamada de L.c(objecto, chave, português) que o gerador faz (uma linha JSON por chamada), sem mexer
// no código do site: o gancho acrescenta o registo ao texto de src/i18n/contexto.mjs quando o Node o carrega.
import { registerHooks } from 'node:module';
import fs from 'node:fs';

const ANTES = 'c: (obj, chave, pt) => emLingua(obj, chave, pt, l),';
globalThis.__registarC = (obj, chave, pt) => fs.appendFileSync(process.env.REGISTAR_C, JSON.stringify({ campos: Object.keys(obj ?? {}), chave, pt }) + '\n');
registerHooks({
  load(url, contexto, seguinte) {
    const r = seguinte(url, contexto);
    if (!url.endsWith('/src/i18n/contexto.mjs')) return r;
    const fonte = String(r.source);
    if (!fonte.includes(ANTES)) throw new Error('registar-c: a linha de L.c em contexto.mjs mudou; acertar ANTES');
    return { ...r, source: fonte.replace(ANTES, 'c: (obj, chave, pt) => { globalThis.__registarC(obj, chave, pt); return emLingua(obj, chave, pt, l); },') };
  },
});
