#!/usr/bin/env node
// As traduções do conteúdo da loja (produtos, catálogo, loja, fotografias), feitas à parte e escritas no content/.
//
//   node scripts/i18n.mjs extrair <en|fr> > falta.json        o que falta ou mudou: [{ ficheiro, chave, pt }]
//   node scripts/i18n.mjs aplicar <en|fr> traducoes.json      escreve as traduções: [{ ficheiro, chave, pt, t }]
//   node scripts/i18n.mjs conferir [--tudo]                   constrói a produção numa pasta temporária e lista o que está mal
//
// Cada tradução fica no próprio ficheiro, em `i18n.<língua>.<chave>` = { t, h, auto }: `h` é o hash do português de que
// saiu (ela deixa de valer se o português mudar) e `auto: false` marca a que a dona escreveu no painel (as ferramentas
// nunca lhe tocam). O `ficheiro` é relativo a content/ (`produtos/<slug>.json`, `catalogo.json`, `loja.json`,
// `fotos.json`); numa fotografia a chave é `<id da fotografia>.alt`. Os ficheiros escrevem-se como o painel os escreve
// (JSON.stringify com 2 espaços e a quebra de linha final), com o `i18n` depois das chaves que já lá estavam.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { hashDoTexto, traducaoDe, textosTraduziveis, coresDosProdutos, manterDoGlossario, nomeNoTexto } from '../src/i18n/conteudo.mjs';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const CONTEUDO = path.join(RAIZ, 'content');
const LINGUAS = ['en', 'fr'];
const FOTOS = 'fotos.json';

const ler = (rel) => JSON.parse(fs.readFileSync(path.join(CONTEUDO, rel), 'utf8'));
const escrever = (rel, obj) => fs.writeFileSync(path.join(CONTEUDO, rel), JSON.stringify(obj, null, 2) + '\n');

/* Cada texto que se traduz: { ficheiro, chave, pt, alvo, local, tipo }. `alvo` é o objecto que leva o `i18n` e `local` a chave
   dentro dele (numa fotografia, o alvo é a entrada e a chave é «alt»). */
function unidades() {
  const fora = [];
  const mete = (ficheiro, tipo, alvo, ...mais) => {
    for (const { chave, pt } of textosTraduziveis(tipo, alvo, ...mais)) fora.push({ ficheiro, chave, pt, alvo, local: chave, tipo });
  };
  const produtos = fs.readdirSync(path.join(CONTEUDO, 'produtos')).filter((x) => x.endsWith('.json')).sort().map((f) => [f, ler(`produtos/${f}`)]);
  for (const [f, p] of produtos) mete(`produtos/${f}`, 'produto', p);
  mete('catalogo.json', 'catalogo', ler('catalogo.json'), undefined, coresDosProdutos(produtos.map(([, p]) => p)));
  mete('loja.json', 'loja', ler('loja.json'));
  const fotos = ler(FOTOS);
  for (const [id, f] of Object.entries(fotos)) for (const u of textosTraduziveis('foto', f)) fora.push({ ficheiro: FOTOS, chave: `${id}.${u.chave}`, pt: u.pt, alvo: f, local: u.chave, tipo: 'foto' });
  return fora;
}

const estado = (u, lingua) => (traducaoDe(u.alvo, u.local, u.pt, lingua) !== null ? 'valida' : u.alvo?.i18n?.[lingua]?.[u.local]?.auto === false ? 'da-dona' : 'falta');
const linguaDe = (x) => { if (!LINGUAS.includes(x)) { console.error(`A língua tem de ser ${LINGUAS.join(' ou ')}.`); process.exit(2); } return x; };

function extrair(lingua) {
  const lista = unidades().filter((u) => estado(u, lingua) === 'falta').map(({ ficheiro, chave, pt }) => ({ ficheiro, chave, pt }));
  console.log(JSON.stringify(lista, null, 2));
  console.error(`${lista.length} textos por traduzir em ${lingua}`);
}

function aplicar(lingua, ficheiroDasTraducoes) {
  let pedidas;
  try { pedidas = JSON.parse(fs.readFileSync(ficheiroDasTraducoes, 'utf8')); } catch (e) { console.error(`Não consegui ler ${ficheiroDasTraducoes}: ${e.message}`); process.exit(2); }
  if (!Array.isArray(pedidas)) { console.error('O ficheiro das traduções é uma lista de { ficheiro, chave, pt, t }.'); process.exit(2); }
  const porChave = new Map(unidades().map((u) => [`${u.ficheiro}\n${u.chave}`, u]));
  const escreve = new Map(); // ficheiro → objecto inteiro, já com as traduções novas
  const dados = (ficheiro, u) => {
    if (!escreve.has(ficheiro)) escreve.set(ficheiro, ler(ficheiro));
    const todo = escreve.get(ficheiro);
    return ficheiro === FOTOS ? todo[u.chave.slice(0, u.chave.lastIndexOf('.'))] : todo;
  };
  let feitas = 0;
  const saltadas = [];
  for (const p of pedidas) {
    const nome = `${p?.ficheiro} · ${p?.chave}`;
    const u = porChave.get(`${p?.ficheiro}\n${p?.chave}`);
    if (!u) { saltadas.push(`${nome}: já não é um texto que se traduza`); continue; }
    if (typeof p.t !== 'string' || p.t.trim() === '') { saltadas.push(`${nome}: tradução vazia`); continue; }
    if (typeof p.pt !== 'string' || p.pt.trim() !== u.pt) { saltadas.push(`${nome}: o português mudou desde que foi extraído`); continue; }
    const alvo = dados(p.ficheiro, u);
    if (alvo.i18n?.[lingua]?.[u.local]?.auto === false) { saltadas.push(`${nome}: a dona escreveu esta tradução (auto: false), fica como está`); continue; }
    alvo.i18n ??= {};
    alvo.i18n[lingua] ??= {};
    alvo.i18n[lingua][u.local] = { t: p.t, h: hashDoTexto(u.pt), auto: true };
    feitas++;
  }
  for (const [ficheiro, todo] of escreve) escrever(ficheiro, todo);
  for (const s of saltadas) console.error(`saltada — ${s}`);
  console.log(`${feitas} traduções escritas em ${lingua}, ${saltadas.length} saltadas`);
}

/* O HTML como o leitor o vê: sem as frases estampadas (a parte em português de propósito), sem os atributos que guardam o
   português de propósito (o que se escolhe e se envia: name, value, data-*; o data-texto é a pesquisa e fica) e com as
   entidades desfeitas. */
const textoDaPagina = (html) => html
  .replace(/<span lang="pt-PT">[\s\S]*?<\/span>/g, ' ')
  .replace(/\s(?:name|value|data-(?!texto=)[\w-]+)="[^"]*"/g, '')
  .replace(/&(#x?[0-9a-f]+|amp|lt|gt|quot|apos);/gi, (m, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }[e.toLowerCase()] ?? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10))));
/* Os textos de um JSON (os valores, não as chaves: o carrinho guarda o português nas chaves). */
const valoresDe = (x) => (typeof x === 'string' ? [x] : x && typeof x === 'object' ? Object.values(x).flatMap(valoresDe) : []);
const normal = (s) => s.replace(/[\s  ]+/g, ' ');

function construirEmTemporaria() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'franjakids-conferir-'));
  for (const d of ['src', 'assets', 'legal-comum', 'content']) fs.cpSync(path.join(RAIZ, d), path.join(tmp, d), { recursive: true });
  for (const d of ['media', '.cache']) if (fs.existsSync(path.join(RAIZ, d))) fs.symlinkSync(path.join(RAIZ, d), path.join(tmp, d));
  const r = spawnSync(process.execPath, ['src/build.mjs', '--producao', '--site=https://franjakids.com'], { cwd: tmp, encoding: 'utf8', env: { ...process.env, BASE: '', SITE_URL: '', PRODUCAO: '', GITHUB_ACTIONS: '' } });
  if (r.status !== 0) { fs.rmSync(tmp, { recursive: true, force: true }); console.error(`A construção da produção falhou:\n${r.stderr || r.stdout}`); process.exit(2); }
  return tmp;
}

/* O português que fica de propósito numa tradução que vale: (a) o nome de um produto feito só de nomes do glossário e da frase
   estampada, igual ao português; (b) o valor de uma escolha (`opcoes.<grupo>.<valor>`, não o rótulo do grupo) como «<português> (<significado>)», para quem compra não achar que a
   tradução é o que se imprime; (c) o nome de uma zona de entrega que, numa língua, se escreve igual ao português, e que o
   próprio texto do site usa: só os casos conhecidos, em ZONAS_IGUAIS («Portugal continental», em francês). Um resumo copiado,
   o nome de uma zona copiado noutra língua, ou o português com inglês colado, é português por traduzir. */
const ZONAS_IGUAIS = { fr: ['Portugal continental'] };
const deProposito = (u, t, lingua) => {
  const pt = normal(u.pt), tt = normal(t).trim();
  if (u.tipo === 'produto' && u.local === 'nome') return tt === pt;
  if (u.tipo === 'loja' && /^entrega\.[^.]+\.nome$/.test(u.local)) return tt === pt && (ZONAS_IGUAIS[lingua] ?? []).includes(pt);
  if (u.tipo === 'produto' && /^opcoes\.[^.]+\..+/.test(u.local)) return tt.startsWith(`${pt} (`) && /^\([^()]*\)$/.test(tt.slice(pt.length).trim());
  return false;
};

function conferir(tudo) {
  const todas = unidades();
  const manter = manterDoGlossario();
  const falta = [], emPortugues = [], semFrase = [], semManter = [];
  for (const lingua of LINGUAS) for (const u of todas) {
    const est = estado(u, lingua);
    if (est !== 'valida') falta.push({ lingua, ficheiro: u.ficheiro, chave: u.chave, pt: u.pt, daDona: est === 'da-dona' });
  }
  // 3 e 4: só olham para as traduções que valem
  const validas = LINGUAS.flatMap((lingua) => todas.filter((u) => estado(u, lingua) === 'valida').map((u) => ({ lingua, u, t: traducaoDe(u.alvo, u.local, u.pt, lingua) })));
  for (const { lingua, u, t } of validas) {
    for (const nome of manter) if (nomeNoTexto(u.pt, nome) && !nomeNoTexto(t, nome)) semManter.push({ lingua, ficheiro: u.ficheiro, chave: u.chave, detalhe: `perdeu «${nome}»: ${t}` });
    if (u.tipo === 'produto' && u.local === 'nome') {
      // só a `frase` estampada obriga (as «…» de um nome podem não ser impressas: ver o desenho, §4); sem frase, ou com um
      // nome que não a tem (uma frase com «…» a marcar o sítio), não há o que conferir
      const frase = typeof u.alvo.frase === 'string' ? normal(u.alvo.frase.trim()).toLowerCase() : '';
      if (frase && normal(u.pt).toLowerCase().includes(frase) && !normal(t).toLowerCase().includes(frase)) semFrase.push({ lingua, ficheiro: u.ficheiro, chave: u.chave, detalhe: `perdeu a frase «${u.alvo.frase.trim()}»: ${t}` });
    }
  }
  // 2: as páginas de produção (só se há traduções que valem)
  if (validas.length) {
    const tmp = construirEmTemporaria();
    try {
      for (const lingua of LINGUAS) {
        const pasta = path.join(tmp, '_site', lingua);
        const html = fs.readdirSync(pasta, { recursive: true }).filter((f) => f.endsWith('.html')).map((f) => fs.readFileSync(path.join(pasta, f), 'utf8')).join('\n');
        const dados = path.join(tmp, '_site', 'assets', `catalogo.${lingua}.json`);
        const palheiro = normal(textoDaPagina(html)) + '\n' + (fs.existsSync(dados) ? valoresDe(JSON.parse(fs.readFileSync(dados, 'utf8'))).map(normal).join('\n') : '');
        for (const { lingua: l, u, t } of validas) {
          // a `frase` é o texto estampado: fica em português de propósito nos nomes dos produtos (o que se traduz é o significado)
          if (l !== lingua || u.pt.length < 12 || (u.tipo === 'produto' && u.local === 'frase')) continue;
          if (deProposito(u, t, lingua)) continue;
          const agulha = normal(u.pt);
          if (palheiro.includes(agulha)) emPortugues.push({ lingua, ficheiro: u.ficheiro, chave: u.chave, detalhe: u.pt });
        }
      }
    } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  }
  const mostra = (titulo, lista, linha) => {
    console.log(`${titulo}: ${lista.length}`);
    for (const x of lista) console.log(`   ${linha(x)}`);
  };
  console.log(`1. Falta traduzir: ${falta.length} (en ${falta.filter((x) => x.lingua === 'en').length}, fr ${falta.filter((x) => x.lingua === 'fr').length}, por traduzir ou mudados)`);
  if (tudo) for (const x of falta) console.log(`   ${x.lingua} ${x.ficheiro} · ${x.chave}${x.daDona ? ' (da dona, desatualizada)' : ''}`);
  else {
    const porFicheiro = new Map();
    for (const x of falta) porFicheiro.set(`${x.lingua} ${x.ficheiro}`, (porFicheiro.get(`${x.lingua} ${x.ficheiro}`) ?? 0) + 1);
    if (porFicheiro.size <= 12) for (const [k, n] of porFicheiro) console.log(`   ${k}: ${n}`);
    else console.log('   (a lista inteira: node scripts/i18n.mjs extrair <língua>, ou conferir --tudo)');
  }
  mostra('2. Em português numa página em inglês ou francês, com tradução que vale', emPortugues, (x) => `${x.lingua} ${x.ficheiro} · ${x.chave}: ${x.detalhe}`);
  mostra('3. Nomes de produto sem a frase estampada', semFrase, (x) => `${x.lingua} ${x.ficheiro} · ${x.detalhe}`);
  mostra('4. Traduções que mudaram um nome do glossário', semManter, (x) => `${x.lingua} ${x.ficheiro} · ${x.chave}: ${x.detalhe}`);
  process.exit(emPortugues.length || semFrase.length || semManter.length ? 1 : 0);
}

const [comando, a, b] = process.argv.slice(2);
if (comando === 'extrair') extrair(linguaDe(a));
else if (comando === 'aplicar' && b) aplicar(linguaDe(a), b);
else if (comando === 'conferir') conferir(process.argv.includes('--tudo'));
else { console.error('Uso: node scripts/i18n.mjs extrair <en|fr> | aplicar <en|fr> <traducoes.json> | conferir [--tudo]'); process.exit(2); }
