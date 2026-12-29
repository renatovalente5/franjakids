#!/usr/bin/env node
// Testes do gerador (Node, sem browser). Correm no CI antes de cada publicação.
//
//   PYTHON=python3 node scripts/testar.mjs      (um python com o Pillow, para as imagens de ensaio)
//
// Cada guarda prova-se nos dois sentidos: o site normal passa, e uma cópia estragada de propósito pára
// com a mensagem certa. As cópias fazem-se numa pasta temporária (nunca se mexe no repositório).
// Os testes do Worker das encomendas são dele (worker/encomendas/test/); os do painel são do painel.
//
// O CONTEÚDO DE ENSAIO: os testes usam scripts/testes/conteudo (uma cópia congelada do conteúdo a 9 nov
// 2026, com cinco produtos, passada ao modelo do menu a 20 nov pelo scripts/migrar-menu.mjs) e fotografias de
// cor lisa feitas aqui, NUNCA o content/ do commit. O
// content/ é da dona, que o muda no painel: preencher o NIF, ligar a Stripe ou esconder um produto não
// pode parar a publicação neste passo (memória testes-do-site-com-conteudo-de-ensaio). Um problema no
// conteúdo verdadeiro pára no passo seguinte, o do gerador, que escreve as razões para o painel (::error).
import assert from 'node:assert/strict';
import { conferirAssinatura } from '../src/assinatura-r-digital.mjs';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as R from '../src/lib/regras.mjs';
import * as SEO from '../src/seo.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PYTHON = process.env.PYTHON || 'python3';
let feitos = 0;
// assíncrono para os testes que importam módulos (esses chamam-se com await, e correm pela ordem); os outros correm
// logo, como sempre
const teste = async (nome, fn) => {
  try {
    await fn();
    feitos++;
    console.log(`  ✓ ${nome}`);
  } catch (e) {
    console.error(`  ✗ ${nome}\n${e.stack}`);
    process.exitCode = 1;
  }
};
const ENSAIO = path.join(RAIZ, 'scripts/testes/conteudo');
const lerEnsaio = (rel) => JSON.parse(fs.readFileSync(path.join(ENSAIO, rel), 'utf8'));
const catalogo = lerEnsaio('catalogo.json');
const cat = R.catalogoDe(catalogo);
const produto = (slug) => lerEnsaio(`produtos/${slug}.json`);

// ---------------------------------------------------------------- regras (as mesmas do painel e do Worker)
console.log('regras');
teste('conferirEscolha: o tamanho e a cor são precisos; o preço soma os acréscimos e a personalização', () => {
  const bg = produto('babygrow-com-nome');
  assert.equal(R.conferirEscolha(bg, { cor: 'Rosa' }, cat).campo, 'tamanho');
  assert.equal(R.conferirEscolha(bg, { tamanho: '2 anos', cor: 'Rosa' }, cat).campo, 'tamanho');
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Verde' }, cat).campo, 'cor');
  const sem = R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa' }, cat);
  assert.deepEqual([sem.ok, sem.unidade_cents, sem.personalizada], [true, 1690, false]);
  const com = R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa', personalizar: true, texto: '  Clara  ' }, cat);
  assert.deepEqual([com.unidade_cents, com.texto, com.personalizada], [1990, 'Clara', true]);
  assert.ok(com.escolhas.includes('Nome a bordar: Clara'));
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa', personalizar: true, texto: '' }, cat).campo, 'texto');
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa', personalizar: true, texto: 'x'.repeat(16) }, cat).campo, 'texto');
  // o texto escrito sem marcar a caixa não se cobra nem se guarda
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa', texto: 'Clara' }, cat).unidade_cents, 1690);
  // um nome feito só de invisíveis não é um nome (o trim não os tira)
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa', personalizar: true, texto: '\u200B\u2060\uFEFF' }, cat).campo, 'texto');
  // os juntores ficam (a mãe com o biberão é um emoji só, e não dois); um texto só deles não é um nome
  const ZWJ = String.fromCodePoint(0x200d), ZWNJ = String.fromCodePoint(0x200c);
  const mae = `B${String.fromCodePoint(0xe9)}${String.fromCodePoint(0x1f469)}${ZWJ}${String.fromCodePoint(0x1f37c)}`;
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa', personalizar: true, texto: mae }, cat).texto, mae);
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa', personalizar: true, texto: `${ZWJ}${ZWNJ} ` }, cat).campo, 'texto');
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa', personalizar: true, texto: 'Cla\u200Bra' }, cat).texto, 'Clara');
});
teste('conferirEscolha: uma escolha que falta vale a primeira sem acréscimo; uma que não existe recusa', () => {
  const b = produto('body-dad-mini');
  const base = R.conferirEscolha(b, { tamanho: '0-3 meses' }, cat);
  assert.equal(base.unidade_cents, 1490);
  assert.ok(base.escolhas.includes('Peças: Só o body'));
  assert.equal(R.conferirEscolha(b, { tamanho: '0-3 meses', opcoes: { Peças: 'Body e t-shirt Dad' } }, cat).unidade_cents, 2990);
  assert.equal(R.conferirEscolha(b, { tamanho: '0-3 meses', opcoes: { Peças: 'Três bodies' } }, cat).campo, 'opcoes');
});
teste('conferirEscolha: sem preço ou escondido não se compra; a entrada do catálogo publicado serve', () => {
  assert.equal(R.conferirEscolha(produto('body-preparem-o-colinho'), {}, cat).campo, 'produto');
  assert.equal(R.conferirEscolha({ ...produto('manta-remalhada'), publicado: false }, { cor: 'Areia' }, cat).campo, 'produto');
  const entrada = { nome: 'X', preco: 10, tamanhos: ['S', 'M'], cores: [{ nome: 'Rosa' }], opcoes: [], personalizacao: null };
  assert.equal(R.conferirEscolha(entrada, { tamanho: 'M' }).unidade_cents, 1000);  // uma só cor escolhe-se sozinha
});
teste('zonaSobConsulta: os restantes países sempre, e qualquer zona sem portes (o pedido de 20 nov 2026)', () => {
  assert.equal(R.zonaSobConsulta({ id: 'estrangeiro', portes: 12 }), true);
  assert.equal(R.zonaSobConsulta({ id: 'estrangeiro', portes: null }), true);
  assert.equal(R.zonaSobConsulta({ id: 'ilhas', portes: null }), true);
  assert.equal(R.zonaSobConsulta({ id: 'ilhas', portes: '5,50' }), true);
  assert.equal(R.zonaSobConsulta({ id: 'ue', portes: 8 }), false);
  assert.equal(R.zonaSobConsulta({ id: 'mao', portes: 0 }), false);
  assert.equal(R.zonaSobConsulta(null), true);
  assert.equal(R.PAISES_UE.length, 26);
  assert.ok(!R.PAISES_UE.includes('Portugal'));
});
teste('portesDe: grátis só no continente a partir do valor; zona sem portes fica por confirmar', () => {
  assert.equal(R.portesDe({ id: 'continente', portes: 3.5 }, 4999, 50), 350);
  assert.equal(R.portesDe({ id: 'continente', portes: 3.5 }, 5000, 50), 0);
  assert.equal(R.portesDe({ id: 'ilhas', portes: 6 }, 9000, 50), 600);
  assert.equal(R.portesDe({ id: 'ilhas', portes: null }, 9000, 50), null);
  // acima do valor, o continente é grátis mesmo sem os portes escritos (o carrinho já o dizia); abaixo, por confirmar
  assert.equal(R.portesDe({ id: 'continente', portes: null }, 5000, 50), 0);
  assert.equal(R.portesDe({ id: 'continente', portes: null }, 4999, 50), null);
  assert.equal(R.portesDe({ id: 'mao', portes: 0 }, 100, 50), 0);
  assert.equal(R.portesDe({ id: 'continente', portes: 3.5 }, 9000, null), 350);
});
teste('gerarSlug: até 80 caracteres com o «-2» de um repetido, cortado no fim de uma palavra', () => {
  const nome = 'T-shirt Mãe e Filha «A melhor equipa do mundo» com nome bordado, coração e laço cetim — rosa';
  const um = R.gerarSlug(nome);
  assert.ok(um.length <= 80 && R.slugValido(um), um);
  assert.ok(!um.endsWith('-cet'), um);
  const dois = R.gerarSlug(nome, [um]);
  assert.ok(dois.length <= 80 && dois.endsWith('-2') && R.slugValido(dois), dois);
  assert.ok(R.gerarSlug(nome, [um, dois]).endsWith('-3'));
  assert.equal(R.gerarSlug('Body «Olá mundo»'), 'body-ola-mundo');
  assert.equal(R.gerarSlug('Body «Olá mundo»', ['body-ola-mundo']), 'body-ola-mundo-2');
  assert.equal(R.gerarSlug('🎀'), 'produto');
  assert.equal(R.gerarSlug('🎂🎂', [], 'ocasiao'), 'ocasiao', 'uma ocasião só de emoji não fica com o id «produto»');
  assert.equal(R.gerarSlug('x'.repeat(120)).length, 80, 'uma palavra só, sem onde cortar, corta-se aos 80');
});
teste('traduções: a loja e o catálogo com «i18n» não dão aviso de campo desconhecido (outra chave desconhecida dá)', () => {
  const loja = lerEnsaio('loja.json');
  const chaveLoja = (o) => R.problemasDaLoja(o).map((p) => p.chave).filter((k) => /^loja:chave:/.test(k));
  const chaveCat = (o) => R.problemasDoCatalogo(o).map((p) => p.chave).filter((k) => /^catalogo:chave:/.test(k));
  assert.deepEqual(chaveLoja({ ...structuredClone(loja), i18n: { en: { slogan: 'x' } } }), []);
  assert.deepEqual(chaveLoja({ ...structuredClone(loja), xpto: 1 }), ['loja:chave:xpto']);
  assert.deepEqual(chaveCat({ ...structuredClone(catalogo), i18n: { en: {} } }), []);
  assert.deepEqual(chaveCat({ ...structuredClone(catalogo), xpto: 1 }), ['catalogo:chave:xpto']);
  assert.equal(R.CHAVE_DAS_TRADUCOES, 'i18n');
});
teste('catálogo: duas secções, ou duas categorias da mesma secção, com o mesmo nome não passam (eram duas entradas iguais no menu)', () => {
  const c = structuredClone(catalogo);
  assert.deepEqual(R.problemasDoCatalogo(c).filter((p) => /repetid/.test(p.chave)), []);
  c.seccoes.push({ id: 'outra', nome: ` ${c.seccoes[0].nome.toUpperCase()} `, itens: [{ id: 'x', nome: 'X' }] });
  const s1 = R.problemasDoCatalogo(c).find((p) => p.chave.endsWith('.nome:repetido'));
  assert.ok(s1 && s1.classe === 'avisa' && s1.mensagem.includes('Há duas secções com o nome'), JSON.stringify(s1));
  const c2 = structuredClone(catalogo);
  c2.seccoes[0].itens[1].nome = c2.seccoes[0].itens[0].nome;
  const ca = R.problemasDoCatalogo(c2).find((p) => p.chave.endsWith('.nome:repetido'));
  assert.ok(ca && ca.classe === 'avisa' && ca.mensagem.includes('Há duas categorias com o nome'), JSON.stringify(ca));
  // o mesmo nome em secções diferentes pode («Bodies» nos Personalizados e no Bebé)
  const c3 = structuredClone(catalogo);
  c3.seccoes[1].itens[0].nome = c3.seccoes[0].itens[0].nome;
  assert.deepEqual(R.problemasDoCatalogo(c3).filter((p) => /repetid/.test(p.chave)), []);
  // um endereço de uma página fixa, ou repetido, pára (seria a página errada)
  const c4 = structuredClone(catalogo);
  c4.seccoes[0].id = 'sobre';
  assert.ok(R.problemasDoCatalogo(c4).some((p) => p.classe === 'bloqueia' && p.chave === 'catalogo:seccoes.sobre:reservado'));
  const c5 = structuredClone(catalogo);
  c5.seccoes[1].id = c5.seccoes[0].id;
  assert.ok(R.problemasDoCatalogo(c5).some((p) => p.classe === 'bloqueia' && p.chave.endsWith(':repetida')));
});
teste('catálogo: a cor do cartão de uma categoria em «Para quem é?» é rosa ou verde; outra avisa, e sem nenhuma é a automática (30 nov 2026)', () => {
  assert.deepEqual(R.CORES_DOS_CARTOES, ['rosa', 'verde']);
  const c = structuredClone(catalogo);
  const iP = c.seccoes.findIndex((s) => s.id === 'presentes');
  const it = c.seccoes[iP].itens;
  it[0].cor = 'verde'; it[1].cor = 'rosa';
  assert.deepEqual(R.problemasDoCatalogo(c).filter((p) => /\.cor$/.test(p.chave)), []);
  it[2].cor = 'Azul';
  const p = R.problemasDoCatalogo(c).find((x) => /\.cor$/.test(x.chave));
  assert.ok(p && p.classe === 'avisa' && p.campo === `seccoes.${iP}.itens.2.cor` && p.mensagem.includes('tem de ser rosa ou verde'), JSON.stringify(p));
});
teste('catalogoDe e categoriasDe: as chaves «secção/categoria», os nomes, e só as que existem pela ordem do produto', () => {
  assert.ok(cat.categorias.includes('personalizados/bodies') && cat.categorias.includes('presentes/papas'));
  assert.equal(cat.nomes.presentes, 'Presentes');
  assert.equal(cat.nomes['presentes/papas'], 'Presentes para papás');
  const a = { categorias: ['presentes/papas', 'nao/existe', 'presentes/papas', 'Mau Nome', 'personalizados/bodies'] };
  assert.deepEqual(R.categoriasDe(a, cat), ['presentes/papas', 'personalizados/bodies']);
  assert.deepEqual(R.categoriasDe(a), ['presentes/papas', 'nao/existe', 'personalizados/bodies']);
  assert.deepEqual(R.categoriasDe({ categoria: 'bodies' }, cat), []);
  const chaves = (x) => R.problemasDoArtigo(x, { nome: 'x', catalogo: cat }).map((p) => `${p.classe}:${p.chave}`);
  assert.ok(chaves({ ...produto('manta-remalhada'), categorias: [] }).includes('neutraliza:artigo:x:categorias'));
  assert.ok(chaves({ ...produto('manta-remalhada'), categorias: ['nao/existe'] }).includes('neutraliza:artigo:x:categorias:nenhuma'));
  assert.ok(chaves({ ...produto('manta-remalhada'), categorias: ['bebe/mantas-e-cobertores', 'nao/existe'] }).includes('avisa:artigo:x:categorias:nao/existe:sem-categoria'));
});
teste('suplementosTamanho: o acréscimo do tamanho entra no preço, no «desde» e nas regras (19 nov: o preço por tamanho)', () => {
  const bg = { ...produto('babygrow-com-nome'), suplementosTamanho: { '3 meses': 2, '1 mês': 0, 'nao-ha': 9 } };
  const tamanhos = R.tamanhosDe(bg, cat);
  assert.deepEqual(R.suplementosTamanhoDe(bg, tamanhos), { '3 meses': 2 });
  assert.equal(R.conferirEscolha(bg, { tamanho: '3 meses', cor: 'Rosa' }, cat).unidade_cents, 1890);
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Rosa' }, cat).unidade_cents, 1690);
  assert.equal(R.conferirEscolha(bg, { tamanho: '3 meses', cor: 'Rosa', personalizar: true, texto: 'Ana' }, cat).unidade_cents, 2190);
  // a entrada do catálogo publicado (os tamanhos já em lista) faz a mesma conta
  const entrada = { nome: 'T', preco: 12, tamanhos: ['4 anos', 'M'], suplementosTamanho: { M: 3 }, cores: [], opcoes: [], personalizacao: null };
  assert.equal(R.conferirEscolha(entrada, { tamanho: 'M' }).unidade_cents, 1500);
  assert.ok(R.temSuplementos(entrada));
  assert.ok(!R.temSuplementos({ ...entrada, suplementosTamanho: {} }));
  const chaves = (x) => R.problemasDoArtigo(x, { nome: 'x', catalogo: cat }).map((p) => p.chave);
  assert.ok(chaves({ ...bg, suplementosTamanho: Object.fromEntries(tamanhos.map((t) => [t, 2])) }).includes('artigo:x:suplementosTamanho:sem-base'), 'sem um tamanho sem acréscimo, o preço anunciado não se paga');
  assert.ok(chaves({ ...bg, suplementosTamanho: { '3 meses': 'dois' } }).some((k) => k.startsWith('artigo:x:suplementosTamanho')));
});
teste('precoMinimo: o preço mais baixo que se pode pagar, com os tamanhos e os valores esgotados de fora', () => {
  const a = { preco: 22, tamanhos: ['4 anos', '6 anos', 'S', 'M'], suplementosTamanho: { S: 6, M: 6 }, tamanhosEsgotados: ['4 anos', '6 anos'] };
  assert.equal(R.precoMinimo(a), 28);
  assert.equal(R.precoMinimo({ ...a, tamanhosEsgotados: ['4 anos'] }), 22);
  assert.equal(R.precoMinimo({ preco: 10, opcoes: [{ nome: 'X', valores: [{ nome: 'a', suplemento: 0, esgotado: true }, { nome: 'b', suplemento: 2.5 }] }] }), 12.5);
  assert.equal(R.precoMinimo(produto('babygrow-com-nome'), R.tamanhosDe(produto('babygrow-com-nome'), cat)), 16.9, 'a personalização opcional não conta');
  assert.equal(R.precoMinimo({ preco: null }), null);
});
teste('temSuplementos: «desde» com acréscimos nas escolhas, na personalização opcional ou num tamanho', () => {
  assert.ok(R.temSuplementos(produto('babygrow-com-nome')));
  assert.ok(R.temSuplementos(produto('body-dad-mini')));
  assert.ok(!R.temSuplementos(produto('manta-remalhada')));
});
teste('chaves: o lembrete dos portes por escrever não é o aviso de um valor mau; o Instagram em branco pára', () => {
  const loja = lerEnsaio('loja.json');
  const chaves = (o) => R.problemasDaLoja(o).map((p) => `${p.classe}:${p.chave}`);
  assert.ok(chaves(loja).includes('avisa:loja:entrega.zonas.0.portes:vazio'));
  const mau = structuredClone(loja); mau.entrega.zonas[0].portes = '3,50 €';
  assert.ok(chaves(mau).includes('avisa:loja:entrega.zonas.0.portes') && !chaves(mau).includes('avisa:loja:entrega.zonas.0.portes:vazio'));
  assert.ok(chaves({ ...loja, instagram: '' }).includes('bloqueia:loja:instagram:vazio'));
  assert.ok(chaves({ ...loja, instagram: '@franjakids' }).includes('avisa:loja:instagram'));
});
teste('mudancasBloqueadas: a marca, o concelho, as zonas e a estrutura do catálogo não mudam', () => {
  const loja = lerEnsaio('loja.json');
  assert.deepEqual(R.mudancasBloqueadas(loja, structuredClone(loja), 'loja'), []);
  assert.deepEqual(R.mudancasBloqueadas(loja, { ...loja, nome: 'Outra' }, 'loja').map((x) => x.caminho), ['nome']);
  const z = structuredClone(loja); z.entrega.zonas.reverse();
  assert.ok(R.mudancasBloqueadas(loja, z, 'loja').some((x) => x.caminho === 'entrega.zonas'));
  const p = structuredClone(loja); p.entrega.zonas[0].portes = 3.5; p.empresa.nif = '123456789';
  assert.deepEqual(R.mudancasBloqueadas(loja, p, 'loja'), []);
  // as secções e as categorias são da dona: mudar o nome, juntar, ordenar e tirar pode; um campo novo não
  const c = structuredClone(catalogo); c.seccoes[0].nome = 'Universo Bebé'; c.seccoes[0].itens.push({ id: 'batizado', nome: 'Batizado' }); c.seccoes.reverse(); c.seccoes.pop();
  assert.deepEqual(R.mudancasBloqueadas(catalogo, c, 'catalogo'), []);
  assert.deepEqual(R.mudancasBloqueadas(catalogo, { ...catalogo, segredo: 1 }, 'catalogo').map((x) => x.caminho), ['segredo']);
  assert.deepEqual(R.mudancasBloqueadas({ nome: 'a' }, { nome: 'b', segredo: 1 }, 'artigo').map((x) => x.caminho), ['segredo']);
});
teste('fotosEmUso: as dos produtos, das cores, das secções, das categorias, a da história e as das páginas', () => {
  const usadas = R.fotosEmUso({ catalogo, artigos: { bg: produto('babygrow-com-nome') } });
  for (const f of [...R.FOTOS_FIXAS, 'cat-bodies', 'ocasiao-avos', 'babygrow-com-nome-1', R.FOTO_HISTORIA]) assert.ok(usadas.has(f), f);
  // a da história é a que a loja escolheu (a de origem pode sair da biblioteca)
  const outra = R.fotosEmUso({ catalogo, loja: { ...lerEnsaio('loja.json'), fotoHistoria: 'donas-2' } });
  assert.ok(outra.has('donas-2') && !outra.has(R.FOTO_HISTORIA));
});
teste('problemas: o conteúdo de ensaio não pára a pré-visualização; em produção param os dados legais', () => {
  const dados = { loja: lerEnsaio('loja.json'), catalogo, fotos: lerEnsaio('fotos.json'), artigos: Object.fromEntries(['babygrow-com-nome', 'body-preparem-o-colinho'].map((s) => [s, produto(s)])) };
  assert.equal(R.problemas(dados).filter((p) => p.classe === 'bloqueia').length, 0);
  const prod = R.problemas(dados, { producao: true });
  assert.deepEqual(new Set(prod.filter((p) => p.classe === 'bloqueia').map((p) => p.chave)), new Set(['loja:empresa.nome:producao', 'loja:empresa.morada:producao', 'loja:empresa.nif:producao', 'loja:empresa.email:producao', 'loja:entrega.zonas.0.portes:vazio:producao']));
  const n = R.neutralizar(dados, prod);
  assert.equal(n.artigos['body-preparem-o-colinho'].publicado, false);
  assert.notEqual(n.artigos['babygrow-com-nome'].publicado, false);
  // uma chave tem sempre a mesma classe (o Worker do painel compara chaves)
  const classes = new Map();
  for (const p of [...R.problemas(dados), ...prod]) { assert.ok(!classes.has(p.chave) || classes.get(p.chave) === p.classe, p.chave); classes.set(p.chave, p.classe); }
});
teste('problemas do produto: escolha sem valor de base, personalização opcional e obrigatória, cor de outra fotografia', () => {
  const chaves = (a) => R.problemasDoArtigo(a, { nome: 'x', catalogo: cat }).map((p) => p.chave);
  const b = produto('body-dad-mini');
  b.opcoes[1].valores = b.opcoes[1].valores.map((v) => ({ ...v, suplemento: 5 }));
  assert.ok(chaves(b).includes('artigo:x:opcoes.1:sem-base'));
  assert.ok(chaves({ ...produto('box-franja'), personalizacao: { rotulo: 'Nome', max: 20, opcional: 'Com nome', obrigatoria: true } }).includes('artigo:x:personalizacao:opcional-e-obrigatoria'));
  assert.ok(chaves({ ...produto('manta-remalhada'), personalizacao: { rotulo: 'Nome', max: 20, suplemento: 2 } }).includes('artigo:x:personalizacao.suplemento:sem-caixa'));
  assert.ok(chaves({ ...produto('manta-remalhada'), cores: [{ nome: 'Areia', foto: 'outra-foto' }] }).includes('artigo:x:cores.0.foto'));
  assert.ok(chaves({ ...produto('manta-remalhada'), tamanhos: 'nao-existe' }).includes('artigo:x:tamanhos'));
});
teste('problemas do produto: «</script» ou «<!--», e uma palavra que a lei só deixa usar com prova, escondem o produto (uma só passagem pelos textos)', () => {
  const m = produto('manta-remalhada');
  const destes = (a) => R.problemasDoArtigo(a, { nome: 'x', catalogo: cat }).filter((p) => /:(partia-a-pagina|alegacoes)$/.test(p.chave)).map((p) => [p.chave, p.classe, p.efeito, p.campos]);
  assert.deepEqual(destes(m), []);
  assert.deepEqual(destes({ ...m, nome: 'Manta </script>' }), [['artigo:x:partia-a-pagina', 'neutraliza', 'esconder', ['nome']]]);
  assert.deepEqual(destes({ ...m, detalhes: ['90 × 90 cm', 'Algodão sustentável'] }), [['artigo:x:alegacoes', 'neutraliza', 'esconder', ['detalhes']]]);
  assert.deepEqual(destes({ ...m, resumo: 'Algodão ecológico <!-- x' }), [['artigo:x:partia-a-pagina', 'neutraliza', 'esconder', ['resumo']], ['artigo:x:alegacoes', 'neutraliza', 'esconder', ['resumo']]]);
});
teste('problemas do produto: numa tradução (EN · FR) as mensagens dizem-no, e o campo tem nome', () => {
  const m = produto('manta-remalhada');
  const msgs = (a, fim) => R.problemasDoArtigo(a, { nome: 'x', catalogo: cat }).filter((p) => p.chave.endsWith(fim)).map((p) => p.mensagem);
  const trad = (t) => ({ en: { nome: { t, h: R.hashDoTexto(m.nome), auto: false } } });
  assert.equal(R.NOMES_CAMPOS.i18n, 'Traduções (EN · FR)');
  assert.deepEqual(msgs({ ...m, i18n: trad('Eco-friendly blanket') }, ':alegacoes'),
    ['«Eco-friendly», numa tradução (EN · FR), é uma palavra que a lei só deixa usar com prova (ou uma certificação que não temos): o produto fica escondido do site até a tirar.']);
  const script = msgs({ ...m, i18n: trad('Blanket </script>') }, ':partia-a-pagina');
  assert.equal(script.length, 1);
  assert.ok(script[0].startsWith('«Traduções (EN · FR)»: tem «</script»') && !script[0].includes('i18n'), script[0]);
  assert.deepEqual(msgs({ ...m, detalhes: ['90 × 90 cm', 'Algodão sustentável'] }, ':alegacoes'),
    ['«sustentável» é uma palavra que a lei só deixa usar com prova (ou uma certificação que não temos): o produto fica escondido do site até a tirar.']);
});

// ---------------------------------------------------------------- construções de ensaio, numa cópia
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'franjakids-testes-'));
const COPIA = path.join(tmp, 'site');
for (const d of ['src', 'assets', 'scripts', 'legal-comum']) fs.cpSync(path.join(RAIZ, d), path.join(COPIA, d), { recursive: true });
fs.cpSync(ENSAIO, path.join(COPIA, 'content'), { recursive: true });
fs.mkdirSync(path.join(COPIA, 'media/fotos'), { recursive: true });
// as fotografias de ensaio: cor lisa, 600×800, uma por descrição
const fotosEnsaio = Object.keys(lerEnsaio('fotos.json'));
const py = spawnSync(PYTHON, ['-c', `
import sys
from PIL import Image
for i, n in enumerate(sys.argv[2:]):
    Image.new('RGB', (600, 800), (200 - i * 5 % 120, 160, 140 + i * 3 % 100)).save(f'{sys.argv[1]}/{n}.jpg', 'JPEG', quality=80)
`, path.join(COPIA, 'media/fotos'), ...fotosEnsaio], { encoding: 'utf8' });
if (py.status !== 0) { console.error(`as fotografias de ensaio não se fizeram (PYTHON=${PYTHON}):\n${py.stderr}`); process.exit(1); }
const imagens = (args = []) => spawnSync(PYTHON, ['scripts/imagens.py', ...args], { cwd: COPIA, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'true' } });
const im = imagens();
if (im.status !== 0) { console.error(`scripts/imagens.py falhou:\n${im.stderr}`); process.exit(1); }

const CONTEUDO = path.join(COPIA, 'content');
fs.cpSync(path.join(RAIZ, 'content/i18n'), path.join(CONTEUDO, 'i18n'), { recursive: true }); // o glossário (os scripts e textosTraduziveis leem-no)
const guardado = fs.mkdtempSync(path.join(tmp, 'conteudo-'));
fs.cpSync(CONTEUDO, guardado, { recursive: true });
const repor = () => { fs.rmSync(CONTEUDO, { recursive: true, force: true }); fs.cpSync(guardado, CONTEUDO, { recursive: true }); };
const mexer = (rel, fn) => { const f = path.join(CONTEUDO, rel); const o = JSON.parse(fs.readFileSync(f, 'utf8')); fn(o); fs.writeFileSync(f, JSON.stringify(o, null, 2) + '\n'); };
const construir = (args = []) => spawnSync(process.execPath, ['src/build.mjs', ...args], { cwd: COPIA, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'true', BASE: '', SITE_URL: '', PRODUCAO: '' } });
const SAIDA = path.join(COPIA, '_site');
const pagina = (rel) => fs.readFileSync(path.join(SAIDA, rel), 'utf8');
/* Os cartões de «Para quem é?», pela ordem: [nome, cor]. */
const coresDosCartoes = (h) => [...h.matchAll(/<a class="ocasioes__cartao ocasioes__cartao--([a-z]+) ocasioes__cartao--largo-([a-z]+)" href="[^"]+"><span class="ocasioes__nome(?: ocasioes__nome--(?:muito-)?longo)?">([^<]+)<\/span>/g)].map((m) => [m[3], m[1], m[2]]);
const paginas = () => fs.readdirSync(SAIDA, { recursive: true }).filter((f) => f.endsWith('.html')).map((f) => [f, pagina(f)]);
const legal = (o) => { o.empresa = { nome: 'Franja Kids, Lda.', nif: '123456789', morada: 'Rua de Ensaio, 1, 4440-000 Valongo', email: 'ola@franjakids.com', telefone: null }; o.entrega.zonas[0].portes = 3.5; };

teste('frase estampada: um produto com frase ganha «Língua da frase» (sem acréscimo), e uma vez só', () => {
  const a = { ...produto('box-franja'), frase: 'Vais ser avó' };
  const g = R.opcoesDe(a).at(-1);
  assert.equal(g.nome, 'Língua da frase');
  assert.deepEqual(g.valores.map((v) => [v.nome, v.suplemento]), [['Português', 0], ['Français', 0], ['English', 0]]);
  assert.deepEqual(R.opcoesDe({ ...a, opcoes: R.opcoesDe(a) }), R.opcoesDe(a), 'o catálogo publicado passa duas vezes por opcoesDe');
  assert.equal(R.opcoesDe({ ...produto('box-franja'), frase: '' }).some((x) => x.nome === 'Língua da frase'), false);
  const marcado = R.opcoesDe({ ...produto('box-franja'), opcoes: [{ nome: 'Texto', estampado: true, valores: [{ nome: 'A' }, { nome: 'B' }] }] });
  assert.equal(marcado.find((x) => x.nome === 'Texto').estampado, true);
  assert.equal(marcado.at(-1).nome, 'Língua da frase');
});
teste('frase estampada: em francês ou inglês é personalizada; sem escolha (carrinho antigo) é o português, que não se escreve', () => {
  const a = { ...produto('manta-remalhada'), frase: 'O meu primeiro Natal' };
  const pt = R.conferirEscolha(a, { cor: 'Areia' }, cat);
  assert.deepEqual([pt.ok, pt.personalizada], [true, false]);
  assert.ok(!pt.escolhas.some((e) => e.startsWith('Língua da frase')));
  const fr = R.conferirEscolha(a, { cor: 'Areia', opcoes: { 'Língua da frase': 'Français' } }, cat);
  assert.deepEqual([fr.ok, fr.personalizada, fr.unidade_cents], [true, true, pt.unidade_cents]);
  assert.ok(fr.escolhas.includes('Língua da frase: Français'));
  const publicado = { ...produto('manta-remalhada'), opcoes: R.opcoesDe(a) };
  assert.equal(R.conferirEscolha(publicado, { cor: 'Areia', opcoes: { 'Língua da frase': 'English' } }, cat).personalizada, true, 'sem a frase (o catálogo publicado): pelo nome do grupo');
  assert.equal(R.conferirEscolha(a, { cor: 'Areia', opcoes: { 'Língua da frase': 'Deutsch' } }, cat).ok, false);
});
teste('frase estampada: um grupo «Língua da frase» escrito pela dona, com acréscimo, custa o mesmo no Worker e no site (e só entra uma vez)', () => {
  const siteJs = fs.readFileSync(path.join(RAIZ, 'assets/js/site.js'), 'utf8');
  const unidade = new Function('cents', `return ${siteJs.match(/const unidade = (\(i, cat\) => \{[\s\S]*?\n {2}\});/)[1]}`)((v) => Math.round(v * 100));
  const grupo = { nome: 'Língua da frase', valores: [{ nome: 'Português', suplemento: 0 }, { nome: 'Français', suplemento: 2 }, { nome: 'English', suplemento: 0 }] };
  const a = { ...produto('manta-remalhada'), frase: 'O meu primeiro Natal', opcoes: [grupo] };
  const sem = R.conferirEscolha(a, { cor: 'Areia' }, cat);
  const fr = R.conferirEscolha(a, { cor: 'Areia', opcoes: { 'Língua da frase': 'Français' } }, cat);
  assert.deepEqual([fr.ok, fr.personalizada, fr.unidade_cents], [true, true, sem.unidade_cents + 200]);
  const grupos = R.opcoesDe(a);
  assert.equal(grupos.filter((g) => g.nome === 'Língua da frase').length, 1, 'o grupo da dona não se duplica');
  const pub = { produtos: { x: { preco: sem.unidade_cents / 100, tamanhos: [], cores: [{ nome: 'Areia' }], opcoes: grupos, personalizacao: null } } };
  for (const [escolha, esperado] of [['Français', sem.unidade_cents + 200], ['English', sem.unidade_cents], ['Português', sem.unidade_cents]]) {
    const w = R.conferirEscolha({ ...a, opcoes: grupos }, { cor: 'Areia', opcoes: { 'Língua da frase': escolha } }, cat).unidade_cents;
    assert.equal(w, esperado, escolha);
    assert.equal(unidade({ slug: 'x', cor: 'Areia', opcoes: { 'Língua da frase': escolha } }, pub), w, `${escolha}: o site e o Worker cobram o mesmo`);
  }
});
teste('frase estampada: uma frase só de espaços não acrescenta o grupo «Língua da frase»', () => {
  for (const frase of ['   ', '\t', '   ']) assert.equal(R.opcoesDe({ ...produto('box-franja'), frase }).some((x) => x.nome === 'Língua da frase'), false, JSON.stringify(frase));
  assert.equal(R.conferirEscolha({ ...produto('manta-remalhada'), frase: '   ' }, { cor: 'Areia' }, cat).escolhas.some((e) => e.startsWith('Língua da frase')), false);
});
teste('frase estampada: com mais de 160 caracteres, ou em duas linhas, avisa', () => {
  for (const frase of ['x'.repeat(161), 'uma\nduas']) {
    const p = R.problemasDoArtigo({ ...produto('manta-remalhada'), frase }, { nome: 'manta-remalhada.json', catalogo: cat });
    assert.ok(p.some((x) => x.campo === 'frase' && x.classe === 'avisa'), JSON.stringify(frase));
  }
});

// ---------------------------------------------------------------- línguas (as bases: frases, hash do conteúdo, glossário)
console.log('línguas');
const GLOSSARIO = JSON.parse(fs.readFileSync(path.join(RAIZ, 'content/i18n/glossario.json'), 'utf8'));
/* O que um dicionário (português → tradução) tem de errado: nome do glossário perdido, marcador {x} perdido, e (no
   francês) espaço normal onde tem de haver o inseparável (U+00A0) antes de ! ? : ; e dentro de « ». */
const problemasDoDicionario = (lingua, dicionario) => {
  const problemas = [];
  for (const [pt, t] of Object.entries(dicionario)) {
    for (const nome of GLOSSARIO.manter) if (new RegExp(`\\b${nome}\\b`).test(pt) && !new RegExp(`\\b${nome}\\b`).test(t)) problemas.push(`${lingua}: «${pt}» perdeu o nome ${nome}`);
    for (const m of pt.match(/\{\w+\}/g) || []) if (!t.includes(m)) problemas.push(`${lingua}: «${pt}» perdeu o ${m}`);
    if (lingua === 'fr' && / [!?:;»]|« /.test(t)) problemas.push(`fr: «${t}» sem o espaço inseparável`);
  }
  return problemas;
};
await teste('línguas: frase() troca os marcadores, e sem tradução (ou vazia) fica o português', async () => {
  const { frase, criarFrases, linguaValida } = await import('../src/i18n/frases.mjs');
  assert.equal(frase({ 'Faltam {valor} para portes grátis.': '{valor} left for free shipping.' }, 'Faltam {valor} para portes grátis.', { valor: '40,10 €' }), '40,10 € left for free shipping.');
  assert.equal(frase({}, 'Olá {nome}', { nome: 'Ana' }), 'Olá Ana');
  assert.equal(frase({ 'Olá': '' }, 'Olá'), 'Olá');
  assert.equal(criarFrases('pt')('Carrinho'), 'Carrinho');
  assert.equal(linguaValida('fr'), 'fr'); assert.equal(linguaValida('de'), 'pt'); assert.equal(linguaValida(undefined), 'pt');
});
await teste('línguas: a tradução do conteúdo só vale se o hash for o do português de hoje', async () => {
  const { hashDoTexto, traducaoDe, emLingua } = await import('../src/i18n/conteudo.mjs');
  const p = { nome: 'Manta de Malha', i18n: { en: { nome: { t: 'Knitted Blanket', h: hashDoTexto('Manta de Malha'), auto: true } } } };
  assert.equal(hashDoTexto(' Manta de Malha '), hashDoTexto('Manta de Malha'));
  assert.equal(hashDoTexto('x').length, 12);
  assert.equal(traducaoDe(p, 'nome', p.nome, 'en'), 'Knitted Blanket');
  assert.equal(emLingua(p, 'nome', 'Manta de Malha 90 cm', 'en'), 'Manta de Malha 90 cm', 'o português mudou: mostra o português');
  assert.equal(emLingua(p, 'nome', p.nome, 'fr'), 'Manta de Malha', 'sem francês: o português');
});

/* AS TRADUÇÕES NAS REGRAS PARTILHADAS (a parte 2 das línguas): o hash em JavaScript puro, as unidades (com o campo, o modo
   e o caminho), o limite de cada tradução, o plano do que vai à IA ao gravar no painel e os problemas. */
const trad = (pt, t, auto = true) => ({ t, h: R.hashDoTexto(pt), auto });
const MAE = { nome: 'Body «Mamã, amo-te»', resumo: 'Para dizer à mamã o que ela é.', frase: 'Mamã, amo-te', detalhes: ['100% algodão', 'Estampado à mão'],
  opcoes: [{ nome: 'X', valores: [{ nome: 'a' }] }, { nome: 'Para quem é?', estampado: true, valores: [{ nome: 'Mamã' }, { nome: 'Papá' }] }] };
await teste('traduções: o hash puro é o do node:crypto, no conteúdo de ensaio e nos casos difíceis', () => {
  const doNode = (s) => createHash('sha256').update(s).digest('hex');
  // os textos do conteúdo de ensaio (nunca o content/, que a dona muda no painel: um teste que o lesse podia parar a publicação)
  const produtos = fs.readdirSync(path.join(ENSAIO, 'produtos')).filter((f) => f.endsWith('.json')).sort().map((f) => lerEnsaio(`produtos/${f}`));
  const unidades = [
    ...produtos.flatMap((p) => R.textosDoConteudo('produto', p)),
    ...R.textosDoConteudo('catalogo', lerEnsaio('catalogo.json'), R.coresDosProdutos(produtos)),
    ...R.textosDoConteudo('loja', lerEnsaio('loja.json')),
    ...Object.values(lerEnsaio('fotos.json')).flatMap((f) => R.textosDoConteudo('foto', f)),
  ];
  assert.ok(unidades.length > 150, `só ${unidades.length} textos no conteúdo de ensaio`);
  for (const { chave, pt } of unidades) assert.equal(R.hashDoTexto(pt), doNode(pt.trim()).slice(0, 12), `${chave}: ${pt}`);
  // o vazio, o acento à parte (e + U+0301), os emojis com o selector e o tom de pele (U+2764 U+FE0F, U+1F476 U+1F3FD), o
  // espaço inseparável e as fronteiras dos blocos de 64 bytes (55 cabe num bloco, 56 já não)
  const dificeis = ['', ' ', 'é', 'e\u0301', '\u2764\uFE0F\u{1F476}\u{1F3FD}', '\u00a0x\u00a0', 'x'.repeat(55), 'x'.repeat(56), 'x'.repeat(64), 'a'.repeat(10000)];
  for (const s of dificeis) {
    assert.equal(R.hashDoTexto(s), doNode(s.trim()).slice(0, 12), JSON.stringify(s.slice(0, 12)));
    assert.equal(R.sha256hex(s), doNode(s), `sha256hex ${JSON.stringify(s.slice(0, 12))}`);
  }
  assert.equal(R.sha256hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
// A fotografia das unidades leva a lista «manter» com que foi tirada: um nome novo no glossário não parte este teste.
await teste('traduções: as unidades são as de antes, com campo, modo e caminho', async () => {
  const us = R.textosDoConteudo('produto', MAE);
  assert.deepEqual(us.map((u) => u.chave), ['nome', 'resumo', 'frase', 'detalhes.0', 'detalhes.1', 'opcoes.Para quem é?', 'opcoes.Para quem é?.Mamã', 'opcoes.Para quem é?.Papá'],
    'a «Língua da frase» fica de fora, e a escolha X (com um valor só) não aparece no site');
  const lingua = { nome: R.GRUPO_LINGUA_DA_FRASE, valores: R.LINGUAS_DA_FRASE.map((nome) => ({ nome })) };
  assert.deepEqual(R.textosDoConteudo('produto', { ...MAE, opcoes: [...MAE.opcoes, lingua] }), us, 'nem a «Língua da frase» que a dona escreva no produto');
  const u = Object.fromEntries(us.map((x) => [x.chave, x]));
  assert.deepEqual(u['opcoes.Para quem é?.Mamã'], { chave: 'opcoes.Para quem é?.Mamã', pt: 'Mamã', campo: 'valorNome', modo: 'estampado', caminho: 'opcoes.1.valores.0.nome' });
  assert.deepEqual(u.frase, { chave: 'frase', pt: 'Mamã, amo-te', campo: 'fraseEstampada', modo: 'frase', caminho: 'frase' });
  assert.deepEqual(u['opcoes.Para quem é?'], { chave: 'opcoes.Para quem é?', pt: 'Para quem é?', campo: 'opcaoNome', modo: 'texto', caminho: 'opcoes.1.nome' });
  assert.deepEqual([u.nome.campo, u.resumo.campo, u['detalhes.1'].campo, u['detalhes.1'].modo], ['nome', 'resumo', 'detalhe', 'texto']);
  // o caminho leva os índices do ficheiro: uma linha vazia não conta na chave, mas conta no caminho
  assert.deepEqual(R.textosDoConteudo('produto', { detalhes: ['Um', '  ', ' Dois '] }).map((x) => [x.chave, x.pt, x.caminho]), [['detalhes.0', 'Um', 'detalhes.0'], ['detalhes.1', 'Dois', 'detalhes.2']]);
  assert.deepEqual(R.textosDoConteudo('produto', produto('babygrow-com-nome')).filter((x) => x.chave.startsWith('personalizacao.')).map((x) => [x.chave, x.campo, x.caminho]),
    [['personalizacao.rotulo', 'rotulo', 'personalizacao.rotulo'], ['personalizacao.pista', 'pista', 'personalizacao.pista'], ['personalizacao.opcional', 'opcional', 'personalizacao.opcional']]);
  // o catálogo (uma cor que só um produto escreve assim não tem campo no catálogo: caminho null), a loja e uma fotografia
  const c = Object.fromEntries(R.textosDoConteudo('catalogo', lerEnsaio('catalogo.json'), ['Rosa Bebé']).map((x) => [x.chave, x]));
  for (const [chave, campo, caminho] of [
    ['seccoes.bebe.nome', 'seccaoNome', 'seccoes.0.nome'], ['seccoes.bebe.frase', 'frase', 'seccoes.0.frase'],
    ['seccoes.presentes.avos-e-bisavos.nome', 'itemNome', 'seccoes.3.itens.2.nome'], ['seccoes.presentes.avos-e-bisavos.frase', 'frase', 'seccoes.3.itens.2.frase'],
    ['tamanhos.body.12-18 meses', 'tamanhoValor', 'tamanhos.body.valores.4'], ['cores.Rosa bebé', 'corNome', 'cores'], ['cores.Rosa Bebé', 'corNome', null],
  ]) assert.deepEqual([c[chave]?.campo, c[chave]?.modo, c[chave]?.caminho], [campo, 'texto', caminho], chave);
  const l = Object.fromEntries(R.textosDoConteudo('loja', lerEnsaio('loja.json')).map((x) => [x.chave, x]));
  for (const [chave, campo, caminho] of [['slogan', 'slogan', 'slogan'], ['producao', 'producao', 'producao'], ['entrega.prazoContinente', 'prazo', 'entrega.prazoContinente'], ['entrega.ilhas.nome', 'zonaNome', 'entrega.zonas.1.nome']]) {
    assert.deepEqual([l[chave]?.campo, l[chave]?.modo, l[chave]?.caminho], [campo, 'texto', caminho], chave);
  }
  assert.deepEqual(R.textosDoConteudo('foto', { alt: ' Um babygrow ', foco: '50% 45%' }), [{ chave: 'alt', pt: 'Um babygrow', campo: 'alt', modo: 'texto', caminho: 'alt' }]);
  // textosTraduziveis: as mesmas unidades, sem as que são só nomes do glossário; sem a lista «manter», pára
  assert.deepEqual(R.textosTraduziveis('produto', { nome: 'Body', resumo: 'Macio.' }, GLOSSARIO.manter), [{ chave: 'resumo', pt: 'Macio.', campo: 'resumo', modo: 'texto', caminho: 'resumo' }]);
  assert.throws(() => R.eTraduzivel('Macio.'), /manter/);
  assert.throws(() => R.textosTraduziveis('produto', { resumo: 'Macio.' }), /manter/);
  // as de antes: o que o textosTraduziveis de antes destas regras dava no conteúdo de ensaio (a fotografia, tirada antes de
  // mudar o código, está em scripts/testes/unidades-de-antes.json, com a lista «manter» de então), pelo conteudo.mjs e pelas regras
  const { manter, unidades: antes } = JSON.parse(fs.readFileSync(path.join(RAIZ, 'scripts/testes/unidades-de-antes.json'), 'utf8'));
  assert.ok(antes.length > 100 && manter.length > 0, `só ${antes.length} unidades e ${manter.length} nomes na fotografia`);
  const produtos = fs.readdirSync(path.join(ENSAIO, 'produtos')).filter((f) => f.endsWith('.json')).sort().map((f) => [`produtos/${f}`, lerEnsaio(`produtos/${f}`)]);
  const cores = R.coresDosProdutos(produtos.map(([, o]) => o));
  const agora = (tt) => [
    ...produtos.flatMap(([ficheiro, o]) => tt('produto', o).map(({ chave, pt }) => ({ ficheiro, chave, pt }))),
    ...tt('catalogo', lerEnsaio('catalogo.json'), cores).map(({ chave, pt }) => ({ ficheiro: 'catalogo.json', chave, pt })),
    ...tt('loja', lerEnsaio('loja.json')).map(({ chave, pt }) => ({ ficheiro: 'loja.json', chave, pt })),
    ...Object.entries(lerEnsaio('fotos.json')).flatMap(([id, f]) => tt('foto', f).map(({ chave, pt }) => ({ ficheiro: 'fotos.json', chave: `${id}.${chave}`, pt }))),
  ];
  const { textosTraduziveis } = await import('../src/i18n/conteudo.mjs');
  assert.deepEqual(agora((tipo, o, cs = []) => textosTraduziveis(tipo, o, manter, cs)), antes, 'conteudo.mjs');
  assert.deepEqual(agora((tipo, o, cs = []) => R.textosTraduziveis(tipo, o, manter, cs)), antes, 'regras.mjs');
});
await teste('traduções: o limite de cada tradução é 2× o do português + 20', () => {
  assert.equal(R.limiteDaTraducao('pista'), 220);
  assert.equal(R.limiteDaTraducao('valorNome'), 140);
  assert.equal(R.limiteDaTraducao('itemNome'), 120);
  // cada campo das unidades tem o seu tamanho em TAMANHOS
  const todas = [MAE, ...['babygrow-com-nome', 'body-dad-mini', 'box-franja'].map(produto)].flatMap((p) => R.textosDoConteudo('produto', p))
    .concat(R.textosDoConteudo('catalogo', lerEnsaio('catalogo.json'), ['Rosa Bebé']), R.textosDoConteudo('loja', lerEnsaio('loja.json')), R.textosDoConteudo('foto', { alt: 'Uma manta' }));
  assert.deepEqual([...new Set(todas.map((x) => x.campo))].filter((campo) => !Number.isInteger(R.limiteDaTraducao(campo))), []);
});
await teste('traduções: o plano — vazia e automática de um português antigo vão à IA; válida e editada não', () => {
  const kMamae = 'opcoes.Para quem é?.Mamã';
  const validas = (l) => Object.fromEntries(R.textosDoConteudo('produto', MAE).map((x) => [x.chave, trad(x.pt, `${x.pt} (${l})`)]));
  const en = {
    ...validas('en'),                                                   // as válidas: ficam
    frase: { t: '', h: R.hashDoTexto(MAE.frase), auto: true },         // vazia: vai à IA
    [kMamae]: trad('Mamãe', 'Mamãe (Mum)'),                              // automática de um português antigo: vai à IA
    resumo: trad('Um resumo de antes.', 'My own words', false),          // editada, de outro português: não vai, fica desatualizada
    'opcoes.Para quem é?.Papá': trad('Papá', 'Papá (Dad)', false),       // editada e válida: fica
  };
  const fr = validas('fr');
  const obj = { ...MAE, i18n: { en, fr } };
  const plano = R.planoDasTraducoes('produto', obj, structuredClone(obj), { manter: GLOSSARIO.manter });
  assert.deepEqual(plano.pedidos, [
    { lingua: 'en', chave: 'frase', pt: 'Mamã, amo-te', modo: 'frase', max: 340 },
    { lingua: 'en', chave: kMamae, pt: 'Mamã', modo: 'estampado', max: 140 },
  ]);
  const ficam = Object.fromEntries(Object.entries(en).filter(([k]) => k !== 'frase' && k !== kMamae));
  assert.deepEqual(plano.i18n.en, ficam, 'o que vai à IA não fica gravado (nem a vazia, nem a do português antigo)');
  assert.deepEqual(Object.keys(plano.i18n.en), Object.keys(ficam));
  assert.deepEqual(plano.i18n.fr, fr);
  assert.deepEqual(plano.desatualizadas, [{ lingua: 'en', chave: 'resumo', pt: MAE.resumo, t: 'My own words' }]);
  assert.deepEqual(plano.unidades.map((x) => [x.chave, x.en.estado, x.fr.estado]), [
    ['nome', 'automatica', 'automatica'], ['resumo', 'desatualizada', 'automatica'], ['frase', 'por-traduzir', 'automatica'], ['detalhes.0', 'automatica', 'automatica'],
    ['detalhes.1', 'automatica', 'automatica'], ['opcoes.Para quem é?', 'automatica', 'automatica'], [kMamae, 'por-traduzir', 'automatica'], ['opcoes.Para quem é?.Papá', 'editada', 'automatica'],
  ]);
  assert.deepEqual(plano.unidades[6], { ...R.textosDoConteudo('produto', MAE)[6], en: { estado: 'por-traduzir', t: '' }, fr: { estado: 'automatica', t: 'Mamã (fr)' } });
  assert.deepEqual(plano.unidades[1].en, { estado: 'desatualizada', t: 'My own words' });
});
await teste('traduções: o plano — a dona apagou a tradução (t vazio): vai à IA, mesmo com outra entrada do mesmo hash', () => {
  const a = { nome: 'Manta de malha', detalhes: ['Algodão', 'Algodão'] };
  const antes = { ...a, i18n: { en: { nome: trad(a.nome, 'Knitted blanket'), 'detalhes.0': trad('Algodão', 'Cotton'), 'detalhes.1': trad('Algodão', 'Cotton') } } };
  const depois = structuredClone(antes);
  depois.i18n.en['detalhes.0'] = { t: '', h: R.hashDoTexto('Algodão'), auto: true };   // o que o painel grava quando a dona apaga a tradução
  const plano = R.planoDasTraducoes('produto', antes, depois, { manter: GLOSSARIO.manter, memoria: (l) => (l === 'en' ? 'Cotton' : null) });
  assert.deepEqual(plano.pedidos.filter((p) => p.lingua === 'en'), [{ lingua: 'en', chave: 'detalhes.0', pt: 'Algodão', modo: 'texto', max: 260 }],
    'nem a linha igual, nem a de antes, nem a memória a trazem de volta');
  assert.deepEqual(Object.keys(plano.i18n.en), ['nome', 'detalhes.1']);
  assert.equal(plano.unidades.find((x) => x.chave === 'detalhes.0').en.estado, 'por-traduzir');
});
await teste('traduções: o plano — tirar a 1.ª linha dos detalhes leva as traduções pelas linhas, sem IA', () => {
  const linhas = ['100% algodão', 'Lavar a 30 °C', 'Feito em Portugal'];
  const i18n = {
    en: { 'detalhes.0': trad(linhas[0], '100% cotton'), 'detalhes.1': trad(linhas[1], 'Wash at 30 °C'), 'detalhes.2': trad(linhas[2], 'Made in Portugal', false) },
    fr: { 'detalhes.0': trad(linhas[0], '100 % coton'), 'detalhes.1': trad(linhas[1], 'Lavage à 30 °C'), 'detalhes.2': trad(linhas[2], 'Fabriqué au Portugal') },
  };
  const antes = { nome: 'Body', detalhes: linhas, i18n };
  const plano = R.planoDasTraducoes('produto', antes, { ...structuredClone(antes), detalhes: linhas.slice(1) }, { manter: GLOSSARIO.manter });
  assert.deepEqual(plano.pedidos, []);
  assert.equal(plano.i18n.en['detalhes.0'].t, 'Wash at 30 °C', 'a antiga tradução da linha 1');
  assert.deepEqual(plano.i18n.en, { 'detalhes.0': i18n.en['detalhes.1'], 'detalhes.1': i18n.en['detalhes.2'] }, 'a editada vai com a linha, editada; a da linha que saiu sai');
  assert.deepEqual(plano.i18n.fr, { 'detalhes.0': i18n.fr['detalhes.1'], 'detalhes.1': i18n.fr['detalhes.2'] });
  assert.deepEqual(plano.unidades.map((x) => [x.chave, x.pt, x.en.estado]), [['detalhes.0', linhas[1], 'automatica'], ['detalhes.1', linhas[2], 'editada']]);
  // repetir uma linha, ou trocar duas, também não vai à IA
  const repetida = R.planoDasTraducoes('produto', antes, { ...structuredClone(antes), detalhes: [...linhas, linhas[0]] }, { manter: GLOSSARIO.manter });
  assert.deepEqual([repetida.pedidos, repetida.i18n.fr['detalhes.3']], [[], i18n.fr['detalhes.0']]);
  const trocadas = R.planoDasTraducoes('produto', antes, { ...structuredClone(antes), detalhes: [linhas[1], linhas[0], linhas[2]] }, { manter: GLOSSARIO.manter });
  assert.deepEqual([trocadas.pedidos, trocadas.i18n.en['detalhes.0'].t, trocadas.i18n.en['detalhes.1'].t], [[], 'Wash at 30 °C', '100% cotton']);
  // só passa entre chaves do mesmo modo: a tradução da frase estampada «Mamã» (o significado) não serve ao valor estampado «Mamã»
  const mamae = { nome: 'Body', frase: 'Mamã', opcoes: [{ nome: 'Para quem é?', estampado: true, valores: [{ nome: 'Mamã' }, { nome: 'Papá' }] }], i18n: { en: { frase: trad('Mamã', 'Mum') } } };
  const outroModo = R.planoDasTraducoes('produto', mamae, mamae, { manter: GLOSSARIO.manter });
  assert.deepEqual([outroModo.i18n.en, outroModo.pedidos.filter((p) => p.lingua === 'en').map((p) => p.chave)], [{ frase: trad('Mamã', 'Mum') }, ['opcoes.Para quem é?', 'opcoes.Para quem é?.Mamã', 'opcoes.Para quem é?.Papá']]);
});
await teste('traduções: o plano — mudar o nome de um valor: a editada passa a desatualizada; a automática pede outra', () => {
  const k = (v) => `opcoes.Para quem é?.${v}`;
  const grupo = (mae, pai) => [{ nome: 'Para quem é?', estampado: true, valores: [{ nome: mae }, { nome: pai }] }];
  const i18n = Object.fromEntries(['en', 'fr'].map((l) => [l, { 'opcoes.Para quem é?': trad('Para quem é?', `Para quem é? (${l})`), [k('Mamã')]: trad('Mamã', `Mamã (Mum, ${l})`, false), [k('Papá')]: trad('Papá', `Papá (Dad, ${l})`) }]));
  const antes = { nome: 'Body', opcoes: grupo('Mamã', 'Papá'), i18n };
  const plano = R.planoDasTraducoes('produto', antes, { ...structuredClone(antes), opcoes: grupo('Mãe', 'Pai') }, { manter: GLOSSARIO.manter });
  assert.deepEqual(plano.pedidos, ['en', 'fr'].map((lingua) => ({ lingua, chave: k('Pai'), pt: 'Pai', modo: 'estampado', max: 140 })));
  assert.deepEqual(plano.i18n.en, { 'opcoes.Para quem é?': i18n.en['opcoes.Para quem é?'], [k('Mãe')]: i18n.en[k('Mamã')] }, 'a da dona não se perde (com o hash do nome antigo); as chaves dos nomes antigos saem');
  assert.deepEqual(plano.desatualizadas, ['en', 'fr'].map((lingua) => ({ lingua, chave: k('Mãe'), pt: 'Mãe', t: `Mamã (Mum, ${lingua})` })));
  assert.deepEqual(plano.unidades.map((x) => [x.chave, x.en.estado, x.fr.estado]), [['opcoes.Para quem é?', 'automatica', 'automatica'], [k('Mãe'), 'desatualizada', 'desatualizada'], [k('Pai'), 'por-traduzir', 'por-traduzir']]);
  // o mesmo num tamanho do catálogo; numa cor da paleta não (vale só para os nomes das escolhas, dos valores e dos tamanhos)
  const catAntes = { ...lerEnsaio('catalogo.json'), i18n: { en: { 'tamanhos.babygrow.0 meses': trad('0 meses', 'Newborn', false), 'cores.Rosa': trad('Rosa', 'Pink', false) } } };
  const catDepois = structuredClone(catAntes);
  catDepois.tamanhos.babygrow.valores[0] = 'Recém-nascido';
  catDepois.cores = Object.fromEntries(Object.entries(catDepois.cores).map(([nome, hex]) => [nome === 'Rosa' ? 'Rosa claro' : nome, hex]));
  const pc = R.planoDasTraducoes('catalogo', catAntes, catDepois, { manter: GLOSSARIO.manter });
  assert.deepEqual(pc.i18n.en, { 'tamanhos.babygrow.Recém-nascido': trad('0 meses', 'Newborn', false) });
  assert.ok(pc.pedidos.some((p) => p.lingua === 'en' && p.chave === 'cores.Rosa claro'));
});
await teste('traduções: o plano — a memória dá a tradução de outro ficheiro, automática, sem pedir', () => {
  const chamadas = [];
  const conhecidas = { [`texto ${R.hashDoTexto('100% algodão')}`]: '100% cotton', [`estampado ${R.hashDoTexto('Mamã')}`]: 'Mamã (Mum)', [`frase ${R.hashDoTexto('Mamã')}`]: 'Mum' };
  const memoria = (lingua, modo, h) => { chamadas.push([lingua, modo, h]); return lingua === 'en' ? conhecidas[`${modo} ${h}`] ?? null : null; };
  const a = { nome: 'Body', frase: 'Mamã', detalhes: ['100% algodão'], opcoes: [{ nome: 'Para quem é?', estampado: true, valores: [{ nome: 'Mamã' }, { nome: 'Papá' }] }] };
  const plano = R.planoDasTraducoes('produto', null, a, { manter: GLOSSARIO.manter, memoria });
  assert.deepEqual(plano.i18n.en, { frase: trad('Mamã', 'Mum'), 'detalhes.0': trad('100% algodão', '100% cotton'), 'opcoes.Para quem é?.Mamã': trad('Mamã', 'Mamã (Mum)') },
    'a frase e o valor estampado com o mesmo português têm traduções diferentes: a memória recebe o modo');
  assert.deepEqual(plano.pedidos.filter((p) => p.lingua === 'en').map((p) => p.chave), ['opcoes.Para quem é?', 'opcoes.Para quem é?.Papá']);
  assert.deepEqual(plano.pedidos.filter((p) => p.lingua === 'fr').map((p) => p.chave), plano.unidades.map((x) => x.chave), 'sem memória em francês, pede tudo');
  assert.deepEqual(plano.unidades.find((x) => x.chave === 'detalhes.0').en, { estado: 'automatica', t: '100% cotton' });
  assert.ok(chamadas.some(([l, m, h]) => l === 'en' && m === 'estampado' && h === R.hashDoTexto('Mamã')));
  // uma memória que dá um texto vazio é como não dar
  assert.equal(R.planoDasTraducoes('produto', null, a, { manter: GLOSSARIO.manter, memoria: () => '  ' }).pedidos.length, 2 * plano.unidades.length);
});
await teste('traduções: o plano — as chaves que já não são texto saem, e as que ficam não mudam de lugar', () => {
  const a = { nome: 'Manta de malha', resumo: 'Macia e quente.', detalhes: ['Algodão'], personalizacao: { rotulo: 'Nome a bordar' } };
  const en = {
    'detalhes.0': trad('Algodão antigo', 'Old cotton'),    // automática de um português antigo: a memória dá a nova, no mesmo lugar
    'opcoes.Manga': trad('Manga', 'Sleeve'),               // a escolha saiu do produto: sai
    resumo: trad(a.resumo, 'Soft and warm.'),
    xpto: { t: 'x', h: R.hashDoTexto('x'), auto: true },   // nunca foi texto: sai
    nome: trad(a.nome, 'Knitted blanket'),
  };
  const memoria = (l, m, h) => (l !== 'en' ? null : h === R.hashDoTexto('Algodão') ? 'Cotton' : h === R.hashDoTexto('Nome a bordar') ? 'Name to embroider' : null);
  const plano = R.planoDasTraducoes('produto', { ...a, i18n: { en } }, { ...a, i18n: { en } }, { manter: GLOSSARIO.manter, memoria });
  assert.deepEqual(Object.keys(plano.i18n.en), ['detalhes.0', 'resumo', 'nome', 'personalizacao.rotulo'], 'as que ficam, no lugar delas; a nova, no fim');
  assert.deepEqual(plano.i18n.en['detalhes.0'], trad('Algodão', 'Cotton'));
  assert.deepEqual(Object.keys(plano.i18n), ['en', 'fr']);
  // um texto que passou a ser só um nome do glossário deixa de ser unidade: a tradução sai, e não se pede nada
  const body = R.planoDasTraducoes('produto', null, { nome: 'Body', i18n: { en: { nome: trad('Body', 'Body') }, fr: { nome: trad('Body', 'Body') } } }, { manter: GLOSSARIO.manter });
  assert.deepEqual([body.i18n, body.pedidos, body.unidades], [{ en: {}, fr: {} }, [], []]);
});
await teste('traduções: os problemas — forma, tamanho e invisíveis avisam; a desatualizada é lembrete; nenhum bloqueia nem esconde', () => {
  const doI18n = (ps) => ps.filter((p) => p.chave.includes(':i18n:'));
  const manta = produto('manta-remalhada');
  const a = { ...manta, i18n: {
    en: {
      nome: trad(manta.nome, 'x'.repeat(221)),                   // mais de 2 × 100 + 20
      resumo: trad(manta.resumo, 'Soft.\nWarm.'),                 // o resumo muda de linha, como o português: nada
      'detalhes.0': trad(manta.detalhes[0], '90 ×\n90 cm'),       // uma mudança de linha numa linha
      'opcoes.Manga': { t: 5 },                                   // uma chave que já não é texto: nada (o painel tira-a ao gravar)
    },
    fr: {
      nome: trad('Manta antiga', 'Couverture', false),            // editada, de outro português: lembrete
      resumo: trad('Um resumo antigo', 'Ancien'),                 // automática, de outro português: nada (o painel pede outra ao gravar)
      'detalhes.0': { t: '90 × 90 cm', h: 'abc', auto: true },   // o hash não tem 12 hexadecimais
    },
  } };
  const ps = doI18n(R.problemasDoArtigo(a, { nome: 'manta-remalhada.json', catalogo: cat }));
  assert.deepEqual(ps.map((p) => [p.chave, p.classe, p.campo, p.lembrete === true]), [
    ['artigo:manta-remalhada:i18n:en:nome:tamanho', 'avisa', 'nome', false],
    ['artigo:manta-remalhada:i18n:en:detalhes.0:controlo', 'avisa', 'detalhes.0', false],
    ['artigo:manta-remalhada:i18n:fr:nome:desatualizada', 'avisa', 'nome', true],
    ['artigo:manta-remalhada:i18n:fr:detalhes.0:forma', 'avisa', 'detalhes.0', false],
  ]);
  assert.deepEqual(ps.map((p) => p.mensagem), [
    'A tradução em inglês de «Manta remalhada» tem mais de 220 caracteres.',
    'A tradução em inglês de «90 × 90 cm» tem caracteres invisíveis (ex.: uma mudança de linha). Escreva-a outra vez.',
    'A tradução em francês de «Manta remalhada» foi escrita para outro português: veja se ainda está certa. Até lá, o site mostra o português.',
    'As traduções deste produto não estão gravadas como deve ser. Só o Renato as pode corrigir.',
  ]);
  // no resumo, só os outros invisíveis (como no português)
  const r = doI18n(R.problemasDoArtigo({ ...manta, i18n: { en: { resumo: trad(manta.resumo, 'Soft.\u0007') } } }, { nome: 'x' }));
  assert.deepEqual(r.map((p) => p.chave), ['artigo:x:i18n:en:resumo:controlo']);
  assert.match(r[0].mensagem, /^A tradução em inglês de «[^\n]+» tem caracteres invisíveis\. Escreva-a outra vez\.$/);
  // a forma: o i18n, uma língua, uma entrada sem auto (null é o mesmo que não ter)
  const chaves = (i18n) => doI18n(R.problemasDoArtigo({ ...manta, i18n }, { nome: 'x' })).map((p) => p.chave);
  assert.deepEqual(chaves([]), ['artigo:x:i18n:forma']);
  assert.deepEqual(chaves({ en: 'x', fr: {} }), ['artigo:x:i18n:en:forma']);
  assert.deepEqual(chaves({ en: { nome: { t: 'Blanket', h: R.hashDoTexto(manta.nome) } } }), ['artigo:x:i18n:en:nome:forma']);
  assert.deepEqual([chaves(null), chaves({ en: null, fr: { nome: null } })], [[], []]);
  // a loja, o catálogo e as fotografias: as chaves, o ecrã e o campo português
  const loja = lerEnsaio('loja.json');
  const pl = doI18n(R.problemasDaLoja({ ...loja, i18n: { en: { slogan: trad(loja.slogan, 'x'.repeat(261)), 'entrega.ilhas.nome': trad('Ilhas', 'Islands', false) } } }));
  assert.deepEqual(pl.map((p) => [p.chave, p.ecra, p.campo, p.lembrete === true]), [
    ['loja:i18n:en:slogan:tamanho', 'Dados da loja › A marca', 'slogan', false],
    ['loja:i18n:en:entrega.ilhas.nome:desatualizada', 'Dados da loja › Entregas e portes', 'entrega.zonas.1.nome', true],
  ]);
  const c = lerEnsaio('catalogo.json');
  const pc = doI18n(R.problemasDoCatalogo({ ...c, i18n: { fr: { 'seccoes.bebe.nome': trad('Bebé', 'Bébé\t') } } }));
  assert.deepEqual(pc.map((p) => [p.chave, p.ecra, p.campo]), [['catalogo:i18n:fr:seccoes.bebe.nome:controlo', 'Categorias › Menu', 'seccoes.0.nome']]);
  const fotos = lerEnsaio('fotos.json');
  const n1 = 'babygrow-com-nome-1';
  const pf = doI18n(R.problemasDasFotos({ ...fotos, [n1]: { ...fotos[n1], i18n: { en: { alt: trad('Outra descrição', 'White babygrow', false) } } } }));
  assert.deepEqual(pf.map((p) => [p.chave, p.ecra, p.campo, p.foto, p.lembrete === true]), [[`fotos:${n1}:i18n:en:alt:desatualizada`, `Fotografias › ${n1}`, 'alt', n1, true]]);
  // o problemas() passa ao catálogo as cores que os produtos escrevem: uma que só um produto usa também se confere
  const catComCor = { ...c, i18n: { en: { 'cores.Rosa Bebé': trad('Rosa Bebé', 'x'.repeat(81)) } } };
  assert.deepEqual(doI18n(R.problemasDoCatalogo(catComCor)), [], 'sem as cores dos produtos, não é um texto do catálogo');
  const dados = { loja, catalogo: catComCor, fotos, artigos: { 'manta-remalhada': { ...a, cores: [{ nome: 'Rosa Bebé' }] } } };
  const todos = R.problemas(dados);
  const cor = todos.find((p) => p.chave === 'catalogo:i18n:en:cores.Rosa Bebé:tamanho');
  assert.ok(cor && cor.ecra === 'Categorias › Cores' && cor.campo === undefined, JSON.stringify(cor));
  // nenhum bloqueia nem esconde: o produto continua no site, na pré-visualização e em produção
  assert.ok(doI18n(todos).length >= 5);
  assert.deepEqual(doI18n(todos).filter((p) => p.classe !== 'avisa' || p.efeito), []);
  assert.notEqual(R.neutralizar(dados, todos).artigos['manta-remalhada'].publicado, false);
  assert.notEqual(R.neutralizar(dados, R.problemas(dados, { producao: true })).artigos['manta-remalhada'].publicado, false);
});
await teste('traduções: o painel pode mudar o i18n do produto, da loja e do catálogo (mudancasBloqueadas)', () => {
  const i18n = { en: { nome: { t: 'Blanket', h: '0123456789ab', auto: true } } };
  const m = produto('manta-remalhada');
  assert.deepEqual(R.mudancasBloqueadas(m, { ...m, i18n }, 'artigo'), [], 'entra');
  assert.deepEqual(R.mudancasBloqueadas({ ...m, i18n }, { ...m, i18n: { en: {}, fr: {} } }, 'artigo'), [], 'muda');
  assert.deepEqual(R.mudancasBloqueadas({ ...m, i18n }, m, 'artigo'), [], 'sai');
  const loja = lerEnsaio('loja.json');
  assert.deepEqual(R.mudancasBloqueadas(loja, { ...loja, i18n }, 'loja'), []);
  assert.deepEqual(R.mudancasBloqueadas({ ...loja, i18n }, { ...loja, i18n: { fr: {} } }, 'loja'), []);
  const c = lerEnsaio('catalogo.json');
  assert.deepEqual(R.mudancasBloqueadas(c, { ...c, i18n }, 'catalogo'), []);
  assert.deepEqual(R.mudancasBloqueadas({ ...c, i18n }, { ...c, i18n: { en: {} } }, 'catalogo'), []);
  // o resto continua fechado
  assert.deepEqual(R.mudancasBloqueadas(m, { ...m, i18n, segredo: 1 }, 'artigo').map((x) => x.caminho), ['segredo']);
  assert.deepEqual(R.mudancasBloqueadas(loja, { ...loja, i18n, segredo: 1 }, 'loja').map((x) => x.caminho), ['segredo']);
  assert.deepEqual(R.mudancasBloqueadas(c, { ...c, i18n, segredo: 1 }, 'catalogo').map((x) => x.caminho), ['segredo']);
});
await teste('línguas: os dicionários guardam os nomes do glossário, os marcadores e a tipografia francesa', async () => {
  // a verificação apanha cada defeito (senão não provava nada enquanto os dicionários estão vazios)...
  assert.equal(problemasDoDicionario('en', { 'Body com nome': 'Bodysuit with name' }).length, 1);
  assert.equal(problemasDoDicionario('en', { 'Olá {nome}': 'Hi' }).length, 1);
  assert.equal(problemasDoDicionario('fr', { 'Obrigado!': 'Merci !' }).length, 1);
  assert.deepEqual(problemasDoDicionario('fr', { 'Obrigado!': 'Merci !', 'Body com nome': 'Body avec prénom' }), []);
  // ...e os dicionários verdadeiros não têm nenhum
  const EN = (await import('../src/i18n/en.mjs')).default, FR = (await import('../src/i18n/fr.mjs')).default;
  assert.deepEqual(problemasDoDicionario('en', EN), []);
  assert.deepEqual(problemasDoDicionario('fr', FR), []);
});
await teste('línguas: cada frase das páginas (paginas.mjs, layout.mjs, textos.mjs e as legais) tem tradução em inglês e em francês, sem HTML', async () => {
  const EN = (await import('../src/i18n/en.mjs')).default, FR = (await import('../src/i18n/fr.mjs')).default;
  const { SOBRE_NOS } = await import('../src/layout.mjs');
  const { BOTAO_ENCOMENDA } = await import('../legal-comum/index.mjs');
  // as frases do código: o texto de cada L.t('…') (no layout, t('…'))
  const fonte = ['src/paginas.mjs', 'src/layout.mjs', 'src/seo.mjs', 'src/textos.mjs', 'src/legal/dados.mjs', 'src/legal/en.mjs', 'src/legal/fr.mjs'].map((f) => fs.readFileSync(path.join(RAIZ, f), 'utf8')).join('\n');
  const frases = new Set([...fonte.matchAll(/\b(?:L\.)?t\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\(.)/g, '$1')));
  assert.ok(frases.size > 100, `só ${frases.size} frases no código`);
  // as do site.js (T('…'), algumas entram na página por innerHTML): as mesmas regras
  const doSite = [...fs.readFileSync(path.join(RAIZ, 'assets/js/site.js'), 'utf8').matchAll(/\bT\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\(.)/g, '$1'));
  assert.ok(doSite.length > 30, `só ${doSite.length} frases no site.js`);
  for (const f of doSite) frases.add(f);
  // e as que chegam por uma variável: o «Sobre Nós», a «Língua da frase», o botão da encomenda (legal-comum), o
  // «Cartão» dos meios de pagamento e os países da União Europeia
  for (const f of [SOBRE_NOS.nome, ...SOBRE_NOS.itens.map((i) => i.nome), R.GRUPO_LINGUA_DA_FRASE, BOTAO_ENCOMENDA, 'Cartão', ...R.PAISES_UE]) frases.add(f);
  for (const [l, d] of [['en', EN], ['fr', FR]]) {
    assert.deepEqual([...frases].filter((f) => typeof d[f] !== 'string' || !d[f].trim()), [], `${l}: sem tradução`);
    // vão para o HTML tal como estão: sem etiquetas, «&» nem aspas (as ligações entram pelos {marcadores})
    assert.deepEqual([...frases].filter((f) => /[<>&"]/.test(d[f] || '')), [], `${l}: com HTML`);
  }
});

await teste('línguas: a meta description e a og:description das páginas noindex (carrinho, finalizar, obrigado, procurar, 404) vão na língua da página', async () => {
  repor();
  const r = construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']);
  assert.equal(r.status, 0, r.stderr);
  const descricoes = (h) => [h.match(/<meta name="description" content="([^"]*)"/)[1], h.match(/<meta property="og:description" content="([^"]*)"/)[1]];
  for (const rel of ['carrinho/index.html', 'finalizar/index.html', 'obrigado/index.html', 'procurar/index.html', '404.html']) {
    const [dpt, opt] = descricoes(pagina(rel));
    assert.equal(dpt, opt, rel);
    for (const l of ['en', 'fr']) {
      const [d, o] = descricoes(pagina(`${l}/${rel}`));
      assert.notEqual(d, dpt, `${l}/${rel}: a meta description ficou em português`);
      assert.equal(o, d, `${l}/${rel}: a og:description`);
    }
  }
  assert.deepEqual(descricoes(pagina('en/carrinho/index.html')), ['Your cart at Franja Kids.', 'Your cart at Franja Kids.']);
  assert.equal(descricoes(pagina('fr/404.html'))[0], 'Cette page n’existe pas.');
  repor();
});
await teste('línguas: acertos do inglês e do francês nos dicionários (Delivery para os portes, frases claras, «alerte» no stock)', async () => {
  const EN = (await import('../src/i18n/en.mjs')).default, FR = (await import('../src/i18n/fr.mjs')).default;
  assert.equal(EN['Escreve o texto para personalizarmos.'], 'Type the text you’d like us to use.');
  assert.equal(EN['Usa no máximo {max} caracteres.'], 'Use no more than {max} characters.');
  assert.equal(EN['Escreve o teu nome.'], 'Please enter your name.');
  assert.equal(EN['Portes de envio'], 'Delivery');
  assert.deepEqual(Object.entries(EN).filter(([, t]) => /\bpostage\b/i.test(t)), [], 'os portes dizem-se «Delivery» em todo o lado');
  assert.deepEqual(Object.entries(FR).filter(([, t]) => /avertissement/i.test(t)), [], 'o aviso de stock é «alerte», não «avertissement»');
  assert.match(FR['Este aviso só se manda uma vez: o teu pedido já foi apagado.'], /^Cette alerte n’est envoyée/);
});

/* O AVISO DO TOPO. O 1.º (o Samuel a 5 dez 2026) era o do Natal: encomendas até 13 dez, depois pelo WhatsApp ou o
   Instagram. O 2.º (o Samuel a 19 dez 2026): «colocar no site um aviso que todas as encomendas efectuadas a partir de
   hoje só serão expedidas a partir do dia 04 de Janeiro… Uma cena do género do print» (o print: a janela da devir.pt,
   uma caixa ao meio com o logótipo, o aviso, as Boas Festas e um X). A faixa fica por cima do topo em todas as páginas;
   a janela abre à entrada, uma vez por separador. Acabam sozinhas à meia-noite de 4 jan 2027 em Lisboa (UTC no
   inverno). */
const FIM_DO_AVISO = Date.parse('2027-01-04T00:00:00Z');
await teste('aviso do topo (envios em pausa, 19 dez 2026): a faixa e a janela nas três línguas, e nada a partir de 4 jan', async () => {
  const { avisoDoTopo, AVISO_ATE } = await import('../src/layout.mjs');
  const { criarContextoDeLingua } = await import('../src/i18n/contexto.mjs');
  assert.equal(AVISO_ATE, FIM_DO_AVISO);
  const loja = lerEnsaio('loja.json');
  const aviso = (l, agora = FIM_DO_AVISO - 1) => avisoDoTopo(criarContextoDeLingua(l), loja, agora);
  const TEXTOS = {
    pt: { aviso: 'Aviso', frase: 'As encomendas feitas a partir de 19 de dezembro só são enviadas a partir de 4 de janeiro.', titulo: 'Envios em pausa', festas: 'Boas Festas e um Feliz Ano Novo!', fechar: 'Fechar', continuar: 'Continuar a ver' },
    en: { aviso: 'Notice', frase: 'Orders placed from 19 December will only be shipped from 4 January.', titulo: 'Shipping paused', festas: 'Happy holidays and a happy New Year!', fechar: 'Close', continuar: 'Keep browsing' },
    fr: { aviso: 'Avis', frase: 'Les commandes passées à partir du 19 décembre ne seront expédiées qu’à partir du 4 janvier.', titulo: 'Envois en pause', festas: 'Joyeuses fêtes et bonne année !', fechar: 'Fermer', continuar: 'Continuer vos achats' },
  };
  for (const [l, x] of Object.entries(TEXTOS)) {
    const h = aviso(l);
    // a faixa por cima do topo
    assert.ok(h.startsWith(`<div class="aviso-topo" role="region" aria-label="${x.aviso}"><p class="contentor">${x.frase}</p></div>\n`), `${l}: ${h}`);
    // a janela: o título e a frase dão-lhe o nome e a descrição; o X e o botão fecham-na (o data-fechar dos diálogos)
    const j = h.match(/<dialog class="caixa aviso-janela"[^]*?<\/dialog>/)?.[0];
    assert.ok(j, `${l}: a janela`);
    assert.ok(j.startsWith('<dialog class="caixa aviso-janela" id="aviso-janela" aria-labelledby="aviso-janela-titulo" aria-describedby="aviso-janela-texto" data-aviso-janela>'), j);
    assert.ok(j.includes(`<button class="redondo aviso-janela__fechar" type="button" data-fechar aria-label="${x.fechar}">`), j);
    assert.match(j, /<picture class="logotipo aviso-janela__logo">/);
    assert.ok(j.includes(`<h2 id="aviso-janela-titulo">${x.titulo}</h2>`), j);
    assert.ok(j.includes(`<p id="aviso-janela-texto">${x.frase}</p>`), j);
    assert.ok(j.includes(`<p>${x.festas}</p>`), j);
    assert.ok(j.includes(`<button class="botao botao--cheio" type="button" data-fechar autofocus>${x.continuar}</button>`), j);
    // o do Natal saiu
    assert.doesNotMatch(h, /13 de dezembro|13 December|13 décembre|wa\.me|ig\.me/);
    // o site só se constrói quando alguém publica: uma página feita antes do fim e aberta depois tira a faixa e a janela
    // logo (o script em linha a seguir a elas, antes do primeiro desenho)
    assert.ok(h.endsWith(`</dialog>\n<script>if(Date.now()>=${FIM_DO_AVISO}){const s=document.currentScript;s.previousElementSibling.remove();s.previousElementSibling.remove()}</script>\n`), h);
  }
  // a partir da meia-noite de 4 jan em Lisboa, nada
  assert.equal(aviso('pt', FIM_DO_AVISO), '');
  assert.equal(aviso('fr', FIM_DO_AVISO + 86400000), '');
});

console.log('construções');
teste('pré-visualização: constrói, noindex em todas as páginas (o robots.txt deixa lê-lo), sem lixo nas páginas', () => {
  repor();
  const r = construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']);
  assert.equal(r.status, 0, r.stderr);
  // o robots.txt não fecha nada: um «Disallow» escondia o noindex ao Google
  assert.equal(fs.readFileSync(path.join(SAIDA, 'robots.txt'), 'utf8'), 'User-agent: *\nAllow: /\n');
  // a posse do site no Google e no Bing, na página inicial (tirá-las desvalida as propriedades)
  assert.match(pagina('index.html'), /<meta name="google-site-verification" content="jw1EH9YxON3Q3i3G1Ode_bT4Dt04dntD07s0Kyf06yo">/);
  assert.match(pagina('index.html'), /<meta name="msvalidate\.01" content="DE1BA388910A8DC62D873CAEEF7B2BB8">/);
  assert.match(pagina('BingSiteAuth.xml'), /<users>\s*<user>DE1BA388910A8DC62D873CAEEF7B2BB8<\/user>\s*<\/users>/);
  for (const [f, h] of paginas()) {
    assert.match(h, /name="robots" content="noindex/, f);
    assert.doesNotMatch(h, /undefined|NaN|\[object Object\]/, f);
    assert.deepEqual(conferirAssinatura(h), [], f);
    // a passagem entre páginas: o opt-in em linha e ANTES da primeira folha (numa folha, o Chrome abortava-a às vezes)
    const optIn = h.indexOf('@view-transition { navigation: auto; }');
    assert.ok(optIn > -1 && optIn < h.indexOf('rel="stylesheet"'), `${f}: o @view-transition em linha antes das folhas`);
  }
});
teste('pré-visualização: o aviso do topo (a faixa e a janela) em todas as páginas, nas três línguas, logo a seguir ao «Saltar» e antes do topo (até 4 jan)', () => {
  for (const [f, h] of paginas()) {
    const i = h.indexOf('<div class="aviso-topo"');
    const j = h.indexOf('<dialog class="caixa aviso-janela"');
    if (Date.now() >= FIM_DO_AVISO) { assert.equal(i, -1, f); assert.equal(j, -1, f); continue; }
    assert.ok(i > h.indexOf('<a class="saltar"') && i < j && j < h.indexOf('<header class="topo">'), f);
    assert.equal(h.split('data-aviso-janela').length, 2, `${f}: uma janela só`);
  }
});
teste('pré-visualização: cada imagem e ligação a recursos que as páginas pedem existe no _site', () => {
  for (const [f, h] of paginas()) {
    for (const [, u] of h.matchAll(/(?:src|href)="(\/franjakids\/assets\/[^"?]+)/g)) assert.ok(fs.existsSync(path.join(SAIDA, u.slice('/franjakids'.length))), `${f}: ${u}`);
    for (const [, set] of h.matchAll(/srcset="([^"]+)"/g)) for (const parte of set.split(',')) { const u = parte.trim().split(' ')[0]; assert.ok(fs.existsSync(path.join(SAIDA, u.slice('/franjakids'.length))), `${f}: ${u}`); }
  }
});
teste('pré-visualização: o catálogo publicado tem as zonas, o modo e só os produtos que se compram', () => {
  const c = JSON.parse(pagina('assets/catalogo.json'));
  assert.equal(c.v, 3);
  assert.equal(c.modo, 'encomenda');
  assert.deepEqual(c.zonas.map((z) => z.id), R.ZONAS);
  assert.deepEqual(Object.keys(c.produtos).sort(), ['babygrow-com-nome', 'body-dad-mini', 'box-franja', 'manta-remalhada']);
  const bg = c.produtos['babygrow-com-nome'];
  assert.deepEqual(bg.tamanhos, ['0 meses', '1 mês', '3 meses']);
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Azul', personalizar: true, texto: 'Asher' }).unidade_cents, 1990);
  assert.ok(fs.existsSync(path.join(SAIDA, bg.foto.slice('/franjakids'.length))));
});
teste('pré-visualização: a ficha com escolhas, a sem preço pede por mensagem, o finalizar em modo encomenda', () => {
  const bg = pagina('produtos/babygrow-com-nome/index.html');
  assert.match(bg, /data-campo="tamanho"/);
  assert.match(bg, /data-campo="cor"/);
  assert.match(bg, /data-personalizar data-suplemento="3"/);
  assert.match(bg, /desde 16,90 €|16,90 €/);
  const sem = pagina('produtos/body-preparem-o-colinho/index.html');
  assert.match(sem, /Preço por confirmar/);
  assert.match(sem, /Pedir por mensagem/);
  assert.doesNotMatch(sem, /Adicionar ao carrinho/);
  const fin = pagina('finalizar/index.html');
  assert.match(fin, />Enviar encomenda</);
  assert.match(fin, /value="ilhas"/);
  // sem o Worker das encomendas no ar, o finalizar acaba no aviso «Quase a abrir»
  assert.match(fin, /id="pre-visualizacao"/);
  assert.match(pagina('index.html'), /data-api=""/);
  assert.ok(fs.existsSync(path.join(SAIDA, 'obrigado/index.html')));
  assert.match(pagina('termos/index.html'), /\[por confirmar: NIF\]/);
});

teste('amostraDaCor: a bolinha da cor sem ligar a maiúsculas («Rosa bebé» na paleta como «Rosa Bebé», 30 nov 2026)', () => {
  const paleta = { 'Rosa Bebé': '#F4C2C2', 'Branco e Rosa': '#FFF0F3', Rosa: '#E8A0B0', rosa: '#000000' };
  assert.equal(R.amostraDaCor(paleta, 'Rosa bebé'), '#F4C2C2');
  assert.equal(R.amostraDaCor(paleta, ' Branco e rosa '), '#FFF0F3');
  assert.equal(R.amostraDaCor(paleta, 'rosa'), '#000000', 'o nome exacto ganha');
  for (const n of ['Verde', '', undefined]) assert.equal(R.amostraDaCor(paleta, n), undefined, String(n));
  assert.equal(R.amostraDaCor(null, 'Rosa'), undefined);
  /* E na loja de hoje: nenhuma cor de um produto fica sem amostra por causa das maiúsculas. */
  const ler = (c) => fs.readFileSync(path.join(RAIZ, c), 'utf8');
  const cat = R.catalogoDe(ler('content/catalogo.json'));
  for (const f of fs.readdirSync(path.join(RAIZ, 'content/produtos')).filter((x) => x.endsWith('.json'))) {
    const a = JSON.parse(ler(`content/produtos/${f}`));
    for (const c of Array.isArray(a.cores) ? a.cores : []) {
      const k = Object.keys(cat.cores).find((x) => x.toLocaleLowerCase('pt-PT') === String(c.nome).trim().toLocaleLowerCase('pt-PT'));
      if (k) assert.ok(R.amostraDaCor(cat.cores, c.nome), `${f}: ${c.nome}`);
    }
  }
});

teste('rotuloDizOpcional: o «(opcional)» que a loja já escreveu no rótulo não se repete (23 nov 2026)', () => {
  for (const r of ['Pedido dos manos (opcional)', 'Pedido Personalizado (Opcional)', 'Opcional: o nome', 'Nome, opcional']) assert.ok(R.rotuloDizOpcional(r), r);
  for (const r of ['Nome do bebé', 'Escreve opcionalmente o nome', '', undefined]) assert.ok(!R.rotuloDizOpcional(r), String(r));
});
teste('pré-visualização: só se promete nos pedidos à medida (21 nov 2026); a pista lembra que fica como se escreve', () => {
  const bg = pagina('produtos/babygrow-com-nome/index.html');
  assert.match(bg, /id="texto-pista">[^<]*Fica exatamente como escreves\.<\/p>/);
  assert.doesNotMatch(bg, /pré-visualiza/);
  for (const pg of ['sobre/index.html', 'trocas-e-devolucoes/index.html']) assert.doesNotMatch(pagina(pg), /pré-visualiza/, pg);
  assert.match(pagina('como-personalizar/index.html'), /Tens outra ideia\?[\s\S]*mandamos-te a pré-visualização antes de produzir/);
  assert.match(pagina('termos/index.html'), /Nos pedidos à medida, combinados por mensagem, enviamos a pré-visualização/);
});
teste('pré-visualização: secções e categorias com produtos são páginas, ligadas pelas pastilhas; as vazias não existem', () => {
  const B = '/franjakids';
  for (const c of ['personalizados', 'personalizados/bodies', 'personalizados/babygrows', 'bebe', 'bebe/bodies-e-babygrows', 'bebe/mantas-e-cobertores', 'presentes', 'presentes/papas', 'presentes/anunciar-gravidez', 'presentes/caixas-presente', 'colecoes', 'colecoes/dia-do-pai']) assert.ok(fs.existsSync(path.join(SAIDA, c, 'index.html')), c);
  // sem produtos: nem página nem entrada no menu (e as antigas, das linhas e das ocasiões, já não existem)
  for (const c of ['crianca-e-familia', 'promocoes', 'personalizados/gorros', 'presentes/irmaos', 'bebe/babygrows', 'presentes/box-franja', 'ocasioes']) assert.ok(!fs.existsSync(path.join(SAIDA, c)), c);
  const l = pagina('personalizados/index.html');
  assert.match(l, new RegExp(`<a class="pastilha" href="${B}/personalizados/" aria-current="page">Tudo</a>`));
  assert.match(l, new RegExp(`<a class="pastilha" href="${B}/personalizados/bodies/">Bodies</a>`));
  assert.doesNotMatch(l, /gorros\//);
  const b = pagina('personalizados/bodies/index.html');
  assert.match(b, /href="\/franjakids\/personalizados\/bodies\/" aria-current="page">Bodies</);
  assert.match(b, /<h1 id="t-linha">Bodies<\/h1>/);
  assert.match(b, new RegExp(`<ol class="migalhas"><li><a href="${B}/">Início</a></li><li><a href="${B}/personalizados/">Personalizados</a></li><li aria-current="page">Bodies</li></ol>`));
  assert.equal((b.match(/<a class="cartao"/g) || []).length, 2);
  // um produto aparece em todas as suas categorias: a secção junta-os sem repetir (o body e a Box Franja)
  assert.equal((pagina('presentes/anunciar-gravidez/index.html').match(/<a class="cartao"/g) || []).length, 2);
  assert.equal((pagina('presentes/index.html').match(/<a class="cartao"/g) || []).length, 3);
  // a ficha aponta para a 1.ª categoria do produto, e nenhuma página tem um filtro com «?»
  assert.match(pagina('produtos/body-dad-mini/index.html'), new RegExp(`<ol class="migalhas"><li><a href="${B}/">Início</a></li><li><a href="${B}/personalizados/">Personalizados</a></li><li><a href="${B}/personalizados/bodies/">Bodies</a></li></ol>`));
  assert.match(pagina('produtos/body-dad-mini/index.html'), /<p class="ficha__etiqueta">Bodies · Personalizável<\/p>/);
  for (const [f, h] of paginas()) assert.doesNotMatch(h, /\?(categoria|ocasiao)=/, f);
});
teste('pré-visualização: o menu (as secções com produtos e o «Sobre Nós»), as listas que abrem, e o rodapé', () => {
  const h = pagina('presentes/papas/index.html');
  const menu = h.match(/<ul class="contentor menu" data-menu-principal>([\s\S]*?)<\/ul><\/nav>/)[1];
  assert.deepEqual([...menu.matchAll(/class="menu__ligacao" href="[^"]+"[^>]*>([^<]+)</g)].map((m) => m[1]), ['Bebé', 'Personalizados', 'Presentes', 'Coleções', 'Sobre Nós']);
  // a secção da página está marcada, e a categoria dentro da lista dela também
  assert.match(menu, /class="menu__ligacao" href="\/franjakids\/presentes\/" aria-current="page">Presentes</);
  assert.match(menu, /<a href="\/franjakids\/presentes\/papas\/" aria-current="page">Presentes para papás<\/a>/);
  assert.match(menu, /<li class="menu__tudo"><a href="\/franjakids\/presentes\/">Tudo em Presentes<\/a><\/li>/);
  assert.match(menu, /<button class="menu__abrir" type="button" aria-expanded="false" aria-controls="sub-2">/);
  for (const [t, c] of [['A nossa história', 'sobre'], ['Como funciona', 'como-funciona'], ['Como personalizar', 'como-personalizar'], ['Envios e prazos', 'envios'], ['Perguntas frequentes', 'perguntas-frequentes'], ['Contactos', 'contactos']]) {
    assert.ok(menu.includes(`<a href="/franjakids/${c}/">${t}</a>`), t);
    assert.ok(fs.existsSync(path.join(SAIDA, c, 'index.html')), c);
  }
  // no telemóvel, as secções abrem as suas categorias (a da página onde se está, já aberta)
  assert.match(h, /<li><details open><summary>Presentes/);
  assert.match(h, /<li><details><summary>Bebé/);
  // o rodapé: as secções na «Loja», e as «Informações legais» na «Ajuda»
  const rod = h.match(/<footer class="rodape">([\s\S]*?)<\/footer>/)[1];
  assert.deepEqual([...rod.match(/aria-labelledby="rodape-loja">[\s\S]*?<\/ul>/)[0].matchAll(/>([^<>]+)<\/a>/g)].map((m) => m[1]), ['Bebé', 'Personalizados', 'Presentes', 'Coleções', 'Procurar']);
  assert.deepEqual([...rod.match(/aria-labelledby="rodape-ajuda">[\s\S]*?<\/ul>/)[0].matchAll(/>([^<>]+)<\/a>/g)].map((m) => m[1]), ['Como funciona', 'Envios e prazos', 'Trocas e devoluções', 'Contactos', 'Informações legais']);
});
teste('línguas: cada página existe em /en/ e /fr/, com o lang, o canónico e os hreflang recíprocos', () => {
  for (const [rel, lang, pref] of [['index.html', 'pt-PT', ''], ['en/index.html', 'en', '/en'], ['fr/index.html', 'fr', '/fr']]) {
    const h = pagina(rel);
    assert.match(h, new RegExp(`<html lang="${lang}">`));
    assert.match(h, new RegExp(`<body[^>]* data-lingua="${pref ? pref.slice(1) : 'pt'}"`));
    assert.match(h, new RegExp(`<link rel="canonical" href="https://renatovalente5.github.io/franjakids${pref}/">`));
    assert.match(h, new RegExp(`<meta property="og:locale" content="${{ '': 'pt_PT', '/en': 'en_GB', '/fr': 'fr_FR' }[pref]}">`));
    for (const [hl, p] of [['pt-PT', ''], ['en', '/en'], ['fr', '/fr'], ['x-default', '']]) assert.match(h, new RegExp(`<link rel="alternate" hreflang="${hl}" href="https://renatovalente5.github.io/franjakids${p}/">`));
  }
  assert.ok(fs.existsSync(path.join(SAIDA, 'en/produtos/babygrow-com-nome/index.html')));
  assert.ok(fs.existsSync(path.join(SAIDA, 'fr/carrinho/index.html')));
});
teste('línguas: o seletor do topo é um «EN ⌄» (<details>) com as três línguas, cada uma com a mesma página nessa língua', () => {
  const nav = (f) => pagina(f).match(/<nav class="linguas"[\s\S]*?<\/nav>/)[0];
  const semIcones = (s) => s.replace(/<svg[\s\S]*?<\/svg>/g, '');
  const sumario = (h) => h.match(/<summary>([\s\S]*?)<\/summary>/)[1];
  const en = nav('en/produtos/babygrow-com-nome/index.html');
  assert.match(en, /^<nav class="linguas" aria-label="Language"><details>/);
  // o botão: o globo à frente, a língua da página à vista e, para o leitor de ecrã, o que ele é (na língua da página)
  assert.match(sumario(en), /^<svg[^>]*>[\s\S]*?<\/svg><span class="so-leitor">/);
  assert.equal(semIcones(sumario(en)), '<span class="so-leitor">Language: </span>EN');
  assert.equal(semIcones(sumario(nav('produtos/babygrow-com-nome/index.html'))), '<span class="so-leitor">Língua: </span>PT');
  assert.equal(semIcones(sumario(nav('fr/produtos/babygrow-com-nome/index.html'))), '<span class="so-leitor">Langue : </span>FR');
  // a lista: cada língua com o seu nome nela própria (sem tradução automática), a mesma página; a da página marcada e com o «certo»
  assert.match(en, /<ul class="linguas__lista" translate="no">/);
  const ligacoes = [...en.matchAll(/<a ([^>]*)>([\s\S]*?)<\/a>/g)].map(([, a, t]) => [a, semIcones(t)]);
  assert.deepEqual(ligacoes, [
    ['href="/franjakids/produtos/babygrow-com-nome/" hreflang="pt-PT" lang="pt-PT"', 'Português'],
    ['href="/franjakids/en/produtos/babygrow-com-nome/" aria-current="true" hreflang="en" lang="en"', 'English'],
    ['href="/franjakids/fr/produtos/babygrow-com-nome/" hreflang="fr" lang="fr"', 'Français'],
  ]);
  assert.match(en, /aria-current="true"[^>]*>English<svg/);
  assert.doesNotMatch(en.replace(/<summary>[\s\S]*?<\/summary>/, ''), />(Português|Français)<svg/);
});
teste('línguas: numa página em inglês, as ligações para as páginas do site ficam em inglês (menos as do seletor das línguas)', () => {
  for (const lingua of ['en', 'fr']) {
    for (const [f, h] of paginas().filter(([f]) => f.startsWith(lingua + '/'))) {
      const corpo = h.slice(h.indexOf('<body')).replace(/<nav class="linguas"[\s\S]*?<\/nav>/, '');
      const fora = [...corpo.matchAll(/href="(\/franjakids\/[^"#?]*)"/g)].map((m) => m[1])
        .filter((u) => !/^\/franjakids\/(assets|media)\//.test(u) && !u.startsWith(`/franjakids/${lingua}/`));
      assert.deepEqual(fora, [], f);
    }
  }
});
teste('línguas: o menu e o rodapé de en/index.html têm os nomes em inglês e em francês', () => {
  const h = pagina('en/index.html');
  const menu = h.match(/<ul class="contentor menu" data-menu-principal>([\s\S]*?)<\/ul><\/nav>/)[1];
  assert.equal([...menu.matchAll(/class="menu__ligacao" href="[^"]+"[^>]*>([^<]+)</g)].at(-1)[1], 'About Us');
  for (const [t, c] of [['Our story', 'sobre'], ['How it works', 'como-funciona'], ['How to personalise', 'como-personalizar'], ['Shipping and delivery times', 'envios'], ['Frequently asked questions', 'perguntas-frequentes'], ['Contact', 'contactos']]) {
    assert.ok(menu.includes(`<a href="/franjakids/en/${c}/">${t}</a>`), t);
  }
  const rod = h.match(/<footer class="rodape">([\s\S]*?)<\/footer>/)[1];
  assert.deepEqual([...rod.match(/aria-labelledby="rodape-ajuda">[\s\S]*?<\/ul>/)[0].matchAll(/>([^<>]+)<\/a>/g)].map((m) => m[1]), ['How it works', 'Shipping and delivery times', 'Exchanges and returns', 'Contact', 'Legal information']);
  assert.match(rod, /<h2 id="rodape-ajuda">Help<\/h2>/);
  const fr = pagina('fr/index.html');
  assert.match(fr, /<a href="\/franjakids\/fr\/envios\/">Livraison et délais<\/a>/);
});
teste('pré-visualização: a página inicial — «Para quem é?», a montra das secções, o «Como funciona» e «A nossa história»', () => {
  const h = pagina('index.html');
  // «Para quem é?»: as categorias dos Presentes com fotografia e produtos, com o nome curto
  assert.deepEqual([...h.matchAll(/<span class="ocasioes__nome(?: ocasioes__nome--(?:muito-)?longo)?">([^<]+)<\/span>/g)].map((m) => m[1]), ['Anunciar uma gravidez', 'Papás']);
  assert.match(h, /<a class="ocasioes__cartao ocasioes__cartao--verde ocasioes__cartao--largo-verde" href="\/franjakids\/presentes\/papas\/"><span class="ocasioes__nome">Papás/);
  // a cor de cada cartão, sem nenhuma escolhida no painel: a automática, o xadrez das 2 colunas do telemóvel (rosa, verde, verde, rosa…)
  assert.deepEqual(coresDosCartoes(h), [['Anunciar uma gravidez', 'rosa', 'rosa'], ['Papás', 'verde', 'verde']]);
  assert.deepEqual([...h.matchAll(/<span class="montra__nome">([^<]+)</g)].map((m) => m[1]), ['Bebé', 'Personalizados', 'Presentes', 'Coleções']);
  assert.match(h, /<ul class="fila montra" style="--n:4">/);
  // o «Como funciona» da loja: o 3.º passo com o cartão
  assert.deepEqual([...h.match(/<ol class="contentor passos">[\s\S]*?<\/ol>/)[0].matchAll(/<h3>([^<]+)<\/h3>/g)].map((m) => m[1]), ['Escolhe o teu favorito', 'Personaliza ao teu gosto', 'Finaliza a encomenda', 'Recebe com carinho']);
  assert.match(h, /<rect x="3" y="6" width="18" height="12" rx="2\.5"\/>[^]*?<h3>Finaliza a encomenda<\/h3>/);
  assert.match(h, /<h2 id="t-historia">A nossa história<\/h2>\s*<p class="sobre__abertura">Uma marca que nasceu do amor de uma família e cresceu com a força da amizade\.<\/p>/);
  assert.match(h, /da junção de Fran \+ Ja, que nasceu a Franja Kids, no dia 10 de setembro de 2025/);
  assert.match(h, /<p class="sobre__fecho">Bem-vindos à nossa família\. Bem-vindos à Franja Kids!<\/p>/);
  assert.doesNotMatch(h, /Duas amigas, uma ideia/);
  assert.match(pagina('sobre/index.html'), /<h1 id="t-sobre" class="pagina__titulo">Um sonho, muitas mãos e muito amor\.<\/h1>/);
});
teste('pré-visualização: o finalizar tem as cinco entregas; os restantes países sob consulta; o país da UE de uma lista', () => {
  const f = pagina('finalizar/index.html');
  assert.deepEqual([...f.matchAll(/name="envio" value="([a-z]+)"/g)].map((m) => m[1]), R.ZONAS);
  assert.match(f, /value="estrangeiro" data-preco="" data-sob-consulta>/);
  assert.match(f, /value="ue" data-preco="8">/);
  assert.match(f, /value="mao" data-preco="0">[^]*?<b data-preco-zona="mao">Grátis<\/b>/);
  assert.match(f, /data-sob-consulta-aviso hidden>/);
  assert.match(f, /data-pista-mao hidden>Para combinarmos o levantamento pelo WhatsApp\.</);
  const paises = [...f.match(/<select id="pais"[^]*?<\/select>/)[0].matchAll(/<option>([^<]+)<\/option>/g)].map((m) => m[1]);
  assert.deepEqual(paises, R.PAISES_UE);
  // o catálogo publicado diz quais são sob consulta (o carrinho e o Worker não cobram o que não se sabe)
  const c = JSON.parse(pagina('assets/catalogo.json'));
  assert.deepEqual(c.zonas.filter((z) => z.sobConsulta).map((z) => z.id), ['continente', 'ilhas', 'estrangeiro']);
  assert.ok(c.zonas.filter((z) => z.sobConsulta).every((z) => z.portes === null));
});
await teste('línguas: a página de um produto em inglês, com o conteúdo traduzido, e o português quando falta ou mudou', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  repor();
  mexer('produtos/manta-remalhada.json', (o) => {
    o.frase = 'O meu primeiro Natal';
    o.i18n = { en: {
      nome: { t: 'Knitted blanket', h: hashDoTexto(o.nome), auto: true },
      frase: { t: 'My first Christmas', h: hashDoTexto(o.frase), auto: true },
      resumo: { t: 'Old summary', h: hashDoTexto('um resumo de antes'), auto: true } } };
  });
  assert.equal(construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']).status, 0);
  const en = pagina('en/produtos/manta-remalhada/index.html');
  assert.match(en, /<h1[^>]*>Knitted blanket<\/h1>/);
  assert.match(en, /<span lang="pt-PT">«O meu primeiro Natal»<\/span> \(My first Christmas\)/);
  assert.doesNotMatch(en, /Old summary/, 'resumo traduzido de um português antigo: fica o português');
  assert.match(en, />Phrase language</); assert.match(en, />Français</); assert.match(en, />English</);
  assert.match(pagina('produtos/manta-remalhada/index.html'), /<h1[^>]*>Manta remalhada<\/h1>/, 'o português não muda');
  assert.match(pagina('fr/produtos/manta-remalhada/index.html'), /<h1><span lang="pt-PT">Manta remalhada<\/span><\/h1>/, 'sem francês: o português, marcado como português');
});
await teste('línguas: lang="pt-PT" nas páginas em inglês e francês: a frase impressa no nome do produto (h1 e cartões) e o conteúdo que ficou em português por falta de tradução; o português não muda', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  repor();
  mexer('produtos/manta-remalhada.json', (o) => {
    o.nome = 'Manta «O meu primeiro Natal»';
    o.frase = 'O meu primeiro Natal';
    o.i18n = { en: {
      nome: { t: 'Blanket “O meu primeiro Natal”', h: hashDoTexto(o.nome), auto: true },
      resumo: { t: 'A soft blanket.', h: hashDoTexto(o.resumo), auto: true } } };
  });
  assert.equal(construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']).status, 0);
  const frase = '<span lang="pt-PT">O meu primeiro Natal</span>';
  const en = pagina('en/produtos/manta-remalhada/index.html');
  assert.match(en, new RegExp(`<h1>Blanket “${frase}”</h1>`), 'a frase impressa, marcada no h1');
  assert.match(en, /<p class="ficha__resumo">A soft blanket\.<\/p>/, 'o que está traduzido não leva a marca');
  assert.match(pagina('en/bebe/mantas-e-cobertores/index.html'), new RegExp(`<h3>Blanket “${frase}”</h3>`), 'e nos cartões das listas');
  // o francês sem tradução: o nome inteiro e o resumo são português, e dizem-no
  const fr = pagina('fr/produtos/manta-remalhada/index.html');
  assert.match(fr, /<h1><span lang="pt-PT">Manta «O meu primeiro Natal»<\/span><\/h1>/);
  assert.match(fr, /<p class="ficha__resumo"><span lang="pt-PT">[^<]+<\/span><\/p>/);
  // o título e as metas ficam texto simples (sem marcas)
  assert.doesNotMatch(fr.slice(0, fr.indexOf('</head>')), /<span lang/);
  // o HTML português não leva nenhuma marca no conteúdo
  assert.doesNotMatch(pagina('produtos/manta-remalhada/index.html'), /<span lang="pt-PT"/);
  assert.doesNotMatch(pagina('index.html'), /<span lang="pt-PT"/);
});
teste('línguas: a «Língua da frase» leva a nota nas três línguas; em inglês e francês, a frase debaixo do título e a nota no campo do texto', () => {
  repor();
  mexer('produtos/body-dad-mini.json', (o) => { o.frase = 'Tal pai, tal mini'; });
  assert.equal(construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']).status, 0);
  const ficha = (l) => pagina(`${l ? `${l}/` : ''}produtos/body-dad-mini/index.html`);
  const NOTA = {
    '': 'Em francês ou inglês, fazemos a frase traduzida e mandamos-te a pré-visualização pelo WhatsApp ou Instagram antes de produzir. Assim, a peça não tem troca nem devolução por desistência.',
    en: 'In French or English, we translate the phrase and send you a preview on WhatsApp or Instagram before production. In that case, the piece cannot be exchanged or returned if you change your mind.',
    fr: 'En français ou en anglais, nous traduisons la phrase et vous envoyons un aperçu par WhatsApp ou Instagram avant la fabrication. La pièce ne peut alors être ni échangée ni retournée en cas de rétractation.',
  };
  for (const [l, legenda] of [['', 'Língua da frase'], ['en', 'Phrase language'], ['fr', 'Langue de la phrase']]) {
    const g = ficha(l).match(/<fieldset class="opcao" data-opcao="Língua da frase"[^>]*>[\s\S]*?<\/fieldset>/)?.[0];
    assert.ok(g, `${l}: o grupo`);
    assert.match(g, /aria-describedby="o-linguadafrase-nota o-linguadafrase-erro"/, l);
    assert.match(g, new RegExp(`<legend><span class="opcao__nome">${legenda}</span> <span data-escolhido></span></legend>`), l);
    // os valores não se traduzem (o nome de cada língua na própria língua), e o que se guarda é o mesmo
    assert.deepEqual([...g.matchAll(/<input type="radio" name="Língua da frase" value="([^"]+)"[^>]*><span>([^<]+)</g)].map((m) => [m[1], m[2]]), [['Português', 'Português'], ['Français', 'Français'], ['English', 'English']], l);
    assert.ok(g.includes(`<p class="campo__pista opcao__nota" id="o-linguadafrase-nota">${NOTA[l]}</p>`), `${l}: a nota`);
  }
  // a nota no campo do texto: só em inglês e francês (o texto entra numa frase em português)
  assert.doesNotMatch(ficha(''), /texto-lingua/);
  assert.match(ficha('en'), /aria-describedby="texto-pista texto-lingua texto-contador texto-erro">\s*<p class="campo__pista" id="texto-lingua">The text goes into a phrase in Portuguese\. To have it in French or English, choose the language under ‘Phrase language’\.<\/p>/);
  assert.match(ficha('fr'), /<p class="campo__pista" id="texto-lingua">Le texte s’insère dans une phrase en portugais\. Pour l’avoir en français ou en anglais, choisissez la langue dans « Langue de la phrase »\.<\/p>/);
  // a frase debaixo do título leva o significado (o teste anterior): sem a tradução dele, não aparece
  for (const l of ['', 'en', 'fr']) assert.doesNotMatch(ficha(l), /ficha__frase/, l);
  // sem frase estampada, nem o grupo nem as notas (o babygrow tem personalização)
  assert.doesNotMatch(pagina('en/produtos/babygrow-com-nome/index.html'), /Língua da frase|Phrase language|texto-lingua|ficha__frase/);
});
await teste('línguas: os nomes do catálogo nas listas, nas migalhas, no menu e na página inicial vêm das traduções do conteúdo', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  const tr = (pt, t) => ({ t, h: hashDoTexto(pt), auto: true });
  repor();
  mexer('catalogo.json', (c) => {
    const papas = c.seccoes.find((s) => s.id === 'presentes').itens.find((i) => i.id === 'papas');
    c.i18n = { en: {
      'seccoes.bebe.nome': tr('Bebé', 'Baby'),
      'seccoes.bebe.frase': tr('uma frase de antes', 'Old phrase'),
      'seccoes.bebe.bodies-e-babygrows.nome': tr('Bodies e babygrows', 'Bodies and babygrows'),
      'seccoes.presentes.nome': tr('Presentes', 'Gifts'),
      'seccoes.presentes.papas.nome': tr(papas.nome, 'Gifts for dads'),
      'seccoes.presentes.anunciar-gravidez.nome': tr('Anunciar uma gravidez', 'Pregnancy announcement'),
      'seccoes.presentes.papas.frase': tr(papas.frase, 'For any day of the year.'),
      'cores.Rosa': tr('Rosa', 'Pink'),
      'tamanhos.babygrow.1 mês': tr('1 mês', '1 month'),
    } };
  });
  mexer('produtos/babygrow-com-nome.json', (o) => { o.i18n = { en: {
    'personalizacao.opcional': tr(o.personalizacao.opcional, 'Embroider a name'),
    'personalizacao.rotulo': tr(o.personalizacao.rotulo, 'Name to embroider'),
    'personalizacao.pista': tr(o.personalizacao.pista, 'Up to 15 letters'),
  } }; });
  mexer('produtos/body-dad-mini.json', (o) => { o.i18n = { en: {
    'opcoes.Peças': tr('Peças', 'Pieces'), 'opcoes.Peças.Body e t-shirt Dad': tr('Body e t-shirt Dad', 'Body and Dad T-shirt'),
    // o rótulo já diz «(optional)»: o «Optional.» da pista sai, como o «Opcional.» em português
    'personalizacao.pista': tr(o.personalizacao.pista, 'Optional. For example: est. 2026, T-shirt L'),
  } }; });
  mexer('produtos/box-franja.json', (o) => { o.i18n = { en: { 'detalhes.0': tr(o.detalhes[0], 'Booties, blanket and hairbrush') } }; });
  mexer('loja.json', (o) => {
    o.entrega.zonas[0].portes = 3.5;
    o.i18n = { en: {
      slogan: tr(o.slogan, 'We personalise special moments.'),
      producao: tr(o.producao, '1 to 2 weeks'), preparacao: tr(o.preparacao, '2 to 3 working days'),
      'entrega.prazoContinente': tr(o.entrega.prazoContinente, '2 working days'),
      'entrega.ue.nome': tr('União Europeia', 'European Union'),
    } };
  });
  mexer('fotos.json', (o) => { o['babygrow-com-nome-1'].i18n = { en: { alt: tr(o['babygrow-com-nome-1'].alt, 'White babygrow with a pink collar') } }; });
  const r = construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']);
  assert.equal(r.status, 0, r.stderr);
  // a página da categoria: o título, a frase, as migalhas, as pastilhas e a contagem
  const l = pagina('en/presentes/papas/index.html');
  assert.match(l, /<h1 id="t-linha">Gifts for dads<\/h1>\s*<p>For any day of the year\.<\/p>/);
  assert.match(l, /<nav aria-label="You are here"><ol class="migalhas"><li><a href="\/franjakids\/en\/">Home<\/a><\/li><li><a href="\/franjakids\/en\/presentes\/">Gifts<\/a><\/li><li aria-current="page">Gifts for dads<\/li><\/ol><\/nav>/);
  assert.match(l, /role="group" aria-label="Categories: Gifts">/);
  assert.match(l, /<a class="pastilha" href="\/franjakids\/en\/presentes\/">All<\/a>/);
  assert.match(l, /<a class="pastilha" href="\/franjakids\/en\/presentes\/papas\/" aria-current="page">Gifts for dads<\/a>/);
  assert.match(l, /<h2 class="contagem">1 item<\/h2>/);
  // o menu (os dois nomes da secção com a mesma tradução) e o rodapé
  const menu = l.match(/<ul class="contentor menu" data-menu-principal>([\s\S]*?)<\/ul><\/nav>/)[1];
  assert.match(menu, /class="menu__ligacao" href="\/franjakids\/en\/presentes\/" aria-current="page">Gifts</);
  assert.match(menu, /<span class="so-leitor">Categories: Gifts<\/span>/);
  assert.match(menu, /<li class="menu__tudo"><a href="\/franjakids\/en\/presentes\/">Everything in Gifts<\/a><\/li>/);
  assert.match(menu, /<a href="\/franjakids\/en\/presentes\/papas\/" aria-current="page">Gifts for dads<\/a>/);
  assert.match(l, /<li><details open><summary>Gifts/);
  assert.match(l, /<li><a href="\/franjakids\/en\/presentes\/">Everything in Gifts<\/a><\/li>/);
  const rod = l.match(/<footer class="rodape">([\s\S]*?)<\/footer>/)[1];
  assert.match(rod, /<p>We personalise special moments\.<\/p>/);
  assert.match(rod, /<a href="\/franjakids\/en\/presentes\/">Gifts<\/a>/);
  // a página inicial: o nome curto em «Para quem é?» («Gifts for dads» → «Dads») e a montra
  const ini = pagina('en/index.html');
  assert.match(ini, /href="\/franjakids\/en\/presentes\/papas\/"><span class="ocasioes__nome">Dads<\/span>/);
  assert.match(ini, /<span class="montra__nome">Gifts</);
  // uma tradução de um português antigo não vale (a frase do Bebé); o francês, sem traduções, fica em português
  assert.match(pagina('en/bebe/index.html'), /<h1 id="t-linha">Baby<\/h1>\s*<p><span lang="pt-PT">Babygrows, conjuntos de malha/);
  assert.match(pagina('fr/presentes/papas/index.html'), /<h1 id="t-linha"><span lang="pt-PT">Presentes para papás<\/span><\/h1>/);
  assert.match(pagina('fr/index.html'), /<span class="ocasioes__nome"><span lang="pt-PT">Papás<\/span><\/span>/);
  // nomes compridos: a classe vale nas três línguas (decisão de 2 dez 2026), em dois níveis; os curtos não a têm
  const P = await import('../src/paginas.mjs');
  const en = { lingua: 'en' }, pt = { lingua: 'pt' };
  const x = (n) => 'x'.repeat(n);
  assert.equal(P.classeDoNome(en, 'Grandparents and great-grandparents'), ' ocasioes__nome--muito-longo');
  assert.equal(P.classeDoNome(en, 'Pregnancy announcement'), ' ocasioes__nome--longo');
  assert.equal(P.classeDoNome(en, 'Dads'), '');
  for (const [n, c] of [[12, ''], [13, ' ocasioes__nome--longo'], [30, ' ocasioes__nome--longo'], [31, ' ocasioes__nome--muito-longo']]) assert.equal(P.classeDoNome(en, x(n)), c, `${n} letras`);
  assert.equal(P.classeDoNome(pt, 'Anunciar uma gravidez'), ' ocasioes__nome--longo', 'o português também leva a classe');
  assert.equal(P.classeDoNome(pt, 'Avós e bisavós'), ' ocasioes__nome--longo');
  assert.equal(P.classeDoNome(pt, 'Papás'), '');
  assert.equal(P.classeDoNome(pt, x(40)), ' ocasioes__nome--muito-longo', 'e um nome português com mais de 30 letras também');
  // nas páginas construídas: o nome comprido leva a classe nas três línguas (em francês, aqui, com o nome em português), o curto não
  assert.match(pagina('en/index.html'), /<span class="ocasioes__nome ocasioes__nome--longo">Pregnancy announcement<\/span>/);
  assert.match(pagina('en/index.html'), /<span class="ocasioes__nome">Dads<\/span>/);
  assert.match(pagina('fr/index.html'), /<span class="ocasioes__nome ocasioes__nome--longo"><span lang="pt-PT">Anunciar uma gravidez<\/span><\/span>/);
  assert.match(pagina('index.html'), /<span class="ocasioes__nome ocasioes__nome--longo">Anunciar uma gravidez<\/span>/, 'a página inicial em português: o nome comprido leva a classe');
  assert.match(pagina('index.html'), /<span class="ocasioes__nome">Papás<\/span>/, 'e o curto não');
  assert.match(pagina('presentes/papas/index.html'), /<h1 id="t-linha">Presentes para papás<\/h1>/);
});
teste('línguas: na ficha em inglês, as escolhas, a personalização, os prazos e a fotografia vêm traduzidos, e o que se guarda fica em português', () => {
  // (a construção do teste anterior)
  const bg = pagina('en/produtos/babygrow-com-nome/index.html');
  assert.match(bg, /<ol class="migalhas"><li><a href="\/franjakids\/en\/">Home<\/a><\/li><li><a href="\/franjakids\/en\/bebe\/">Baby<\/a><\/li><li><a href="\/franjakids\/en\/bebe\/bodies-e-babygrows\/">Bodies and babygrows<\/a><\/li><\/ol>/);
  assert.match(bg, /<p class="ficha__etiqueta">Bodies and babygrows · Personalisable<\/p>/);
  assert.match(bg, /<fieldset class="opcao" data-opcao="Cor" data-campo="cor"[^>]*>\s*<legend><span class="opcao__nome">Colour<\/span> <span data-escolhido><\/span><\/legend>/);
  assert.match(bg, /name="Cor" value="Rosa"[^>]*><span><i [^>]*><\/i>Pink<\/span>/);
  assert.match(bg, /name="Cor" value="Azul"[^>]*><span><i [^>]*><\/i>Azul<\/span>/, 'sem tradução: o português');
  assert.match(bg, /<legend><span class="opcao__nome">Size<\/span> <span data-escolhido><\/span><\/legend>/);
  assert.match(bg, /name="Tamanho" value="1 mês"[^>]*><span>1 month<\/span>/);
  assert.match(bg, /<span>Embroider a name <small>\+3,00 €<\/small><\/span>/);
  assert.match(bg, /<label for="texto">Name to embroider<\/label>/);
  assert.match(bg, /id="texto-pista">Up to 15 letters\. It will be made exactly as you write it\.<\/p>/);
  assert.match(bg, /Without personalisation, it ships in 2 to 3 working days; with personalisation, in 1 to 2 weeks\. Then up to 2 working days by CTT to mainland Portugal, or free collection in person in Valongo\./);
  assert.match(bg, /<img [^>]*alt="White babygrow with a pink collar"/);
  assert.match(bg, /<meta property="og:image:alt" content="White babygrow with a pink collar">/);
  assert.match(bg, /<button class="botao botao--cheio" type="submit">Add to cart<\/button>/);
  // o nome do produto no carrinho é o da página; o resto (o slug, o preço) não muda
  assert.match(bg, /<script type="application\/json" data-produto>\{"slug":"babygrow-com-nome","nome":"Babygrow","preco":16\.9\}<\/script>/);
  const dad = pagina('en/produtos/body-dad-mini/index.html');
  assert.match(dad, /<fieldset class="opcao" data-opcao="Peças"[^>]*>\s*<legend><span class="opcao__nome">Pieces<\/span> /);
  assert.match(dad, /name="Peças" value="Body e t-shirt Dad" data-suplemento="15"><span>Body and Dad T-shirt <small>\+15,00 €<\/small><\/span>/);
  assert.match(dad, /<legend><span class="opcao__nome">Manga<\/span> /, 'sem tradução: o português');
  assert.match(dad, /<label for="texto"><span lang="pt-PT">Ano e tamanho da t-shirt do pai<\/span> <span class="campo__pista">\(optional\)<\/span><\/label>/);
  assert.match(dad, /id="texto-pista">For example: est\. 2026, T-shirt L\. It will be made exactly as you write it\.<\/p>/);
  assert.match(pagina('en/produtos/box-franja/index.html'), /<ul class="ficha__detalhes"><li>Booties, blanket and hairbrush<\/li><\/ul>/);
  // o finalizar: a zona traduzida (as outras em português), o prazo, e o que se envia é o id
  const fin = pagina('en/finalizar/index.html');
  assert.match(fin, /name="envio" value="ue" data-preco="8"><span>European Union<small>/);
  assert.match(fin, /name="envio" value="ilhas"[^>]*><span>Açores e Madeira<small>/);
  assert.match(fin, /<small>CTT registered post; arrives within 2 working days of dispatch\. Free on orders of 50 € or more<\/small>/);
  // e o português fica como estava
  const pt = pagina('produtos/babygrow-com-nome/index.html');
  assert.match(pt, /<legend><span class="opcao__nome">Cor<\/span> <span data-escolhido><\/span><\/legend>/);
  assert.match(pt, /name="Cor" value="Rosa"[^>]*><span><i [^>]*><\/i>Rosa<\/span>/);
  assert.match(pt, /<p class="ficha__etiqueta">Bodies e babygrows · Personalizável<\/p>/);
});
teste('línguas: os botões e os títulos de cada página, em inglês e em francês', () => {
  repor();
  assert.equal(construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']).status, 0);
  const casos = [['produtos/babygrow-com-nome', 'Add to cart', 'Ajouter au panier'], ['carrinho', 'Go to checkout', 'Finaliser la commande'],
    ['obrigado', 'Thank you!', 'Merci\u00a0!'], ['procurar', 'Search the shop', 'Rechercher dans la boutique']];
  for (const [p, en, fr] of casos) { assert.ok(pagina(`en/${p}/index.html`).includes(en), `en/${p}`); assert.ok(pagina(`fr/${p}/index.html`).includes(fr), `fr/${p}`); }
  assert.ok(pagina('en/404.html').includes('Page not found'));
});
teste('línguas: «A nossa história» em inglês e em francês: a página /sobre/ e a da página inicial', () => {
  // (a construção limpa do teste anterior)
  const en = pagina('en/sobre/index.html');
  assert.match(en, /<a href="\/franjakids\/en\/sobre\/" aria-current="page">Our story<\/a>/);
  assert.match(en, /<h1 id="t-sobre" class="pagina__titulo">A dream, many hands and lots of love\.<\/h1>/);
  assert.match(en, /<p>Franja Kids was born on 10 September 2025, with baby clothes chosen with love\./);
  assert.match(en, /More than 7,000 people follow us on Instagram/);
  // (no corpo: a descrição para o Google, no <head>, ainda é a portuguesa)
  const corpo = en.slice(en.indexOf('<main'), en.indexOf('</main>'));
  for (const pt of ['Um sonho', 'nasceu a 10 de setembro', 'Cada peça', 'acompanham-nos', 'Enviamos para', 'Ver os personalizados']) assert.ok(!corpo.includes(pt), `en: ${pt}`);
  const fr = pagina('fr/sobre/index.html');
  assert.match(fr, /<h1 id="t-sobre" class="pagina__titulo">Un rêve, beaucoup de mains et beaucoup d’amour\.<\/h1>/);
  assert.match(fr, /Plus de 7 000 personnes nous suivent sur Instagram/);
  // a história da página inicial
  const ini = pagina('en/index.html');
  assert.match(ini, /<h2 id="t-historia">Our story<\/h2>\s*<p class="sobre__abertura">A brand born from a family’s love, grown by the strength of friendship\.<\/p>/);
  assert.match(ini, /<p class="sobre__fecho">Welcome to our family\. Welcome to Franja Kids!<\/p>/);
  assert.match(pagina('fr/index.html'), /<p class="sobre__fecho">Bienvenue dans notre famille\. Bienvenue chez Franja Kids !<\/p>/);
});
teste('línguas: o carrinho e o finalizar em inglês e francês: o botão e o título, os países pelo alfabeto da língua, e o que se envia em português', () => {
  // (a construção limpa do teste anterior)
  const car = pagina('en/carrinho/index.html'), fin = pagina('en/finalizar/index.html');
  assert.match(car, /<h1 id="t-carrinho">Cart<\/h1>/);
  assert.match(car, /<a class="botao botao--cheio" href="\/franjakids\/en\/finalizar\/">Go to checkout<\/a>/);
  assert.match(car, /data-loja-texto="See personalised pieces"/);
  assert.match(fin, /<h1 id="t-finalizar">Checkout<\/h1>/);
  assert.match(pagina('fr/finalizar/index.html'), /<h1 id="t-finalizar">Finaliser la commande<\/h1>/);
  const paises = (h) => [...h.match(/<select id="pais"[^]*?<\/select>/)[0].matchAll(/<option(?: value="([^"]*)")?>([^<]+)<\/option>/g)].map((m) => [m[1] ?? m[2], m[2]]);
  const en = paises(fin);
  assert.deepEqual(en.slice(0, 4), [['', 'Choose your country'], ['Áustria', 'Austria'], ['Bélgica', 'Belgium'], ['Bulgária', 'Bulgaria']]);
  assert.deepEqual(en.slice(1).map(([v]) => v).sort(), [...R.PAISES_UE].sort());
  assert.ok(en.some(([v, n]) => v === 'Alemanha' && n === 'Germany') && en.some(([v, n]) => v === 'Malta' && n === 'Malta'));
  assert.deepEqual(paises(pagina('fr/finalizar/index.html')).slice(1, 3), [['Alemanha', 'Allemagne'], ['Áustria', 'Autriche']]);
  assert.match(fin, /I have read and accept the <a href="\/franjakids\/en\/termos\/">terms and conditions<\/a>/);
  assert.match(fin, /type="submit" data-enviar>Send order<\/button>/);
  assert.match(fin, /<h2 id="t-pre">Opening soon<\/h2>/);
});
teste('pré-visualização: a cor de um cartão de «Para quem é?» escolhida no painel ganha à automática; uma que não existe fica a automática (30 nov 2026)', () => {
  repor();
  mexer('catalogo.json', (c) => {
    const p = c.seccoes.find((s) => s.id === 'presentes');
    p.itens.find((i) => i.id === 'anunciar-gravidez').cor = 'verde';
    p.itens.find((i) => i.id === 'papas').cor = 'azul';
  });
  const r = construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(coresDosCartoes(pagina('index.html')), [['Anunciar uma gravidez', 'verde', 'verde'], ['Papás', 'verde', 'verde']]);
});
teste('pré-visualização: «Para quem é?» com 5 cartões — xadrez de 2 colunas no telemóvel, alternadas nas 3 colunas do computador; a escolhida ganha nos dois (1 dez 2026)', () => {
  repor();
  mexer('produtos/manta-remalhada.json', (o) => { o.categorias = [...o.categorias, 'presentes/padrinhos', 'presentes/avos-e-bisavos', 'presentes/irmaos']; });
  let r = construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']);
  assert.equal(r.status, 0, r.stderr);
  // pela ordem do catálogo: gravidez, padrinhos, avós, papás, irmãos
  assert.deepEqual(coresDosCartoes(pagina('index.html')).map(([, m, l]) => [m, l]), [['rosa', 'rosa'], ['verde', 'verde'], ['verde', 'rosa'], ['rosa', 'verde'], ['rosa', 'rosa']]);
  mexer('catalogo.json', (c) => { c.seccoes.find((x) => x.id === 'presentes').itens.find((i) => i.id === 'irmaos').cor = 'verde'; });
  r = construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(coresDosCartoes(pagina('index.html')).at(-1).slice(1), ['verde', 'verde']);
});
teste('com o Worker das encomendas (--api): o finalizar envia, sem o aviso, e o catálogo leva a morada', () => {
  repor();
  const r = construir(['--api=https://franjakids-encomendas.exemplo.workers.dev/']);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(pagina('finalizar/index.html'), /id="pre-visualizacao"/);
  assert.match(pagina('index.html'), /data-api="https:\/\/franjakids-encomendas\.exemplo\.workers\.dev"/);
  assert.equal(JSON.parse(pagina('assets/catalogo.json')).api, 'https://franjakids-encomendas.exemplo.workers.dev');
});
teste('produção sem os dados legais: pára, com as razões em anotações para o painel', () => {
  repor();
  const r = construir(['--producao']);
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /::error title=Dados da loja › Dados legais::Falta o NIF/);
  assert.match(r.stdout, /::error title=Dados da loja › Entregas e portes::Faltam os portes/);
});
teste('produção com os dados legais: aberta ao Google, sem marcadores, o produto sem preço escondido', () => {
  repor();
  mexer('loja.json', legal);
  const r = construir(['--producao', '--site=https://franjakids.com']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(fs.readFileSync(path.join(SAIDA, 'robots.txt'), 'utf8'), /Allow: \//);
  assert.ok(!fs.existsSync(path.join(SAIDA, 'produtos/body-preparem-o-colinho')));
  assert.doesNotMatch(fs.readFileSync(path.join(SAIDA, 'sitemap.xml'), 'utf8'), /body-preparem-o-colinho/);
  for (const [f, h] of paginas()) {
    assert.doesNotMatch(h, /\[por confirmar/, f);
    assert.doesNotMatch(h, /body-preparem-o-colinho/, f);
  }
  assert.match(pagina('envios/index.html'), /Portugal continental: 3,50 €/);
});
teste('produção: fora do Google só as páginas de serviço, as legais e as listagens de um produto; o sitemap é o resto', () => {
  // (a construção do teste anterior: produção com os dados legais)
  assert.match(fs.readFileSync(path.join(SAIDA, 'robots.txt'), 'utf8'), /^User-agent: \*\nAllow: \/\nSitemap: https:\/\/franjakids\.com\/sitemap\.xml\n$/);
  // as legais e as de políticas (termos, privacidade, envios, trocas, informações legais) e as listas de um produto
  const FORA = ['carrinho/', 'finalizar/', 'obrigado/', 'procurar/', 'termos/', 'privacidade/', 'envios/', 'trocas-e-devolucoes/', 'informacoes-legais/', '404.html', 'presentes/papas/', 'presentes/caixas-presente/', 'colecoes/'];
  const mapa = fs.readFileSync(path.join(SAIDA, 'sitemap.xml'), 'utf8');
  const noMapa = new Set([...mapa.matchAll(/<loc>https:\/\/franjakids\.com\/([^<]*)<\/loc>/g)].map(([, c]) => c));
  const titulos = { pt: new Set(), en: new Set(), fr: new Set() };
  // o português e as duas línguas: o mesmo critério (o endereço sem o prefixo é o mesmo)
  for (const [f, h] of paginas()) {
    const lingua = f.match(/^(en|fr)\//)?.[1] || 'pt';
    const c = f.replace(/^(en|fr)\//, '').replace(/index\.html$/, '');
    const pref = lingua === 'pt' ? '' : `${lingua}/`;
    const fora = /<meta name="robots" content="noindex, follow">/.test(h);
    if (FORA.includes(c)) assert.ok(fora, `${f}: devia ter noindex, follow`);
    assert.doesNotMatch(h, /noindex, nofollow/, f);
    assert.equal(noMapa.has(pref + c), !fora && c !== '404.html', `${f}: no sitemap ${noMapa.has(pref + c)}, noindex ${fora}`);
    if (fora) continue;
    // o que entra no Google: um título que cabe e não se repete, e uma descrição com tamanho de descrição
    const t = h.match(/<title>([^<]*)<\/title>/)[1];
    const d = h.match(/<meta name="description" content="([^"]*)"/)[1];
    assert.ok(t.length <= 65 && !titulos[lingua].has(t), `${f}: o título «${t}»`);
    titulos[lingua].add(t);
    assert.ok(d.length >= 50 && d.length <= 160, `${f}: a descrição tem ${d.length}: ${d}`);
  }
  assert.ok(noMapa.has('') && noMapa.has('produtos/box-franja/') && noMapa.has('como-funciona/') && noMapa.has('perguntas-frequentes/') && noMapa.has('presentes/'));
  assert.ok(noMapa.has('en/produtos/box-franja/') && noMapa.has('fr/produtos/box-franja/') && noMapa.has('en/') && noMapa.has('fr/presentes/'));
  // 3 × os endereços sem /en/ nem /fr/, e cada <url> com as três alternativas e o x-default, recíprocas
  const urls = [...mapa.matchAll(/<url>(.*?)<\/url>/g)].map((m) => m[1]);
  const semPrefixo = [...noMapa].filter((c) => !/^(en|fr)(\/|$)/.test(c));
  assert.equal(urls.length, 3 * semPrefixo.length);
  for (const c of semPrefixo) {
    const esperadas = [['pt-PT', ''], ['en', 'en/'], ['fr', 'fr/']].map(([l, p]) => `<xhtml:link rel="alternate" hreflang="${l}" href="https://franjakids.com/${p}${c}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="https://franjakids.com/${c}"/>`;
    for (const p of ['', 'en/', 'fr/']) {
      const u = urls.find((x) => x.startsWith(`<loc>https://franjakids.com/${p}${c}</loc>`));
      assert.ok(u, `${p}${c}: falta no sitemap`);
      assert.ok(u.endsWith(esperadas + ''), `${p}${c}: alternativas diferentes: ${u}`);
    }
  }
  assert.match(mapa, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9" xmlns:xhtml="http:\/\/www\.w3\.org\/1999\/xhtml">/);
});
teste('produção: os dados estruturados da loja, do site e dos produtos (para as fichas de comerciante do Google)', () => {
  const lds = (h) => [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(([, j]) => JSON.parse(j));
  const inicio = lds(pagina('index.html'));
  assert.ok(inicio.some((j) => j['@type'] === 'WebSite' && j.name === 'Franja Kids'));
  const loja = inicio.find((j) => j['@type'] === 'OnlineStore');
  assert.equal(loja.legalName, 'Franja Kids, Lda.');
  assert.equal(loja.vatID, 'PT123456789');
  assert.equal(loja.hasMerchantReturnPolicy.merchantReturnDays, 14);
  const box = lds(pagina('produtos/box-franja/index.html'));
  const prod = box.find((j) => j['@type'] === 'Product');
  assert.equal(prod.offers.price, '30.00');
  assert.equal(prod.offers.priceCurrency, 'EUR');
  assert.equal(prod.offers.availability, 'https://schema.org/InStock');
  assert.equal(prod.offers.itemCondition, 'https://schema.org/NewCondition');
  assert.ok(prod.image.length >= 1 && prod.image.every((u) => /^https:\/\/franjakids\.com\/assets\/img\/.+\.jpg$/.test(u)));
  assert.deepEqual(box.find((j) => j['@type'] === 'BreadcrumbList').itemListElement.map((i) => i.name), ['Início', 'Presentes', 'Caixas presente', 'Box Franja']);
  assert.equal(prod.category, 'Caixas presente');
  // todos os JSON-LD se lêem, e nenhum diz MadeToOrder (que o Google não aceita)
  for (const [f, h] of paginas()) { assert.doesNotMatch(h, /MadeToOrder/, f); lds(h); }
  // a privacidade diz quem guarda o quê: a Cloudflare (alojamento, DNS, encomendas, avisos de stock, emails) e não o
  // GitHub nem a Resend; o WhatsApp do levantamento em mão; e os avisos de stock (o email, uma vez, 6 meses)
  const priv = pagina('privacidade/index.html');
  assert.match(priv, /Cloudflare, Inc\.<\/strong> \(EUA\) — alojamento e entrega do site[^<]*DNS do domínio; guardar as encomendas feitas no site e os avisos de stock, e passá-los para nós; envio dos emails das encomendas e dos avisos/);
  assert.match(priv, /conversas pelo WhatsApp/);
  assert.match(priv, /<strong>Avisos de stock:<\/strong>[^<]*avisarmos uma vez[^<]*6 meses/);
  assert.doesNotMatch(priv, /GitHub|Resend|por indicar/);
  // o email da loja no domínio (geral@) é da Hostinger: entra, com o sítio das caixas, e nada «Por confirmar» (22 nov 2026)
  assert.match(priv, /Hostinger International Ltd\.<\/strong> \(Chipre, UE\) — caixa de correio[^<]*França e na Alemanha\./);
  assert.doesNotMatch(priv, /Por confirmar/);
  // 1 dez 2026 (a revisão do site; legal-comum 1.1.4): a grafia nova
  assert.match(priv, /Comissão Nacional de Proteção de Dados/);
  assert.match(priv, /retificação/);
  assert.match(pagina('termos/index.html'), /envie o formulário de livre resolução; devolva o bem em 14 dias/);
  // a página das trocas trata o cliente por «você» do princípio ao fim, como os textos legais que leva
  const tr = pagina('trocas-e-devolucoes/index.html');
  for (const f of [/O que pode devolver, como, e o que fazer se alguma coisa chegar mal\./, /Por isso, confirme bem o nome, a frase, o tamanho e a cor antes de encomendar: fazemos a peça exatamente como a escreve\./,
    /<h2>Se chegar com defeito ou diferente do que pediu<\/h2>/, /<p>Diga-nos logo, com uma fotografia, e resolvemos\./, /Também pode usar este formulário:/]) assert.match(tr, f);
  assert.doesNotMatch(tr, /confirma bem|encomendares|pediste|Diz-nos|podes usar|O que podes devolver|devolve o bem/);
  // nenhuma página em português na grafia antiga, nem «e-mail» (em inglês e francês, «rectification» é a palavra do RGPD)
  const ANTIGAS = /(?:^|[^\p{L}])(actualiz|directament|rectific|afect|protecç|recepç|excepç|eléctric|electrónic|e-mail)/iu;
  for (const [f, h] of paginas().filter(([f]) => !/^(en|fr)\//.test(f))) assert.doesNotMatch(h.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/g, ''), ANTIGAS, f);
});
await teste('línguas: o Google lê as três línguas — títulos, descrições e dados estruturados com a língua, os nomes traduzidos e os endereços de cada língua', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  const lds = (h) => [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(([, j]) => JSON.parse(j));
  const meta = (h) => ({ t: h.match(/<title>([^<]*)<\/title>/)[1], d: h.match(/<meta name="description" content="([^"]*)"/)[1] });
  repor();
  mexer('loja.json', legal);
  mexer('produtos/babygrow-com-nome.json', (o) => {
    o.i18n = { en: {
      nome: { t: 'Babygrow', h: hashDoTexto(o.nome), auto: true },
      resumo: { t: 'Soft cotton babygrow, personalised with the name you choose.', h: hashDoTexto(o.resumo), auto: true } } };
  });
  mexer('catalogo.json', (o) => {
    o.i18n = { en: {
      'seccoes.bebe.nome': { t: 'Baby', h: hashDoTexto('Bebé'), auto: true },
      'seccoes.bebe.bodies-e-babygrows.nome': { t: 'Bodies and babygrows', h: hashDoTexto('Bodies e babygrows'), auto: true } } };
  });
  const r = construir(['--producao', '--site=https://franjakids.com']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const A = 'https://franjakids.com';
  // a ficha em inglês: os dados estruturados na língua, com os endereços e o nome traduzidos
  const en = pagina('en/produtos/babygrow-com-nome/index.html');
  const prod = lds(en).find((j) => j['@type'] === 'Product');
  assert.equal(prod.inLanguage, undefined, 'o inLanguage só existe no WebSite (não é propriedade do Product)');
  assert.equal(prod.name, 'Babygrow');
  assert.equal(prod.description.startsWith('Soft cotton babygrow'), true);
  assert.equal(prod.category, 'Bodies and babygrows');
  assert.equal(prod.offers.url, `${A}/en/produtos/babygrow-com-nome/`);
  assert.equal(prod['@id'], `${A}/produtos/babygrow-com-nome/#produto`, 'o @id é o mesmo nas três línguas');
  assert.equal(prod.offers.price, '16.90');
  const bc = lds(en).find((j) => j['@type'] === 'BreadcrumbList');
  assert.equal(bc.inLanguage, undefined);
  assert.deepEqual(bc.itemListElement.map((i) => i.name), ['Home', 'Baby', 'Bodies and babygrows', 'Babygrow']);
  assert.deepEqual(bc.itemListElement.map((i) => i.item), [`${A}/en/`, `${A}/en/bebe/`, `${A}/en/bebe/bodies-e-babygrows/`, `${A}/en/produtos/babygrow-com-nome/`]);
  // o título e a descrição: a categoria em inglês, a descrição do resumo traduzido
  const m = meta(en);
  assert.ok(m.t.startsWith('Babygrow · Personalised babygrows with a name'), m.t);
  assert.ok(m.d.startsWith('Soft cotton babygrow, personalised with the name you choose.'), m.d);
  // sem tradução (francês), o nome e o resumo em português, mas o título da categoria e as migalhas em francês
  const fr = pagina('fr/produtos/babygrow-com-nome/index.html');
  assert.ok(meta(fr).t.startsWith('Babygrow · Babygrows personnalisés avec prénom'), meta(fr).t);
  assert.ok(meta(fr).d.includes('Franja Kids réalise votre pièce sur commande'), meta(fr).d);
  assert.equal(lds(fr).find((j) => j['@type'] === 'Product').offers.url, `${A}/fr/produtos/babygrow-com-nome/`);
  // português: como estava (o endereço sem prefixo), com a língua
  const pt = lds(pagina('produtos/babygrow-com-nome/index.html')).find((j) => j['@type'] === 'Product');
  assert.equal(pt.offers.url, `${A}/produtos/babygrow-com-nome/`);
  assert.equal(pt.inLanguage, undefined);
  // a página inicial: o título, o site e a loja na língua e no endereço dela
  for (const [pre, lang, titulo] of [['', 'pt-PT', 'Roupa e presentes personalizados para bebé'], ['en/', 'en', 'Personalised clothes and gifts for babies'], ['fr/', 'fr', 'Vêtements et cadeaux personnalisés pour bébé']]) {
    const h = pagina(`${pre}index.html`);
    assert.equal(meta(h).t, `Franja Kids · ${titulo}`);
    const site = lds(h).find((j) => j['@type'] === 'WebSite'), loja = lds(h).find((j) => j['@type'] === 'OnlineStore');
    assert.equal(site.inLanguage, lang); assert.equal(site.url, `${A}/${pre}`); assert.equal(loja.url, `${A}/${pre}`); assert.equal(loja.inLanguage, undefined);
    assert.equal(loja.hasMerchantReturnPolicy.merchantReturnLink, `${A}/${pre}trocas-e-devolucoes/`);
    assert.equal(loja.vatID, 'PT123456789');
  }
  // as listas: o título e a descrição escritos à mão, na língua
  assert.equal(meta(pagina('en/bebe/index.html')).t, 'Baby clothes, blankets and first outfit · Franja Kids');
  assert.equal(meta(pagina('en/bebe/index.html')).d, SEO.SECCOES.bebe.en.descricao);
  assert.equal(meta(pagina('fr/personalizados/babygrows/index.html')).t, 'Babygrows personnalisés avec prénom · Franja Kids');
  const lista = lds(pagina('fr/personalizados/babygrows/index.html')).find((j) => j['@type'] === 'BreadcrumbList');
  assert.deepEqual(lista.itemListElement.map((i) => i.item), [`${A}/fr/`, `${A}/fr/personalizados/`, `${A}/fr/personalizados/babygrows/`]);
  assert.equal(lista.itemListElement[0].name, 'Accueil');
  // as páginas que não entram no Google levam noindex nas três línguas
  for (const c of ['carrinho/', 'finalizar/', 'termos/', 'presentes/papas/']) for (const p of ['', 'en/', 'fr/']) assert.match(pagina(`${p}${c}index.html`), /<meta name="robots" content="noindex, follow">/, p + c);
});
teste('línguas: um produto de personalização obrigatória leva a política «sem devolução» com a ligação das trocas na língua da página', () => {
  const lds = (h) => [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map(([, j]) => JSON.parse(j));
  repor();
  mexer('loja.json', legal);
  mexer('produtos/babygrow-com-nome.json', (o) => { o.personalizacao = { rotulo: 'Nome', max: 20, obrigatoria: true }; });
  const r = construir(['--producao', '--site=https://franjakids.com']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  for (const [pre, ligacao] of [['', 'https://franjakids.com/trocas-e-devolucoes/'], ['en/', 'https://franjakids.com/en/trocas-e-devolucoes/'], ['fr/', 'https://franjakids.com/fr/trocas-e-devolucoes/']]) {
    const prod = lds(pagina(`${pre}produtos/babygrow-com-nome/index.html`)).find((j) => j['@type'] === 'Product');
    assert.equal(prod.offers.hasMerchantReturnPolicy.returnPolicyCategory, 'https://schema.org/MerchantReturnNotPermitted', pre);
    assert.equal(prod.offers.hasMerchantReturnPolicy.merchantReturnLink, ligacao, pre);
  }
});
teste('SEO: os títulos e as descrições escritos à mão cabem, e são de secções e categorias que existem', () => {
  for (const [id, seccao] of Object.entries(SEO.SECCOES)) {
    assert.ok(cat.seccoes.some((x) => x.id === id), `a secção ${id} não existe`);
    for (const [l, v] of [['pt', seccao], ['en', seccao.en], ['fr', seccao.fr]]) {
      assert.ok(v?.titulo, `${id}: sem título em ${l}`);
      assert.ok(`${v.titulo} · Franja Kids`.length <= 65, `${id}: o título em ${l} passa de 65`);
      assert.equal(Boolean(v.descricao), Boolean(seccao.descricao), `${id}: a descrição em ${l}`);
      if (v.descricao) assert.ok(v.descricao.length >= 50 && v.descricao.length <= 160, `${id}: a descrição em ${l} tem ${v.descricao.length}`);
    }
  }
  for (const l of ['pt', 'en', 'fr']) {
    for (const [k, t] of Object.entries(SEO.TITULOS[l])) {
      assert.ok(cat.categorias.includes(k), `a categoria ${k} não existe`);
      assert.ok(`${t} · Franja Kids`.length <= 65, `${l} ${k}: o título passa de 65`);
    }
    assert.ok(`Franja Kids · ${SEO.TITULO_INICIO[l]}`.length <= 65);
  }
  // o que o português tem, as outras línguas têm (menos o que ainda não está traduzido: os «Tapa-ovos»)
  assert.deepEqual(Object.keys(SEO.TITULOS.pt).filter((k) => !SEO.TITULOS.en[k]), ['personalizados/tapa-ovos']);
  assert.deepEqual(Object.keys(SEO.TITULOS.pt).filter((k) => !SEO.TITULOS.fr[k]), ['personalizados/tapa-ovos']);
  // francês: o espaço inseparável antes de : ; ! ? e dentro de « »
  const textosFr = [...Object.values(SEO.SECCOES).flatMap((v) => [v.fr?.titulo, v.fr?.descricao]), ...Object.values(SEO.TITULOS.fr), SEO.TITULO_INICIO.fr].filter(Boolean);
  assert.deepEqual(textosFr.filter((t) => / [!?:;»]|« /.test(t)), []);
  assert.equal(SEO.resumir('a '.repeat(100), 20), 'a a a a a a a a a…');
});
teste('modo online: o botão é «Encomendar e pagar»; as entregas sem portes aparecem sob consulta', () => {
  repor();
  mexer('loja.json', (o) => { legal(o); o.pagamentos.modo = 'online'; });
  const r = construir(['--producao']);
  assert.equal(r.status, 0, r.stderr + r.stdout);
  // a Stripe na privacidade: pagamentos online, e não só cartão (legal-comum 1.1.4, 1 dez 2026)
  assert.match(pagina('privacidade/index.html'), /— pagamentos online \(os dados de pagamento vão diretamente para a Stripe\)/);
  const fin = pagina('finalizar/index.html');
  assert.match(fin, />Encomendar e pagar</);
  assert.match(fin, /value="ilhas" data-preco="" data-sob-consulta>/);
  assert.match(fin, /value="continente" data-preco="3\.5" checked>/);
  assert.match(fin, /value="mao" data-preco="0">/);
  // o «Como funciona» e a página inicial dizem que se paga no site (em modo «encomenda», que se combina depois)
  assert.match(pagina('como-funciona/index.html'), /Podes realizar o pagamento diretamente no nosso site, através dos métodos disponíveis no momento da compra\./);
  assert.match(pagina('index.html'), /Confirma os teus dados e paga de forma simples e segura\./);
  assert.equal(JSON.parse(pagina('assets/catalogo.json')).modo, 'online');
  assert.match(pagina('privacidade/index.html'), /Stripe/);
  // os meios de pagamento (11 nov 2026): só os cinco ligados na Stripe, iguais no carrinho, no finalizar e nos termos
  const meios = (h) => [...(h.match(/<p class="pagamentos">([\s\S]*?)<\/p>/)?.[1] ?? '').matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(meios(fin), ['MB WAY', 'Multibanco', 'Cartão', 'Apple Pay', 'Google Pay', 'Pagamento seguro pela Stripe']);
  assert.deepEqual(meios(pagina('carrinho/index.html')).slice(0, 5), ['MB WAY', 'Multibanco', 'Cartão', 'Apple Pay', 'Google Pay']);
  const termos = pagina('termos/index.html');
  // (22 nov 2026) no modo online, um só email: a confirmação, quando o pagamento entra
  assert.match(termos, /Assim que o pagamento entra, recebe por email a confirmação da encomenda, com o resumo, as condições de desistência e a ligação para os termos e condições\./);
  assert.doesNotMatch(termos, /aviso de recepção|outro email quando o pagamento entrar/);
  assert.match(termos, /Paga-se por MB WAY, Multibanco, cartão, Apple Pay ou Google Pay, através da Stripe, no fim da encomenda\. Com Multibanco, a encomenda só avança depois de a referência ser paga/);
  assert.doesNotMatch(termos + fin, /MB WAY ou cartão/);
});
teste('línguas: em modo online, o botão da encomenda, os meios de pagamento e o 3.º passo em inglês e em francês', () => {
  // (a construção do teste anterior: produção, em modo online)
  const meios = (h) => [...(h.match(/<p class="pagamentos">([\s\S]*?)<\/p>/)?.[1] ?? '').matchAll(/<span>([^<]+)<\/span>/g)].map((m) => m[1]);
  const en = pagina('en/finalizar/index.html'), fr = pagina('fr/finalizar/index.html');
  assert.match(en, /type="submit" data-enviar>Order and pay<\/button>/);
  assert.match(fr, /type="submit" data-enviar>Commander et payer<\/button>/);
  assert.deepEqual(meios(en), ['MB WAY', 'Multibanco', 'Card', 'Apple Pay', 'Google Pay', 'Secure payment with Stripe']);
  assert.deepEqual(meios(pagina('fr/carrinho/index.html')), ['MB WAY', 'Multibanco', 'Carte', 'Apple Pay', 'Google Pay']);
  assert.match(pagina('en/index.html'), /<h3>Place your order<\/h3><p>Confirm your details and pay simply and securely\.<\/p>/);
});
teste('neutraliza: categoria que não existe esconde o produto; fotografia em falta só sai da ficha', () => {
  repor();
  mexer('produtos/manta-remalhada.json', (o) => { o.categorias = ['nao/existe']; });
  mexer('produtos/box-franja.json', (o) => { o.fotos.push('nao-ha-esta'); });
  const r = construir();
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.ok(!fs.existsSync(path.join(SAIDA, 'produtos/manta-remalhada')));
  assert.match(r.stdout, /::warning title=Produtos › Manta remalhada::Nenhuma das categorias do produto existe no site/);
  assert.doesNotMatch(pagina('produtos/box-franja/index.html'), /nao-ha-esta/);
});
teste('bloqueia: um produto que não se lê e as zonas mexidas param a publicação', () => {
  repor();
  fs.writeFileSync(path.join(CONTEUDO, 'produtos/box-franja.json'), '{ "nome": "Box" ');
  let r = construir();
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /::error title=Produtos › box-franja::O ficheiro deste produto não se consegue ler/);
  repor();
  mexer('loja.json', (o) => { o.entrega.zonas.pop(); });
  r = construir();
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /::error title=Dados da loja › Entregas e portes::As zonas de entrega/);
});
teste('imagens: uma fotografia sem descrição pára, com a anotação', () => {
  repor();
  fs.copyFileSync(path.join(COPIA, 'media/fotos/donas.jpg'), path.join(COPIA, 'media/fotos/sem-descricao.jpg'));
  const r = imagens(['--verificar']);
  fs.rmSync(path.join(COPIA, 'media/fotos/sem-descricao.jpg'));
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /::error title=Fotografias::a fotografia «sem-descricao» não tem descrição/);
});

teste('sitemap: a data de cada página é a do último commit que mudou o que ela mostra; sem o git, não há data', () => {
  repor();
  let r = construir(['--site=https://franjakids.com']);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(fs.readFileSync(path.join(SAIDA, 'sitemap.xml'), 'utf8'), /<lastmod>/);
  const git = (args, data) => spawnSync('git', ['-c', 'user.name=Ensaio', '-c', 'user.email=ensaio@exemplo.pt', '-c', 'commit.gpgsign=false', ...args], { cwd: COPIA, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_DATE: data, GIT_COMMITTER_DATE: data } });
  assert.equal(git(['init', '-q']).status, 0);
  git(['add', '-A']);
  assert.equal(git(['commit', '-qm', 'tudo'], '2026-01-02T10:00:00Z').status, 0);
  mexer('produtos/manta-remalhada.json', (o) => { o.resumo = 'Outro resumo, só para mudar a data desta manta.'; });
  git(['add', '-A']);
  assert.equal(git(['commit', '-qm', 'a manta'], '2026-03-04T10:00:00Z').status, 0);
  r = construir(['--site=https://franjakids.com']);
  assert.equal(r.status, 0, r.stderr);
  const mapa = fs.readFileSync(path.join(SAIDA, 'sitemap.xml'), 'utf8');
  const data = (c) => mapa.match(new RegExp(`<loc>https://franjakids\\.com${c}</loc><lastmod>([^<]+)</lastmod>`))?.[1] ?? '';
  assert.match(data('/produtos/manta-remalhada/'), /^2026-03-04T10:00:00/);
  assert.match(data('/en/produtos/manta-remalhada/'), /^2026-03-04T10:00:00/, 'o lastmod em inglês é o do português');
  assert.match(data('/fr/produtos/box-franja/'), /^2026-01-02T10:00:00/);
  assert.match(data('/bebe/'), /^2026-03-04T10:00:00/, 'a linha mostra a manta');
  assert.match(data('/produtos/box-franja/'), /^2026-01-02T10:00:00/);
  assert.match(data('/como-funciona/'), /^2026-01-02T10:00:00/);
  fs.rmSync(path.join(COPIA, '.git'), { recursive: true, force: true });
});

// ---------------------------------------------------------------- o site.js e o Worker do site (11 nov 2026)
console.log('site.js e worker/www.js');
const SITE_JS = fs.readFileSync(path.join(RAIZ, 'assets/js/site.js'), 'utf8');
const SITE_JS2 = () => fs.readFileSync(path.join(RAIZ, 'assets/js/site.js'), 'utf8');
const CONTAS_JS = fs.readFileSync(path.join(RAIZ, 'worker/encomendas/contas.js'), 'utf8');
// um bocado do site.js, tirado pelo nome e posto a correr aqui (o site.js é um script sem módulos)
const pedaco = (re, de = SITE_JS) => { const m = de.match(re); assert.ok(m, `não encontrei ${re}`); return m[1]; };
teste('seletor de línguas: ao trocar de língua a pesquisa e a âncora seguem (obrigado, procurar)', () => {
  const comOResto = new Function(`return ${pedaco(/const comOResto = (\(href, resto\) => \([^\n]*\));\n/)}`)();
  assert.equal(comOResto('/en/obrigado/', '?e=FK-1&c=abc'), '/en/obrigado/?e=FK-1&c=abc');
  assert.equal(comOResto('/fr/procurar/', '?q=body#x'), '/fr/procurar/?q=body#x');
  assert.equal(comOResto('/en/', ''), '/en/', 'sem consulta, a ligação fica como está');
  assert.match(SITE_JS, /\$\$\('\.linguas a\[href\]'\)\.forEach\(\(a\) => a\.setAttribute\('href', comOResto\(a\.getAttribute\('href'\), location\.search \+ location\.hash\)\)\);/);
});
await teste('finalizar: as regras dos campos são as do Worker (o que passa no site não é recusado depois do envio)', async () => {
  const C = await import('../worker/encomendas/contas.js');
  assert.ok(SITE_JS.includes(`const RE_EMAIL = /${R.RE_EMAIL.source}/;`), 'o RE_EMAIL do site.js é o de regras.mjs');
  assert.ok(SITE_JS.includes(`const MAX_EMAIL = ${R.TAMANHOS.email};`));
  assert.ok(SITE_JS.includes(`const MAX_CP_ESTRANGEIRO = ${C.MAX_CP_ESTRANGEIRO};`));
  assert.equal(pedaco(/const RE_CP = (\/.+?\/);/), pedaco(/const RE_CP = (\/.+?\/);/, CONTAS_JS));
  // as duas frases do código postal: o site.js diz-as pela função T (na língua da página); o português é o do Worker
  for (const [f, k] of [['cpEDasIlhas', 'CP_E_DAS_ILHAS'], ['cpEDoContinente', 'CP_E_DO_CONTINENTE']]) assert.equal(pedaco(new RegExp(`const ${f} = \\(\\) => T\\(('[^']+')\\);`)), pedaco(new RegExp(`const ${k} = ('[^']+');`), CONTAS_JS), k);
  const nif = new Function('nif', pedaco(/const nifValido = \(nif\) => \{([\s\S]*?)\n {4}\};/));
  for (const n of ['123456789', '123456780', '023456789', '501964843', '501964842', '999999990', '12345678', '1234567890', '', 'abcdefghi']) assert.equal(nif(n), R.nifValido(n), `NIF ${n}`);
  // o telemóvel: de 9 a 15 algarismos, como o telefoneValido do Worker
  const tel = new Function('v', 'T', `return (${pedaco(/telemovel: (\(v\) => \{[^\n]*?\}),\n/)})(v) === ''`);
  for (const t of ['912345678', '+351 912 345 678', '(+351) 912.345-678', '1234567890123456', '91234567', 'visita evil.example 912345678']) assert.equal(tel(t, (x) => x), C.telefoneValido(t), t);
});
teste('carrinho guardado: uma linha estragada não parte o site; a quantidade é sempre um inteiro de 1 a 20', () => {
  const limpa = new Function('MAX_QTD', `return ${pedaco(/const linhaLimpa = (\(i\) => \{[\s\S]*?\n {2}\});/)}`)(20);
  assert.equal(limpa(null), null);
  assert.equal(limpa('x'), null);
  assert.equal(limpa({ qtd: 2 }), null);
  const q = (qtd) => limpa({ slug: 'a', qtd }).qtd;
  assert.deepEqual([q('2'), q(-5), q(1000), q(1.5), q(undefined), q(0), q(Infinity), q('abc')], [2, 1, 20, 1, 1, 1, 20, 1]);
  assert.deepEqual(limpa({ slug: 'a', qtd: 1, opcoes: ['x'], texto: 7, personalizar: 'sim', tamanho: 3 }), { slug: 'a', opcoes: {}, texto: '', personalizar: false, qtd: 1 });
  assert.deepEqual(limpa({ slug: 'a', qtd: 1, opcoes: { Desenho: 'Menina', Mau: 3 }, cor: 'Rosa' }).opcoes, { Desenho: 'Menina' });
});
await teste('o número do carrinho no <head> conta como o site.js, mesmo com o guardado estragado', async () => {
  const vm = await import('node:vm');
  repor();
  assert.equal(construir().status, 0);
  const script = pedaco(/<script>(\/\* o número do carrinho[\s\S]*?)<\/script>/, pagina('index.html'));
  const conta = (guardado) => {
    const b = { textContent: '', hidden: true };
    vm.runInNewContext(script, { localStorage: { getItem: () => guardado }, document: { querySelector: () => b } });
    return b.textContent;
  };
  assert.equal(conta('[null,{"slug":"a","qtd":"2"},{"slug":"b","qtd":-5},{"qtd":4}]'), 3);
  assert.equal(conta('{}'), '');
  assert.equal(conta('lixo'), '');
});
await teste('o cartão de partilha diz a altura da fotografia que o imagens.py escreve (o round do Python)', async () => {
  const { alturaReduzida } = await import('../src/layout.mjs');
  const casos = [[2, 1, 1], [2, 3, 1], [1528, 1000, 1080], [6000, 9000, 1080], [2000, 1307, 1080]];
  for (let i = 0; i < 200; i++) casos.push([400 + ((i * 7919) % 5000), 300 + ((i * 104729) % 5000), 360 + ((i * 31) % 1080)]);
  const py = spawnSync(PYTHON, ['-c', 'import sys, json\nprint(json.dumps([round(a * w / l) for l, a, w in json.loads(sys.argv[1])]))', JSON.stringify(casos)], { encoding: 'utf8' });
  assert.equal(py.status, 0, py.stderr);
  assert.deepEqual(casos.map(([l, a, w]) => alturaReduzida(l, a, w)), JSON.parse(py.stdout));
});
teste('a página 404 não tem morada própria; o favicon.ico existe; o .nojekyll já não', () => {
  assert.doesNotMatch(pagina('404.html'), /rel="canonical"|og:url/);
  assert.ok(fs.existsSync(path.join(SAIDA, 'favicon.ico')));
  assert.ok(!fs.existsSync(path.join(SAIDA, '.nojekyll')));
  // o endereço do ícone leva a versão dele: sem ela, o Chrome fica cerca de uma semana com o antigo
  for (const p of ['index.html', '404.html']) for (const n of ['icone-32', 'icone-180']) assert.match(pagina(p), new RegExp(`href="/assets/marca/${n}\\.png\\?v=[0-9a-f]{8}"`), `${p}: ${n}`);
  // o logótipo como cartão de partilha leva as medidas (a fotografia já levava)
  // sem fotografia própria, o cartão com o logótipo (1200×630; o SEO de 22 nov 2026)
  assert.match(pagina('carrinho/index.html'), /og:image" content="[^"]+\/franjakids-[0-9a-f]{10}-partilha\.jpg">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">/);
});
teste('listagens: o 1.º cartão carrega com prioridade, os 4 primeiros sem esperar; a contagem é o h2', () => {
  const h = pagina('bebe/index.html');
  const imgs = [...h.matchAll(/<a class="cartao"[\s\S]*?<img ([^>]+)>/g)].map((m) => m[1]);
  assert.ok(imgs.length >= 2, 'há cartões');
  assert.match(imgs[0], /fetchpriority="high"/);
  assert.doesNotMatch(imgs.slice(0, 4).join('\n'), /loading="lazy"/);
  assert.ok(imgs.slice(4).every((i) => /loading="lazy"/.test(i)));
  assert.match(h, /<h2 class="contagem">\d+ artigos?<\/h2>/);
  assert.match(pagina('finalizar/index.html'), /<input type="checkbox" id="termos" name="termos"/);
});
await teste('worker/www.js: segurança em todas as respostas; um ano de cache só no que tem o resumo no nome', async () => {
  const { cacheDe, comCabecalhos } = await import('../worker/www.js');
  const u = (c) => new URL('https://franjakids.com' + c);
  const ANO = 'public, max-age=31536000, immutable';
  assert.equal(cacheDe(u('/assets/img/babetes-promovidos-1-8e1f37fbad-1080.avif')), ANO);
  assert.equal(cacheDe(u('/assets/img/grande-babetes-promovidos-1.webp')), null, 'as do painel têm o nome fixo');
  assert.equal(cacheDe(u('/assets/css/site.css?v=1a2b3c4d')), ANO);
  assert.equal(cacheDe(u('/assets/css/site.css')), null);
  assert.equal(cacheDe(u('/assets/catalogo.json')), null);
  assert.equal(cacheDe(u('/produtos/manta-remalhada/')), null);
  assert.match(cacheDe(u('/assets/fontes/figtree-400-700.woff2')), /max-age=2592000/);
  const r = comCabecalhos(new Response('ola', { status: 200, headers: { 'Content-Type': 'text/html' } }), u('/assets/img/x-0123456789-360.webp'));
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Cache-Control'), ANO);
  assert.equal(r.headers.get('Content-Type'), 'text/html');
  for (const k of ['Strict-Transport-Security', 'X-Content-Type-Options', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy']) assert.ok(r.headers.get(k), k);
  assert.match(r.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
  // a 404 servida pelo nome responde 404, e um 304 não ganha cache nova
  assert.equal(comCabecalhos(new Response('x'), u('/404'), 404).status, 404);
  assert.equal(comCabecalhos(new Response(null, { status: 304 }), u('/assets/img/x-0123456789-360.webp')).headers.get('Cache-Control'), null);
});
await teste('worker/www.js: a página 404 de cada língua, pedida pelo nome, responde 404 (e é a da língua)', async () => {
  const www = (await import('../worker/www.js')).default;
  // os ficheiros falsos: tudo existe (200)
  const pedidas = [];
  const env = { ASSETS: { fetch: async (r) => { pedidas.push(new URL(r.url).pathname); return new Response('<h1>404</h1>', { status: 200, headers: { 'Content-Type': 'text/html' } }); } } };
  const estado = async (c) => (await www.fetch(new Request('https://franjakids.com' + c), env)).status;
  for (const c of ['/404', '/404.html', '/en/404', '/en/404.html', '/fr/404', '/fr/404.html']) assert.equal(await estado(c), 404, c);
  assert.deepEqual(pedidas, ['/404', '/404', '/en/404', '/en/404', '/fr/404', '/fr/404']);
  // as outras moradas seguem como vêm
  for (const c of ['/en/', '/fr/produtos/box-franja/', '/de/404', '/en/404/x']) assert.equal(await estado(c), 200, c);
});

// ---------------------------------------------------------------- o stock (11 nov 2026)
console.log('stock');
await teste('stock: um produto esgotado fica no site com «Esgotado» e sem compra; um tamanho ou uma cor esgotada não se escolhe; o catálogo e as regras recusam', () => {
  repor();
  mexer('produtos/manta-remalhada.json', (o) => { o.esgotado = true; });
  mexer('produtos/babygrow-com-nome.json', (o) => { o.tamanhosEsgotados = ['1 mês']; o.cores[0].esgotado = true; });
  const r = construir();
  assert.equal(r.status, 0, r.stderr);
  const manta = pagina('produtos/manta-remalhada/index.html');
  assert.match(manta, /data-esgotado/);
  assert.doesNotMatch(manta, /Adicionar ao carrinho/);
  assert.match(manta, /class="ficha__esgotado">Esgotado/);
  assert.match(manta, /"availability":"https:\/\/schema\.org\/OutOfStock"/);
  assert.match(pagina('bebe/index.html'), /cartao__selo--esgotado">Esgotado/);
  const bg = pagina('produtos/babygrow-com-nome/index.html');
  assert.match(bg, /value="1 mês"[^>]*disabled/);
  assert.doesNotMatch(bg, /value="3 meses"[^>]*disabled/);
  assert.match(bg, /value="Rosa"[^>]*disabled/);
  assert.match(bg, /value="Azul"[^>]*checked/, 'marcada à partida: a primeira cor que não está esgotada');
  assert.match(bg, /"availability":"https:\/\/schema\.org\/InStock"/, 'esgotados só um tamanho e uma cor: o produto continua à venda');
  const c = JSON.parse(pagina('assets/catalogo.json'));
  assert.equal(c.produtos['manta-remalhada'].esgotado, true);
  assert.deepEqual(c.produtos['babygrow-com-nome'].tamanhosEsgotados, ['1 mês']);
  assert.equal(c.produtos['babygrow-com-nome'].cores[0].esgotado, true);
  assert.equal(c.produtos['babygrow-com-nome'].esgotado, undefined);
  const bgc = c.produtos['babygrow-com-nome'];
  assert.equal(R.conferirEscolha(c.produtos['manta-remalhada'], { cor: 'Areia' }).campo, 'produto');
  assert.equal(R.conferirEscolha(bgc, { tamanho: '1 mês', cor: 'Azul' }).campo, 'tamanho');
  assert.equal(R.conferirEscolha(bgc, { tamanho: '3 meses', cor: 'Rosa' }).campo, 'cor');
  assert.equal(R.conferirEscolha(bgc, { tamanho: '3 meses', cor: 'Azul' }).ok, true);
  // todas as cores esgotadas: o produto inteiro está esgotado
  assert.equal(R.esgotadoDe({ ...bgc, cores: bgc.cores.map((x) => ({ ...x, esgotado: true })) }), true);
  repor();
});
await teste('stock: as regras do painel — «esgotado» é sim ou não; os tamanhos esgotados, uma lista', () => {
  const bg = produto('babygrow-com-nome');
  const chaves = (a) => R.problemasDoArtigo(a, { nome: 'babygrow-com-nome.json', catalogo: cat }).map((p) => p.chave);
  assert.ok(!chaves({ ...bg, esgotado: true, tamanhosEsgotados: ['1 mês'] }).some((k) => /esgotad/i.test(k)));
  assert.ok(chaves({ ...bg, esgotado: 'sim' }).some((k) => k.endsWith(':esgotado')));
  assert.ok(chaves({ ...bg, tamanhosEsgotados: '1 mês' }).some((k) => k.endsWith(':tamanhosEsgotados')));
});
/* O STOCK DO CONJUNTO (9 dez 2026; o Samuel: «esgotaram os nossos bodys 0 … tem que entrar em cada 1 dos artigos para
   pôr os 0 esgotados… Há maneira de pôr todos duma vez?»): os bodies são todos feitos no mesmo body liso, e quando
   acaba um tamanho acaba em todos. O conjunto de tamanhos do catálogo leva `esgotados`, e esse tamanho fica esgotado
   em todos os produtos que usam o conjunto, somado aos do próprio produto. */
await teste('stock do conjunto: um tamanho esgotado no conjunto de tamanhos esgota-o em todos os produtos que o usam', () => {
  const com = (esgotados) => { const o = structuredClone(catalogo); o.tamanhos.babygrow.esgotados = esgotados; return R.catalogoDe(o); };
  const c1 = com(['1 mês', 'não existe']);
  assert.deepEqual(c1.tamanhosEsgotados.babygrow, ['1 mês'], 'só os tamanhos que o conjunto tem');
  assert.deepEqual(c1.tamanhosEsgotados.body, []);
  const bg = produto('babygrow-com-nome');
  const ts = R.tamanhosDe(bg, c1);
  assert.deepEqual(R.tamanhosEsgotadosDe(bg, ts, c1), ['1 mês']);
  assert.deepEqual(R.tamanhosEsgotadosDe({ ...bg, tamanhosEsgotados: ['0 meses'] }, ts, c1), ['0 meses', '1 mês'], 'os do produto juntam-se aos do conjunto, pela ordem dos tamanhos');
  assert.deepEqual(R.tamanhosEsgotadosDe(bg, ts), [], 'sem o catálogo, só os do produto');
  assert.equal(R.conferirEscolha(bg, { tamanho: '1 mês', cor: 'Azul' }, c1).campo, 'tamanho');
  assert.equal(R.conferirEscolha(bg, { tamanho: '3 meses', cor: 'Azul' }, c1).ok, true);
  assert.equal(R.esgotadoDe(bg, c1), false);
  assert.equal(R.esgotadoDe(bg, com(['0 meses', '1 mês', '3 meses'])), true, 'todos os tamanhos esgotados no conjunto: o produto está esgotado');
  // o «desde»: sem os tamanhos sem acréscimo (esgotados no conjunto), o preço mais baixo leva o acréscimo do que sobra
  const c2 = com(['0 meses', '1 mês']);
  const comAcrescimo = { ...bg, suplementosTamanho: { '3 meses': 2 } };
  assert.equal(R.precoMinimo(comAcrescimo, R.tamanhosDe(comAcrescimo, c2), c2), 18.9);
  assert.equal(R.precoMinimo(comAcrescimo, R.tamanhosDe(comAcrescimo, c2)), 16.9, 'sem o catálogo, só os do produto');
  // as regras do painel: uma lista de textos; o resto avisa
  const problemas = (esgotados) => { const o = structuredClone(catalogo); o.tamanhos.babygrow.esgotados = esgotados; return R.problemasDoCatalogo(o).map((p) => p.chave).filter((k) => k.includes('esgotados')); };
  assert.deepEqual(problemas(['1 mês']), []);
  assert.deepEqual(problemas([]), []);
  assert.deepEqual(problemas('1 mês'), ['catalogo:tamanhos.babygrow.esgotados']);
  assert.deepEqual(problemas([1]), ['catalogo:tamanhos.babygrow.esgotados']);
});
await teste('stock do conjunto: no site, o tamanho esgotado no conjunto fica riscado em todos os produtos com esses tamanhos; o catálogo publicado (o carrinho e o Worker) já o traz em cada um', () => {
  repor();
  mexer('catalogo.json', (o) => { o.tamanhos.body.esgotados = ['0-3 meses']; });
  // os outros tamanhos com acréscimo: o «desde» passa a ser o do mais barato que ainda se compra
  mexer('produtos/body-dad-mini.json', (o) => { o.suplementosTamanho = { '3-6 meses': 1, '6-9 meses': 1, '9-12 meses': 1, '12-18 meses': 1, '18-24 meses': 1 }; });
  mexer('produtos/body-preparem-o-colinho.json', (o) => { o.preco = 12; });
  const r = construir();
  assert.equal(r.status, 0, r.stderr);
  const dad = pagina('produtos/body-dad-mini/index.html');
  assert.match(dad, /value="0-3 meses"[^>]*disabled/);
  assert.doesNotMatch(dad, /value="3-6 meses"[^>]*disabled/);
  assert.match(dad, /<p class="ficha__preco">15,90/, 'o preço da ficha é o do tamanho mais barato que se compra');
  assert.match(pagina('produtos/body-preparem-o-colinho/index.html'), /value="0-3 meses"[^>]*disabled/, 'e no outro produto com os mesmos tamanhos');
  const c = JSON.parse(pagina('assets/catalogo.json'));
  assert.deepEqual(c.produtos['body-dad-mini'].tamanhosEsgotados, ['0-3 meses']);
  assert.deepEqual(c.produtos['body-preparem-o-colinho'].tamanhosEsgotados, ['0-3 meses']);
  assert.equal(R.conferirEscolha(c.produtos['body-dad-mini'], { tamanho: '0-3 meses' }).campo, 'tamanho');
  assert.equal(R.conferirEscolha(c.produtos['body-dad-mini'], { tamanho: '3-6 meses' }).ok, true);
  repor();
});

await teste('aviso de stock: com o Worker, o produto esgotado pede o email; numa escolha esgotada, a abrir, com a lista do que acabou', () => {
  repor();
  mexer('produtos/manta-remalhada.json', (o) => { o.esgotado = true; });
  mexer('produtos/babygrow-com-nome.json', (o) => { o.tamanhosEsgotados = ['1 mês']; o.cores[0].esgotado = true; });
  let r = construir();
  assert.equal(r.status, 0, r.stderr);
  // sem o Worker (a pré-visualização) não há para onde mandar o pedido: fica a mensagem
  assert.doesNotMatch(pagina('produtos/manta-remalhada/index.html'), /data-aviso-stock/);
  assert.match(pagina('produtos/manta-remalhada/index.html'), /Perguntar por mensagem/);
  r = construir(['--api=https://franjakids-encomendas.exemplo.workers.dev']);
  assert.equal(r.status, 0, r.stderr);
  const manta = pagina('produtos/manta-remalhada/index.html');
  assert.match(manta, /<section class="aviso-stock" aria-labelledby="t-aviso" data-esgotado><h2 id="t-aviso">Esgotado: avisa-me quando voltar<\/h2>/);
  assert.doesNotMatch(manta, /<p class="aviso" data-esgotado>/, 'o aviso de stock já diz que está esgotado');
  assert.match(manta, /data-aviso-stock data-aviso-produto="manta-remalhada"/);
  assert.doesNotMatch(manta, /id="aviso-variante"|Perguntar por mensagem/);
  assert.match(manta, /<input id="aviso-email" name="email" type="email" autocomplete="email" required/);
  assert.match(manta, /depois apagamo-lo \(e ao fim de 6 meses, se não voltar\)/);
  const bg = pagina('produtos/babygrow-com-nome/index.html');
  assert.match(bg, /<details class="aviso-stock"><summary>Esgotado o que procuras\? <span>Avisamos-te quando voltar\.<\/span><\/summary>/);
  const opcoes = [...bg.match(/<select id="aviso-variante"[^]*?<\/select>/)[0].matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map((m) => [JSON.parse(m[1].replace(/&quot;/g, '"')), m[2]]);
  assert.deepEqual(opcoes, [[{ grupo: 'Tamanho', valor: '1 mês' }, 'Tamanho 1 mês'], [{ grupo: 'Cor', valor: 'Rosa' }, 'Cor Rosa']]);
  // o aviso fica fora do formulário da compra (um formulário não pode estar dentro de outro)
  assert.ok(bg.indexOf('data-aviso-stock') > bg.indexOf('</form>'));
  assert.doesNotMatch(pagina('produtos/box-franja/index.html'), /aviso-stock/);
  repor();
});
await teste('preço por tamanho: a ficha mostra o acréscimo, o catálogo publicado leva-o, e o carrinho faz a conta das regras', () => {
  repor();
  const tb = cat.tamanhos[produto('body-dad-mini').tamanhos];
  const ultimo = tb[tb.length - 1];
  mexer('produtos/body-dad-mini.json', (o) => { o.suplementosTamanho = { [ultimo]: 2.5 }; });
  const r = construir();
  assert.equal(r.status, 0, r.stderr);
  assert.match(pagina('produtos/body-dad-mini/index.html'), new RegExp(`value="${ultimo}" data-suplemento="2\\.5"><span>${ultimo} <small>\\+2,50 €</small>`));
  const c = JSON.parse(pagina('assets/catalogo.json'));
  assert.deepEqual(c.produtos['body-dad-mini'].suplementosTamanho, { [ultimo]: 2.5 });
  assert.equal(c.produtos['manta-remalhada'].suplementosTamanho, undefined);
  // o carrinho do site (site.js, unidade) e o Worker (R.conferirEscolha) cobram o mesmo em todos os tamanhos
  const unidade = new Function('cents', `return ${pedaco(/const unidade = (\(i, cat\) => \{[\s\S]*?\n {2}\});/, SITE_JS2())}`)((v) => Math.round(v * 100));
  const pub = { produtos: { 'body-dad-mini': c.produtos['body-dad-mini'] } };
  for (const t of tb) assert.equal(unidade({ slug: 'body-dad-mini', tamanho: t, opcoes: {} }, pub), R.conferirEscolha(c.produtos['body-dad-mini'], { tamanho: t }).unidade_cents, t);
  assert.equal(unidade({ slug: 'body-dad-mini', tamanho: ultimo, opcoes: {} }, pub), 1490 + 250);
  // com os tamanhos sem acréscimo esgotados, o preço anunciado é o mais baixo que se paga: no cartão, na ficha, no
  // total da ficha e no Google (a revisão de 20 nov 2026: anunciava-se 14,90 € que já não se podia pagar)
  repor();
  mexer('produtos/body-dad-mini.json', (o) => { o.suplementosTamanho = Object.fromEntries(tb.slice(1).map((t) => [t, 2.5])); o.tamanhosEsgotados = [tb[0]]; });
  assert.equal(construir(['--producao', '--site=https://franjakids.com']).status, 1, 'sem os dados legais, a produção pára (a pré-visualização chega)');
  assert.equal(construir().status, 0);
  const f2 = pagina('produtos/body-dad-mini/index.html');
  assert.match(f2, /<p class="ficha__preco">17,40 €<\/p>/);
  assert.match(f2, /Total: <strong data-total>17,40 €<\/strong>/);
  assert.match(f2, /"price":"17\.40"/);
  assert.match(pagina('personalizados/bodies/index.html'), /<h3>Body[^<]*<\/h3><p class="cartao__preco">desde 17,40 €<\/p>/);
  repor();
});
await teste('textos da loja: o «Como funciona», os «Envios e prazos», as «Informações legais» e as páginas novas do «Sobre Nós»', () => {
  repor();
  assert.equal(construir().status, 0);
  const cf = pagina('como-funciona/index.html');
  for (const t of ['1. Escolhe o teu favorito', '2. Personaliza ao teu gosto', '3. Finaliza a tua encomenda', '4. Recebe com carinho']) assert.ok(cf.includes(`<h2>${t}</h2>`), t);
  assert.match(cf, /<h2>Precisas da tua encomenda para uma data especial\? <span class="coracao" aria-hidden="true">♡<\/span><\/h2>/);
  assert.match(cf, /o prazo habitual de produção é de 1 a 2 semanas, mais o tempo do envio\./);
  assert.match(cf, /<a class="botao botao--cheio" href="https:\/\/ig\.me\/m\/franjakids">Fala connosco no Instagram <span class="coracao" aria-hidden="true">♡<\/span><\/a>/);
  assert.match(cf, /A encomenda fica feita quando carregas em «Enviar encomenda»/, 'em modo «encomenda», o pagamento combina-se depois');
  const env = pagina('envios/index.html');
  assert.match(env, /Na Franja Kids, cada encomenda é preparada com todo o cuidado e carinho, para que chegue até ti da melhor forma possível\. <span class="coracao" aria-hidden="true">♡<\/span>/);
  assert.match(env, /Os artigos não personalizados são preparados para envio em 2 a 3 dias úteis\./);
  assert.match(env, /<h2>Levantamento em mão em Valongo<\/h2>/);
  assert.match(env, /<li>União Europeia: 8,00 €\.<\/li>/);
  assert.match(env, /<li>Restantes países: sob consulta\.<\/li>/);
  assert.match(env, /<li>Levantamento em mão em Valongo: gratuito\.<\/li><li>Restantes países: sob consulta\.<\/li>/, 'a lista da loja: o levantamento antes dos restantes países');
  assert.match(env, /Os prazos de transporte acrescem aos prazos de produção ou preparação\./);
  assert.match(env, /Envios para o resto do mundo/);
  assert.match(env, /taxas alfandegárias/);
  const il = pagina('informacoes-legais/index.html');
  assert.match(il, /<dt>Nome comercial<\/dt><dd>Franja Kids<\/dd>/);
  assert.match(il, /<dt>Titular da atividade<\/dt><dd>\[por confirmar: nome do titular\]<\/dd>/);
  for (const t of ['NIF', 'Morada', 'Email']) assert.ok(il.includes(`<dt>${t}</dt>`), t);
  assert.match(pagina('como-personalizar/index.html'), /<h1 id="t-pagina">Como personalizar<\/h1>/);
  const pf = pagina('perguntas-frequentes/index.html');
  assert.match(pf, /<h2>Posso levantar a minha encomenda em mão\?<\/h2>/);
  assert.match(pf, /Enviamos para países da União Europeia, com portes de 8,00 €\./);
  // os termos dizem os prazos e o que é sob consulta
  const t = pagina('termos/index.html');
  assert.match(t, /os outros artigos são preparados para envio em 2 a 3 dias úteis\. A página de cada artigo diz o prazo dele, e os prazos de transporte acrescem a estes\./);
  assert.match(t, /Para os Açores e a Madeira, e para os restantes países, os portes e o prazo são sob consulta, e a encomenda não se faz no site\./);
  // (a revisão de 20 nov 2026) o pagamento combinado por «você»; a confirmação diz o que o email leva; o telefone com o custo
  assert.match(t, /O pagamento é combinado consigo depois de confirmarmos a encomenda/);
  // (22 nov 2026) os emails tal como o Worker os manda: no modo «encomenda», o resumo logo e outro quando o pagamento entrar
  assert.match(t, /Recebe logo por email o resumo da encomenda, com as condições de desistência e a ligação para os termos e condições, e outro email quando o pagamento entrar\./);
  assert.doesNotMatch(t, /em anexo|até no próprio dia|combinamos contigo|aviso de recepção/);
  // a ficha diz o prazo da peça: a personalizada, o de produção; a sem personalização, o de preparação
  assert.match(pagina('produtos/manta-remalhada/index.html'), /Sai em 2 a 3 dias úteis\. Depois, até /);
  assert.match(pagina('produtos/body-dad-mini/index.html'), /Fazemos por encomenda em 1 a 2 semanas\. Depois, até [^.]+ por CTT no continente, ou levantamento em mão em Valongo, sem portes\./);
  assert.match(pagina('produtos/box-franja/index.html'), /Sem personalização, sai em 2 a 3 dias úteis; com personalização, em 1 a 2 semanas\./);
  // o Google: a manta não se faz por encomenda; o body sim
  assert.match(pagina('produtos/manta-remalhada/index.html'), /<meta name="description" content="[^"]*Da Franja Kids, com envio para todo o país\.">/);
  // o formulário de livre resolução sem o marcador (os dados da loja entram quando os há), e sem o «feito à mão» que nenhuma ficha descreve
  const tr = pagina('trocas-e-devolucoes/index.html');
  assert.doesNotMatch(tr, /descrevem-se na ficha/);
});

await teste('o texto da loja de 21 nov 2026: as perguntas frequentes e os contactos, com os prazos, os portes e os contactos dos dados', () => {
  repor();
  mexer('loja.json', (o) => { legal(o); o.empresa.telefone = '+351 910 000 000'; o.entrega.zonas[1].portes = 5.5; });
  let r = construir();
  assert.equal(r.status, 0, r.stderr);
  let pf = pagina('perguntas-frequentes/index.html');
  assert.match(pf, /<p>Encontra aqui as respostas às dúvidas mais comuns sobre encomendas, personalizações, pagamentos e envios\. Se precisares de ajuda, estamos sempre por perto! <span class="coracao" aria-hidden="true">♡<\/span><\/p>/);
  // os portes pela ordem da loja, o continente numa linha só com os portes grátis
  assert.match(pf, /<ul><li>Portugal continental: 3,50 € — grátis em compras a partir de 50 €\.<\/li><li>Açores e Madeira: 5,50 €\.<\/li><li>União Europeia: 8,00 €\.<\/li><li>Restantes países: sob consulta\.<\/li><li>Levantamento em mão em Valongo: gratuito\.<\/li><\/ul>/);
  // o limiar dos portes grátis como a loja o escreve: «60 €», sem os cêntimos (nos envios e no finalizar também)
  assert.match(pagina('envios/index.html'), /portes grátis em compras iguais ou superiores a 50 €\./);
  assert.match(pagina('finalizar/index.html'), /Grátis a partir de 50 €/);
  assert.match(pf, /Artigos personalizados: o prazo de preparação é, geralmente, de 1 a 2 semanas\.<\/li>\s*<li>Artigos sem personalização: o prazo de preparação é de 2 a 3 dias úteis\./);
  assert.match(pf, /Após o envio, a entrega em Portugal continental demora habitualmente até 2 dias úteis\./);
  assert.match(pf, /Basta selecionares a opção «Levantamento em mão — Valongo» ao finalizar a compra\./);
  assert.match(pf, /Podes indicar a data pretendida nas notas da encomenda/);
  assert.match(pagina('finalizar/index.html'), /<textarea id="notas" name="notas"/, 'as notas da encomenda existem');
  // em modo «encomenda» o pagamento combina-se depois: as opções do checkout só com os pagamentos ligados
  assert.match(pf, /combinamos contigo o pagamento, por MB WAY ou transferência/);
  assert.doesNotMatch(pf, /checkout/);
  assert.match(pf, /<a href="\/contactos\/">canais de atendimento<\/a>/);
  assert.match(pf, /<a class="botao botao--cheio" href="https:\/\/ig\.me\/m\/franjakids">/, 'o botão do Instagram fica');
  const ct = pagina('contactos/index.html');
  assert.match(ct, /<p>Estamos aqui para ajudar! <span class="coracao" aria-hidden="true">♡<\/span><\/p>/);
  assert.match(ct, /Tens alguma dúvida sobre os nossos artigos, personalizações ou encomendas\? Entra em contacto connosco\. Teremos todo o gosto em ajudar!/);
  assert.match(ct, /<h2>Email<\/h2><p><a href="mailto:ola@franjakids\.com">ola@franjakids\.com<\/a><\/p>/);
  // o número à vista leva o custo da chamada logo a seguir (DL 59/2021, art. 3.º: junto de CADA número)
  assert.match(ct, /<h2>WhatsApp<\/h2><p><a href="https:\/\/wa\.me\/351910000000">\+351 910 000 000<\/a> <small>\(chamada para a rede móvel nacional\)<\/small><\/p>/);
  assert.match(ct, /<h2>Instagram<\/h2><p><a href="https:\/\/ig\.me\/m\/franjakids">@franjakids<\/a><\/p>/);
  assert.match(ct, /Respondemos a todas as mensagens com a maior brevidade possível\./);
  assert.match(ct, /<p class="contactos__fecho">Franja Kids — Feito com amor, pensado para os mais pequenos\. <span class="coracao"/);
  assert.doesNotMatch(ct, /123456789|Rua de Ensaio/, 'o NIF e a morada ficam nas Informações legais');
  assert.match(ct, /<meta name="description" content="Os contactos da Franja Kids: email, WhatsApp e Instagram/);
  // um telefone fixo não tem WhatsApp; com os pagamentos ligados, o texto da loja sobre as opções do checkout
  mexer('loja.json', (o) => { o.empresa.telefone = '+351 220 000 000'; o.pagamentos.modo = 'online'; });
  r = construir(['--api=https://franjakids-encomendas.exemplo.workers.dev']);
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(pagina('contactos/index.html'), /wa\.me|WhatsApp<\/h2>/);
  pf = pagina('perguntas-frequentes/index.html');
  // 1 dez 2026 (a revisão do site): com os pagamentos ligados, as perguntas frequentes dizem os meios
  assert.match(pf, /<p>Podes pagar por MB WAY, Multibanco, cartão, Apple Pay ou Google Pay, no fim da encomenda\. O pagamento é feito pela Stripe, de forma simples e segura\.<\/p>/);
  assert.doesNotMatch(pf, /Podes consultar os métodos de pagamento/);
  assert.match(pagina('como-funciona/index.html'), /receberás um email com os detalhes da tua encomenda/);
});

// ---------------------------------------------------------------- os textos da loja e as páginas legais nas línguas
/* As páginas de ajuda (src/textos.mjs, com o inglês e o francês ao lado do português) e as legais (em inglês e francês,
   src/legal/<língua>.mjs: se divergirem, vale a mais favorável a quem compra). */
const AJUDA = ['como-funciona', 'como-personalizar', 'envios', 'perguntas-frequentes', 'contactos'];
const LEGAIS = ['termos', 'privacidade', 'trocas-e-devolucoes', 'informacoes-legais'];
const PREVALECE = { en: 'If the language versions ever differ, the one more favourable to you applies.', fr: 'Si les versions linguistiques diffèrent, la plus favorable pour vous s’applique.' };
const FRASE_DO_4 = 'Quando escolhe a frase em francês ou em inglês, fazemos a versão traduzida e enviamos-lhe a pré-visualização, pelo WhatsApp ou pelo Instagram, antes de produzir.';
const FRASE_SEM_LIVRE_RESOLUCAO = 'Por ser feita segundo as suas indicações, a frase noutra língua conta como personalização e não tem direito de livre resolução.';
/* A lista dos destinatários da privacidade (um que ficou por traduzir sai com lang="pt-PT"). */
const destinatariosDe = (h) => h.match(/<ul class="destinatarios"[^>]*>[\s\S]*?<\/ul>/)[0];
/* O texto do <main> de uma página, sem as etiquetas (o topo e o rodapé não entram: não são o texto da página). Só os
   espaços normais se juntam: o \s do JavaScript apanhava também o inseparável (U+00A0). */
const textoDoMain = (h, juntar = ' ') => h.slice(h.indexOf('<main'), h.indexOf('</main>')).replace(/<[^>]+>/g, juntar).replace(/[ \t\r\n]+/g, ' ').trim();
/* O português que ficou por traduzir numa página em inglês ou francês: palavras que só há em português. Os nomes
   portugueses que ficam de propósito (as leis, as entidades, o Livro de Reclamações, a morada) não têm nenhuma. */
const PORTUGUES = /(?<![\p{L}])(não|são|uma|para|pelo|pela|nas|encomendas?|artigos?|portes|prazos?|grátis|connosco|você|tem|pode|podes|está|também|dias|úteis|semanas|até|envio|consulta|levantamento|mão|seu|sua|teu|tua|fala)(?![\p{L}])/giu;
const portuguesQueFicou = (h) => [...new Set((textoDoMain(h).match(PORTUGUES) || []).map((p) => p.toLowerCase()))];
/* O francês com um espaço normal onde a tipografia pede o inseparável (U+00A0): antes de ! ? : ; » e depois de «. */
const tipografiaFrancesa = (h) => textoDoMain(h, '').match(/.{0,25}(?: [!?:;»]|« ).{0,25}/g) || [];
/* As traduções do conteúdo de ensaio que estas páginas mostram (os prazos e as zonas: L.c, com as chaves da loja). */
const lojaTraduzida = (o, hashDoTexto) => {
  const tr = (pt, t) => ({ t, h: hashDoTexto(pt), auto: true });
  const zonas = Object.fromEntries(o.entrega.zonas.map((z) => [z.id, z.nome]));
  o.i18n = {
    en: { producao: tr(o.producao, '1 to 2 weeks'), preparacao: tr(o.preparacao, '2 to 3 working days'), 'entrega.prazoContinente': tr(o.entrega.prazoContinente, '2 working days'),
      'entrega.continente.nome': tr(zonas.continente, 'Mainland Portugal'), 'entrega.ilhas.nome': tr(zonas.ilhas, 'Azores and Madeira'), 'entrega.ue.nome': tr(zonas.ue, 'European Union'),
      'entrega.estrangeiro.nome': tr(zonas.estrangeiro, 'Other countries'), 'entrega.mao.nome': tr(zonas.mao, 'Collection in person — Valongo') },
    fr: { producao: tr(o.producao, '1 à 2 semaines'), preparacao: tr(o.preparacao, '2 à 3 jours ouvrés'), 'entrega.prazoContinente': tr(o.entrega.prazoContinente, '2 jours ouvrés'),
      'entrega.continente.nome': tr(zonas.continente, 'Portugal continental'), 'entrega.ilhas.nome': tr(zonas.ilhas, 'Açores et Madère'), 'entrega.ue.nome': tr(zonas.ue, 'Union européenne'),
      'entrega.estrangeiro.nome': tr(zonas.estrangeiro, 'Autres pays'), 'entrega.mao.nome': tr(zonas.mao, 'Retrait en main propre — Valongo') },
  };
};
/* A GUARDA DOS LEGAIS: as traduções de src/legal/en.mjs e fr.mjs seguem um texto português. Quando o código o muda
   (src/textos.mjs, ou uma legal-comum nova), o hash muda e este teste pára, para as traduções serem revistas. Corre sobre
   o conteúdo de ensaio, em três cenários que passam pelos ramos do texto (o modo de pagamento, o levantamento em mão, o
   telefone, o fornecedor do email, as zonas com portes e sob consulta, os portes grátis): os dados que a dona muda no
   painel nunca o fazem parar, e entram nas páginas em inglês e francês pelos mesmos campos. */
const CENARIOS_LEGAIS = {
  encomenda: legal,
  online: (o) => { legal(o); o.pagamentos.modo = 'online'; o.empresa.telefone = '+351 910 000 000'; o.empresa.email = 'ensaio@gmail.com'; o.entrega.zonas[1].portes = 5.5; },
  'sem-levantamento': (o) => { legal(o); o.empresa.telefone = '+351 220 000 000'; o.empresa.email = 'ola@exemplo.pt'; o.entrega.gratisAPartirDe = null; for (const z of o.entrega.zonas) if (z.id === 'ue' || z.id === 'mao') z.portes = null; },
};
const emProducao = (cenario) => { repor(); mexer('loja.json', CENARIOS_LEGAIS[cenario]); const r = construir(['--producao', '--site=https://franjakids.com']); assert.equal(r.status, 0, r.stderr + r.stdout); };

teste('línguas: as páginas legais em inglês e francês abrem com a nota de que vale a versão mais favorável; o §4 ganha a pré-visualização e a falta de livre resolução da frase noutra língua; o contrato nas três línguas', () => {
  emProducao('encomenda');
  const en = pagina('en/termos/index.html'), fr = pagina('fr/termos/index.html'), pt = pagina('termos/index.html');
  assert.ok(en.includes(PREVALECE.en) && en.includes('123456789') && en.includes('14 days'), 'en/termos');
  assert.ok(fr.includes(PREVALECE.fr) && fr.includes('14 jours') && fr.includes('Vous disposez de 14 jours'), 'fr/termos');
  // as frases novas do §4, logo depois da primeira, nas três línguas
  assert.ok(pt.includes(`<p>O texto é usado exatamente como foi escrito na encomenda, com as opções escolhidas. ${FRASE_DO_4} ${FRASE_SEM_LIVRE_RESOLUCAO} Nos pedidos à medida,`), 'termos: as frases novas do §4');
  assert.ok(en.includes('<p>The text is used exactly as written in the order, with the options chosen. When you choose the phrase in French or English, we make the translated version and send you the preview, via WhatsApp or Instagram, before production. As it is made according to your instructions, the phrase in another language counts as personalisation and is not covered by the right of withdrawal. For custom requests,'), 'en/termos: §4');
  assert.ok(fr.includes('<p>Le texte est utilisé exactement tel qu’il a été écrit dans la commande, avec les options choisies. Lorsque vous choisissez la phrase en français ou en anglais, nous réalisons la version traduite et nous vous envoyons l’aperçu, par WhatsApp ou par Instagram, avant la fabrication. Comme elle est réalisée selon vos indications, la phrase dans une autre langue compte comme une personnalisation et ne bénéficie pas du droit de rétractation. Pour les demandes sur mesure,'), 'fr/termos: §4');
  // o contrato faz-se nas três línguas do site (DL 7/2004, art. 28.º)
  assert.ok(pt.includes('<li>O contrato é feito em português, inglês ou francês. Guardamos a encomenda'), 'termos: as três línguas');
  assert.ok(en.includes('<li>The contract is concluded in Portuguese, English or French. We keep the order'), 'en/termos: as três línguas');
  assert.ok(fr.includes('<li>Le contrat est conclu en portugais, en anglais ou en français. Nous conservons la commande'), 'fr/termos: as três línguas');
  // as quatro, nas duas línguas: a nota é a primeira coisa do texto, o título vem traduzido, e ficam fora do Google
  const titulos = { en: ['Terms and conditions', 'Privacy policy', 'Exchanges and returns', 'Legal information'], fr: ['Conditions générales', 'Politique de confidentialité', 'Échanges et retours', 'Mentions légales'] };
  for (const l of ['en', 'fr']) {
    LEGAIS.forEach((p, i) => {
      const h = pagina(`${l}/${p}/index.html`);
      assert.ok(h.includes(`<div class="contentor texto">\n<p class="aviso">${PREVALECE[l]}</p>`), `${l}/${p}: abre com a nota`);
      assert.ok(h.includes(`<h1 id="t-pagina">${titulos[l][i]}</h1>`), `${l}/${p}: o título`);
      assert.match(h, /<meta name="robots" content="noindex, follow">/, `${l}/${p}`);
    });
  }
  assert.doesNotMatch(pagina('termos/index.html'), /prevalece|more favourable/, 'o português não leva a nota');
});
teste('a ficha diz quem faz a peça (ou quem a vende, nas compradas feitas) e o aviso que ela pede, nas três línguas; as ilhas e a Europa têm um prazo máximo', () => {
  emProducao('online');
  const morada = lerEnsaio('loja.json').empresa.morada || 'Rua de Ensaio';
  const ficha = (l, slug) => { const h = pagina(`${l}produtos/${slug}/index.html`); return textoDoMain(h.slice(0, h.indexOf('t-mais') > 0 ? h.indexOf('</form>') + 4000 : undefined)); };
  // a que a loja borda ou estampa, e a que compra feita
  assert.match(ficha('', 'babygrow-com-nome'), /Feito por: Franja Kids · .+ · \S+@/, morada);
  assert.match(ficha('', 'manta-remalhada'), /Vendido por: Franja Kids · .+ · \S+@/);
  assert.match(ficha('en/', 'babygrow-com-nome'), /Made by: Franja Kids · /);
  assert.match(ficha('fr/', 'manta-remalhada'), /Vendu par\u00a0: Franja Kids · /);
  // a Box leva um prendedor de chupeta: o aviso, na língua da página; a manta não o leva
  assert.match(ficha('', 'box-franja'), /Atenção: Ver a peça antes de cada uso .* Não a deixar no berço nem com o bebé sozinho\./);
  assert.match(ficha('en/', 'box-franja'), /Warning: Check it before each use .* unattended\./);
  assert.match(ficha('fr/', 'box-franja'), /Attention\u00a0: Vérifier l’attache avant chaque utilisation .* sans surveillance\./);
  assert.doesNotMatch(ficha('', 'manta-remalhada'), /Atenção:/);
  // o prazo máximo, no finalizar e nos termos
  assert.ok(pagina('finalizar/index.html').includes('Correio registado CTT; varia com a ilha, no máximo 30 dias depois da encomenda'));
  assert.ok(pagina('en/finalizar/index.html').includes('Registered post; varies by destination, no more than 30 days after you order'));
  assert.ok(pagina('termos/index.html').includes('Sem outra data combinada, entregamos no máximo em 30 dias.'));
  // quem recebe os dados, por inteiro
  for (const f of ['CTT – Correios de Portugal, S.A.', 'Autoridade Tributária e Aduaneira', 'R-Digital']) for (const l of ['', 'en/', 'fr/']) assert.ok(pagina(`${l}privacidade/index.html`).includes(`<strong>${f}</strong>`), `${l}privacidade: ${f}`);
});
teste('línguas: o número do WhatsApp à vista nos Contactos leva o custo da chamada, na língua da página', () => {
  emProducao('online');
  assert.ok(pagina('contactos/index.html').includes('<h2>WhatsApp</h2><p><a href="https://wa.me/351910000000">+351 910 000 000</a> <small>(chamada para a rede móvel nacional)</small></p>'), 'contactos');
  assert.ok(pagina('en/contactos/index.html').includes('<h2>WhatsApp</h2><p><a href="https://wa.me/351910000000">+351 910 000 000</a> <small>(call to a Portuguese mobile network)</small></p>'), 'en/contactos');
  assert.ok(pagina('fr/contactos/index.html').includes('<h2>WhatsApp</h2><p><a href="https://wa.me/351910000000">+351 910 000 000</a> <small>(appel vers un réseau mobile portugais)</small></p>'), 'fr/contactos');
});
teste('línguas: em modo online, as perguntas frequentes em inglês e em francês dizem os meios de pagamento', () => {
  emProducao('online');
  assert.ok(pagina('en/perguntas-frequentes/index.html').includes('You can pay by MB WAY, Multibanco, card, Apple Pay or Google Pay'));
  assert.ok(pagina('fr/perguntas-frequentes/index.html').includes('Vous pouvez payer par MB WAY, Multibanco, carte, Apple Pay ou Google Pay'));
});
await teste('legais: o texto português das páginas legais é o das traduções (src/legal/origem.json)', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  const origem = JSON.parse(fs.readFileSync(path.join(RAIZ, 'src/legal/origem.json'), 'utf8'));
  const novos = {};
  const mudaram = [];
  for (const cenario of Object.keys(CENARIOS_LEGAIS)) {
    emProducao(cenario);
    novos[cenario] = Object.fromEntries(LEGAIS.map((p) => [`/${p}/`, hashDoTexto(textoDoMain(pagina(`${p}/index.html`)))]));
    for (const [p, h] of Object.entries(novos[cenario])) if (origem[cenario]?.[p] !== h) mudaram.push(`${p} em «${cenario}»`);
  }
  assert.ok(!mudaram.length, `O texto legal português mudou (${mudaram.join(', ')}): rever src/legal/en.mjs e fr.mjs e atualizar src/legal/origem.json com:\n${JSON.stringify({ ...origem, ...novos }, null, 2)}`);
});
await teste('legais: um destinatário sem tradução sai com a linha portuguesa inteira, com a base da transferência (RGPD, art. 13.º), marcado lang="pt-PT"', async () => {
  const { destinatariosNaLingua } = await import('../src/legal/dados.mjs');
  const config = { alojamento: 'cloudflare', dns: 'cloudflare', pagamentos: 'stripe', instagram: true };
  const linhas = destinatariosNaLingua(config, { cloudflare: () => 'Cloudflare in English', meta: () => 'Meta in English' }).match(/<li[^>]*>.*<\/li>/g);
  assert.deepEqual([linhas.length, linhas[0], linhas[2]], [3, '<li>Cloudflare in English</li>', '<li>Meta in English</li>']);
  assert.equal(linhas[1], '<li lang="pt-PT"><strong>Stripe Payments Europe, Ltd. (Irlanda) e Stripe, LLC (EUA)</strong> (Irlanda / EUA) — pagamentos online (os dados de pagamento vão diretamente para a Stripe). EUA: consta da lista do Data Privacy Framework (decisão de adequação da Comissão Europeia).</li>');
});
teste('línguas: as páginas legais em inglês e francês têm as condições do português (o modo de pagamento, as zonas, o levantamento, o telefone, o email)', () => {
  // nenhum destinatário da privacidade fica por traduzir (sairia em português, com lang="pt-PT"), em nenhum cenário
  const destinatariosTraduzidos = (cenario) => { for (const l of ['en', 'fr']) assert.doesNotMatch(destinatariosDe(pagina(`${l}/privacidade/index.html`)), /lang="pt-PT"/, `${cenario}: ${l}/privacidade com um destinatário por traduzir`); };
  emProducao('encomenda');
  destinatariosTraduzidos('encomenda');
  let t = pagina('en/termos/index.html');
  for (const f of ['The order is placed when you click ‘Send order’. Payment is arranged with you after we confirm the order, by MB WAY or bank transfer.',
    'Delivery costs are shown before you order, and delivery to mainland Portugal is free when your items total 50 € or more.',
    'For European Union countries, the delivery time varies by destination. Unless we agree another date, we deliver within 30 days at most.',
    'For the Azores and Madeira, and for all other countries, delivery costs and times are on request, and the order cannot be placed on the site.',
    'Levantamento em mão — Valongo: free of charge; when the order is ready, we arrange collection via WhatsApp.',
    '<a href="/en/termos/">general terms and conditions</a>']) assert.ok(t.includes(f), `en/termos (encomenda): ${f}`);
  assert.doesNotMatch(t, /Stripe|Order and pay/);
  let p = pagina('en/privacidade/index.html');
  assert.ok(p.includes('For collection in person, the mobile number is also used to arrange collection via WhatsApp.'));
  assert.ok(p.includes('<strong>Hostinger International Ltd.</strong> (Cyprus, EU)') && p.includes('WhatsApp conversations (your number and the messages)'));
  assert.doesNotMatch(p, /Stripe|Google LLC/);
  // a Meta, como no português (legal-comum 1.1.7): com o WhatsApp do levantamento em mão, as duas contraentes na UE
  assert.ok(p.includes('<strong>Meta Platforms, Inc. (EU contracting parties: Meta Platforms Ireland Ltd. and WhatsApp Ireland Ltd.)</strong>'), 'en/privacidade (encomenda): a Meta com o WhatsApp');
  assert.ok(pagina('fr/privacidade/index.html').includes('<strong>Meta Platforms, Inc. (parties contractantes dans l’UE : Meta Platforms Ireland Ltd. et WhatsApp Ireland Ltd.)</strong>'), 'fr/privacidade (encomenda): a Meta com o WhatsApp');
  // o formulário de livre resolução é o modelo oficial da Diretiva 2011/83/UE (anexo I, B), com a loja preenchida
  const tr = pagina('en/trocas-e-devolucoes/index.html');
  for (const f of ['— To Franja Kids, Lda., Rua de Ensaio, 1, 4440-000 Valongo, ola@franjakids.com:',
    '— I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract of sale of the following goods (*)/for the provision of the following service (*),',
    '— Signature of consumer(s) (only if this form is notified on paper),', '(*) Delete as appropriate.']) assert.ok(tr.includes(f), `en/trocas: ${f}`);
  const trFr = pagina('fr/trocas-e-devolucoes/index.html');
  for (const f of ['— À l’attention de Franja Kids, Lda., Rua de Ensaio, 1, 4440-000 Valongo, ola@franjakids.com\u00a0:',
    '— Je/Nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente du bien (*)/pour la prestation de service (*) ci-dessous',
    '(*) Biffez la mention inutile.']) assert.ok(trFr.includes(f), `fr/trocas: ${f}`);
  assert.ok(pagina('fr/termos/index.html').includes('La commande est passée lorsque vous cliquez sur «\u00a0Envoyer la commande\u00a0».'));
  // em modo online, com o telemóvel, o Gmail e as ilhas com portes
  emProducao('online');
  destinatariosTraduzidos('online');
  t = pagina('en/termos/index.html');
  for (const f of ['The order is placed when you click ‘Order and pay’. You can pay by MB WAY, Multibanco, card, Apple Pay or Google Pay.',
    'Payment is by MB WAY, Multibanco, card, Apple Pay or Google Pay, through Stripe, at the end of the order.',
    'Telephone: +351 910 000 000 <small>(call to a Portuguese mobile network)</small>',
    'For the Azores and Madeira, and for European Union countries, the delivery time varies by destination. Unless we agree another date, we deliver within 30 days at most.',
    'For all other countries, delivery costs and times are on request']) assert.ok(t.includes(f), `en/termos (online): ${f}`);
  p = pagina('en/privacidade/index.html');
  assert.ok(p.includes('<strong>Stripe Payments Europe, Ltd. (Ireland) and Stripe, LLC (USA)</strong> (Ireland / USA)'));
  assert.ok(p.includes('<strong>Google LLC (EU contracting party: Google Ireland Ltd.)</strong> (USA / Ireland)'));
  assert.ok(p.includes('While you pay on the Stripe page'));
  assert.doesNotMatch(p, /Hostinger/);
  assert.ok(pagina('fr/termos/index.html').includes('La commande est passée lorsque vous cliquez sur «\u00a0Commander et payer\u00a0». Vous pouvez payer par MB WAY, Multibanco, carte, Apple Pay ou Google Pay.'));
  // sem o levantamento em mão, com um telefone fixo, sem portes grátis e um email de outro fornecedor
  emProducao('sem-levantamento');
  destinatariosTraduzidos('sem-levantamento');
  t = pagina('en/termos/index.html');
  assert.ok(t.includes('Telephone: +351 220 000 000 <small>(call to a Portuguese landline)</small>'));
  assert.ok(t.includes('<p>Prices include VAT. Delivery costs are shown before you order. '));
  assert.doesNotMatch(t, /free of charge; when the order is ready/);
  p = pagina('en/privacidade/index.html');
  assert.doesNotMatch(p, /WhatsApp conversations|via WhatsApp|Google LLC|Hostinger/);
  // sem o WhatsApp, a Meta tem uma só contraente na UE, nas três línguas (legal-comum 1.1.7)
  assert.ok(pagina('privacidade/index.html').includes('Meta Platforms, Inc. (contraente na UE: Meta Platforms Ireland Ltd.)'), 'privacidade (sem-levantamento): a Meta sem o WhatsApp');
  assert.ok(p.includes('<strong>Meta Platforms, Inc. (EU contracting party: Meta Platforms Ireland Ltd.)</strong>'), 'en/privacidade (sem-levantamento): a Meta sem o WhatsApp');
  assert.ok(pagina('fr/privacidade/index.html').includes('<strong>Meta Platforms, Inc. (partie contractante dans l’UE : Meta Platforms Ireland Ltd.)</strong>'), 'fr/privacidade (sem-levantamento): a Meta sem o WhatsApp');
  for (const l of ['', 'en/', 'fr/']) assert.doesNotMatch(pagina(`${l}privacidade/index.html`), /WhatsApp Ireland/, `${l}privacidade (sem-levantamento): sem o WhatsApp Ireland`);
  assert.ok(pagina('fr/informacoes-legais/index.html').includes('<dt>Téléphone</dt><dd>+351 220 000 000 <small>(appel vers un réseau fixe portugais)</small></dd>'));
});
await teste('línguas: as páginas de ajuda e as legais em inglês e francês, sem português por traduzir, com o conteúdo pelo L.c e a tipografia francesa', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  for (const modo of ['encomenda', 'online']) {
    repor();
    mexer('loja.json', (o) => { CENARIOS_LEGAIS[modo](o); lojaTraduzida(o, hashDoTexto); });
    const r = construir(['--producao', '--site=https://franjakids.com']);
    assert.equal(r.status, 0, r.stderr + r.stdout);
    for (const l of ['en', 'fr']) {
      for (const p of [...AJUDA, ...LEGAIS]) {
        const h = pagina(`${l}/${p}/index.html`);
        assert.deepEqual(portuguesQueFicou(h), [], `${modo}: ${l}/${p} com português`);
        if (l === 'fr') assert.deepEqual(tipografiaFrancesa(h), [], `${modo}: fr/${p} sem o espaço inseparável`);
      }
    }
    // o conteúdo da loja chega traduzido (L.c) às ajudas e aos termos
    assert.ok(pagina('en/envios/index.html').includes('Personalised items usually take 1 to 2 weeks to make. Items without personalisation are prepared for dispatch in 2 to 3 working days.'), `${modo}: en/envios`);
    assert.ok(pagina('en/termos/index.html').includes('CTT registered post usually arrives within 2 working days of dispatch.'), `${modo}: en/termos`);
    assert.ok(pagina('fr/perguntas-frequentes/index.html').includes('Il suffit de choisir l’option «\u00a0Retrait en main propre — Valongo\u00a0» en finalisant votre achat.'), `${modo}: fr/perguntas-frequentes`);
  }
  // o «(abre numa nova janela)» do Livro de Reclamações do rodapé, na língua da página; o nome da plataforma fica
  const livro = (h) => h.match(/<footer class="rodape">[\s\S]*?(<a class="lr-discreto"[\s\S]*?<\/a>)/)[1];
  assert.match(livro(pagina('en/index.html')), /<span>Livro de Reclamações<\/span><span class="lr-sr" lang="en"> \(opens in a new window\)<\/span><\/a>$/);
  assert.match(livro(pagina('fr/index.html')), /<span>Livro de Reclamações<\/span><span class="lr-sr" lang="fr"> \(s’ouvre dans une nouvelle fenêtre\)<\/span><\/a>$/);
  assert.match(livro(pagina('index.html')), /<span class="lr-sr"> \(abre numa nova janela\)<\/span><\/a>$/);
});

teste('o carrinho de 22 nov 2026: uma linha guardada antes de a loja mudar o produto sai, em vez de mostrar um nome ou uma escolha que o Worker não faria', () => {
  const unidade = new Function('cents', `return ${pedaco(/const unidade = (\(i, cat\) => \{[\s\S]*?\n {2}\});/, SITE_JS2())}`)((v) => Math.round(v * 100));
  const manga = { nome: 'Manga', valores: [{ nome: 'Curta', suplemento: 0 }, { nome: 'Comprida', suplemento: 0 }] };
  const cat = { produtos: {
    opcional: { preco: 10, tamanhos: [], cores: [], opcoes: [], personalizacao: { rotulo: 'Nome', max: 15, opcional: 'Bordar um nome', suplemento: 3 } },
    obrigatoria: { preco: 10, tamanhos: [], cores: [], opcoes: [], personalizacao: { rotulo: 'Nome', max: 15, obrigatoria: true } },
    sem: { preco: 10, tamanhos: [], cores: [], opcoes: [manga], personalizacao: null },
  } };
  const u = (slug, linha) => unidade({ slug, opcoes: {}, qtd: 1, ...linha }, cat);
  assert.equal(u('opcional', { texto: 'Ana', personalizar: true }), 1300, 'com a caixa marcada, o nome e o acréscimo');
  assert.equal(u('opcional', { texto: 'Ana', personalizar: false }), null, 'um nome com a caixa por marcar (o Worker deitava-o fora): sai');
  assert.equal(u('opcional', { texto: '', personalizar: true }), null, 'a caixa marcada sem nome: sai');
  assert.equal(u('opcional', { texto: '' }), 1000, 'sem personalização: fica');
  assert.equal(u('obrigatoria', { texto: '' }), null, 'o nome obrigatório que falta: sai');
  assert.equal(u('obrigatoria', { texto: 'Ana' }), 1000);
  assert.equal(u('sem', { texto: 'Ana' }), null, 'um nome num produto que já não se personaliza: sai');
  assert.equal(u('sem', { opcoes: { Mangas: 'Curta' } }), null, 'um grupo que mudou de nome: sai');
  assert.equal(u('sem', { opcoes: {} }), 1000, 'um grupo que a linha não tem vale o de omissão (o contrato)');
  assert.equal(u('sem', { opcoes: { Manga: 'Comprida' } }), 1000);
  // e o carrinho mostra o valor de omissão desse grupo, como a encomenda o grava
  const escolhas = new Function('esc', 'T', 'LINGUA', 'GRUPO_LINGUA', 'LINGUA_DE_OMISSAO', 'textos', `const em = ${pedaco(/const em = (\([^\n]+);/, SITE_JS2())}; const doProduto = ${pedaco(/const doProduto = ([^\n]+);/, SITE_JS2())}; const opcaoDe = ${pedaco(/const opcaoDe = (\(i, g\) => [^\n]+);/, SITE_JS2())}; return ${pedaco(/const escolhasDe = (\(i, p, mais = \[\]\) => \{[\s\S]*?\.join\(' · '\);\n {2}\});/, SITE_JS2())}`)((s) => s, (x) => x, 'pt', 'Língua da frase', 'Português', { produtos: {} });
  assert.equal(escolhas({ opcoes: {} }, cat.produtos.sem), 'Manga: Curta');
});

// ── Línguas: o carrinho, o finalizar e a página «Obrigado» na língua da página (o site.js lê assets/catalogo.<l>.json) ──
await teste('línguas: o catálogo de cada língua (catalogo.en.json, catalogo.fr.json) leva as frases do site.js, os produtos e as zonas', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  const tr = (pt, t) => ({ t, h: hashDoTexto(pt), auto: true });
  repor();
  mexer('produtos/body-dad-mini.json', (o) => {
    o.frase = 'Tal pai, tal mini';
    o.i18n = { en: {
      nome: tr(o.nome, 'Dad and Mini bodysuit'),
      'opcoes.Peças': tr('Peças', 'Pieces'), 'opcoes.Peças.Body e t-shirt Dad': tr('Body e t-shirt Dad', 'Body and Dad T-shirt'),
      'personalizacao.rotulo': tr(o.personalizacao.rotulo, 'Baby’s birth year'),
    } };
  });
  mexer('produtos/babygrow-com-nome.json', (o) => { o.i18n = { en: { 'personalizacao.opcional': tr(o.personalizacao.opcional, 'Embroider a name') } }; });
  mexer('catalogo.json', (c) => { c.i18n = { en: { 'cores.Rosa': tr('Rosa', 'Pink'), 'tamanhos.babygrow.1 mês': tr('1 mês', '1 month') } }; });
  mexer('loja.json', (o) => { o.i18n = { en: { 'entrega.ue.nome': tr('União Europeia', 'European Union') } }; });
  const r = construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']);
  assert.equal(r.status, 0, r.stderr);
  const en = JSON.parse(pagina('assets/catalogo.en.json'));
  const fr = JSON.parse(pagina('assets/catalogo.fr.json'));
  assert.deepEqual([en.v, en.lingua, fr.lingua], [1, 'en', 'fr']);
  assert.equal(en.produtos['babygrow-com-nome'].url, '/franjakids/en/produtos/babygrow-com-nome/');
  assert.equal(fr.produtos['babygrow-com-nome'].url, '/franjakids/fr/produtos/babygrow-com-nome/');
  assert.equal(en.produtos['body-dad-mini'].nome, 'Dad and Mini bodysuit');
  assert.equal(fr.produtos['body-dad-mini'].nome, produto('body-dad-mini').nome, 'sem tradução: o português');
  // o grupo «Língua da frase»: só o nome se traduz, e os valores ficam (não vão no dicionário)
  assert.equal(en.produtos['body-dad-mini'].opcoes['Língua da frase'].nome, 'Phrase language');
  assert.equal(fr.produtos['body-dad-mini'].opcoes['Língua da frase'].nome, 'Langue de la phrase');
  assert.deepEqual(en.produtos['body-dad-mini'].opcoes['Língua da frase'].valores, {});
  assert.deepEqual([en.produtos['body-dad-mini'].opcoes['Peças'].nome, en.produtos['body-dad-mini'].opcoes['Peças'].valores['Body e t-shirt Dad']], ['Pieces', 'Body and Dad T-shirt']);
  assert.equal(en.produtos['body-dad-mini'].personalizacao.rotulo, 'Baby’s birth year');
  assert.equal(en.produtos['babygrow-com-nome'].personalizacao.opcional, 'Embroider a name');
  assert.equal(en.produtos['manta-remalhada'].personalizacao, null);
  assert.equal(en.produtos['babygrow-com-nome'].cores.Rosa, 'Pink');
  assert.equal(en.produtos['babygrow-com-nome'].cores.Azul, 'Azul');
  assert.equal(en.produtos['babygrow-com-nome'].tamanhos['1 mês'], '1 month');
  assert.equal(en.zonas.ue, 'European Union');
  assert.equal(fr.zonas.ue, JSON.parse(fs.readFileSync(path.join(CONTEUDO, 'loja.json'), 'utf8')).entrega.zonas.find((z) => z.id === 'ue').nome);
  assert.equal(en.frases['Juntámos ao carrinho: {nome}.'], 'Added to cart: {nome}.');
  // todas as frases do site.js, e só elas: cada T('…') tem tradução nas duas línguas (o «Total» é igual)
  const EN = (await import('../src/i18n/en.mjs')).default, FR = (await import('../src/i18n/fr.mjs')).default;
  const doSite = [...new Set([...SITE_JS2().matchAll(/\bT\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\(.)/g, '$1')))];
  assert.ok(doSite.length > 80, `só ${doSite.length} frases no site.js`);
  assert.deepEqual(Object.keys(en.frases).sort(), [...doSite].sort());
  for (const f of doSite) {
    if (f === 'Total') continue;
    assert.ok(EN[f], `en: falta «${f}»`);
    assert.ok(FR[f], `fr: falta «${f}»`);
  }
  // a pré-visualização em português não leva ficheiro de traduções
  assert.equal(fs.existsSync(path.join(SAIDA, 'assets/catalogo.pt.json')), false);
  repor();
});
/* O site.js inteiro num contexto do vm, com um DOM de brincar: só o que os testes pedem (elementos por selector). Dá os
   pedidos feitos (fetch) e os elementos, e `esperar()` deixa correr as promessas. */
const correrSite = async ({ lingua, guardado = null, elementos = {}, listas = {}, responder }) => {
  const vm = await import('node:vm');
  const pedidos = [];
  // os ouvintes do documento e da janela, para os testes os chamarem (um clique fora, o voltar atrás)
  const doDocumento = {}, daJanela = {};
  const novo = (o = {}) => ({ dataset: {}, attrs: {}, hidden: false, textContent: '', innerHTML: '', ouvintes: {}, style: {}, offsetWidth: 0,
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k] ?? null; }, removeAttribute() {}, addEventListener(t, f) { (this.ouvintes[t] ||= []).push(f); },
    querySelector: () => null, querySelectorAll: () => [], closest: () => null, matches: () => false, ...o });
  const ctx = {
    document: { body: { dataset: { lingua, base: '' } }, documentElement: novo(), querySelector: (q) => elementos[q] ?? null, querySelectorAll: (q) => listas[q] ?? [], addEventListener(t, f) { (doDocumento[t] ||= []).push(f); }, createElement: () => novo() },
    localStorage: { getItem: () => guardado, setItem() {}, removeItem() {} }, sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    navigator: { languages: ['pt-PT'], language: 'pt-PT' }, location: { pathname: '/', search: '', hash: '' }, history: { replaceState() {} },
    fetch: (url) => { pedidos.push(url); const r = responder(url, pedidos); return r instanceof Error ? Promise.reject(r) : Promise.resolve(r); },
    addEventListener(t, f) { (daJanela[t] ||= []).push(f); }, scrollY: 0, innerWidth: 1200, matchMedia: () => novo(), setTimeout, clearTimeout, URLSearchParams, console,
  };
  ctx.window = ctx;
  vm.runInNewContext(SITE_JS2(), ctx);
  const esperar = () => new Promise((ok) => setTimeout(ok, 30));
  await esperar();
  return { pedidos, esperar, novo, doDocumento, daJanela };
};
const resposta = (corpo, ok = true) => ({ ok, status: ok ? 200 : 500, json: async () => corpo });
await teste('site.js: se o catalogo.<l>.json falhar, o aria-label do carrinho fica o do layout (não volta ao português) e o «Tentar outra vez» pede o ficheiro outra vez', async () => {
  const guardado = '[{"slug":"a","qtd":2}]';
  const ligacao = (r) => ({ attrs: { 'aria-label': 'Cart, 2 items' }, setAttribute(k, v) { this.attrs[k] = v; }, ...r });
  // 1: o ficheiro das traduções falha: a etiqueta do layout fica como está
  const lig = ligacao();
  const a = await correrSite({ lingua: 'en', guardado, listas: { '[data-carrinho-ligacao]': [lig] }, responder: () => new Error('sem rede') });
  assert.equal(lig.attrs['aria-label'], 'Cart, 2 items');
  assert.ok(a.pedidos.some((u) => u.endsWith('/assets/catalogo.en.json')));
  // 2: o carrinho que não carregou: o botão volta a pedir o catálogo E as traduções, e a etiqueta já vem traduzida
  const lig2 = ligacao();
  const tentativa = { n: 0 };
  let b;
  const lista = { innerHTML: '' }, resumo = { hidden: false };
  const raiz = { dataset: {}, addEventListener(t, f) { (this.ouvintes[t] ||= []).push(f); }, ouvintes: {}, querySelector: (q) => (q === '[data-itens]' ? lista : q === '[data-resumo]' ? resumo : null) };
  b = await correrSite({
    lingua: 'en', guardado, elementos: { '[data-carrinho]': raiz }, listas: { '[data-carrinho-ligacao]': [lig2] },
    responder: (url) => {
      if (tentativa.n === 0) return new Error('sem rede');
      return url.endsWith('catalogo.en.json') ? resposta({ frases: { 'Carrinho, {n} artigos': 'Cart, {n} items (traduzido)' }, produtos: {}, zonas: {} }) : resposta({ produtos: {}, zonas: [] });
    },
  });
  assert.match(lista.innerHTML, /data-recarregar/);
  assert.equal(lig2.attrs['aria-label'], 'Cart, 2 items');
  const antes = b.pedidos.filter((u) => u.endsWith('catalogo.en.json')).length;
  tentativa.n = 1;
  raiz.ouvintes.click[0]({ target: { closest: () => ({ matches: (q) => q === '[data-recarregar]', dataset: {} }) } });
  await b.esperar();
  assert.equal(b.pedidos.filter((u) => u.endsWith('catalogo.en.json')).length, antes + 1, 'o «Tentar outra vez» volta a pedir o ficheiro das traduções');
  assert.equal(lig2.attrs['aria-label'], 'Cart, 2 items (traduzido)', 'e a etiqueta passa a vir das traduções');
});
teste('site.js: a procura não tapa o `textos` das traduções com o dos textos dos cartões', () => {
  assert.equal([...SITE_JS2().matchAll(/\b(?:let|const|var) textos\b/g)].length, 1);
});
teste('línguas: o T do site.js usa o algoritmo de frase(); a língua da página e o carrinho em português e em inglês', async () => {
  const EN = (await import('../src/i18n/en.mjs')).default;
  const { frase } = await import('../src/i18n/frases.mjs');
  const T = (frases) => new Function('textos', `return ${pedaco(/const T = (\(pt, vars = \{\}\) => \{[\s\S]*?\n {2}\});/, SITE_JS2())}`)({ frases });
  const ten = T(EN);
  assert.equal(ten('Carrinho, {n} artigos', { n: 2 }), 'Cart, 2 items');
  assert.equal(ten('Carrinho, {n} artigo', { n: 1 }), 'Cart, 1 item');
  assert.equal(ten('Juntámos ao carrinho: {nome}.', { nome: 'Body' }), 'Added to cart: Body.');
  for (const [pt, vars] of [['Remover {nome}', { nome: 'A' }], ['Sem tradução {x}', { x: 1 }], ['Olá {falta}', {}], ['Total', {}], ['A enviar…', {}]]) assert.equal(ten(pt, vars), frase(EN, pt, vars), pt);
  assert.equal(T({ 'Remover': '' })('Remover'), 'Remover', 'tradução vazia: o português');
  assert.equal(T({})('Grátis'), 'Grátis');
  // o prefixo da língua e o que se manda: o pedido leva a língua, e as páginas levam o prefixo
  assert.match(SITE_JS2(), /const PREFIXO_LINGUA = \{ pt: '', en: '\/en', fr: '\/fr' \}\[LINGUA\];/);
  assert.match(SITE_JS2(), /const pedido = \{\s*linhas: linhasDoPedido\(itens\),\s*lingua: LINGUA,/);
  assert.doesNotMatch(SITE_JS2(), /\$\{BASE\}\/(obrigado|carrinho|finalizar|produtos)\//);
  assert.doesNotMatch(SITE_JS2(), /BASE \+ '\/(obrigado|carrinho|finalizar|produtos)\//);
  assert.ok(SITE_JS2().includes("const CHAVE = 'franja:carrinho:v2';"), 'o carrinho tem a mesma chave em todas as línguas');
  // o carrinho mostra o guardado (português) pelas traduções, e a «Língua da frase»: nunca em português, sempre nas outras
  const escolhas = (lingua, textos) => new Function('esc', 'T', 'LINGUA', 'GRUPO_LINGUA', 'LINGUA_DE_OMISSAO', 'textos', `const em = ${pedaco(/const em = (\([^\n]+);/, SITE_JS2())}; const doProduto = ${pedaco(/const doProduto = ([^\n]+);/, SITE_JS2())}; const opcaoDe = ${pedaco(/const opcaoDe = (\(i, g\) => [^\n]+);/, SITE_JS2())}; return ${pedaco(/const escolhasDe = (\(i, p, mais = \[\]\) => \{[\s\S]*?\.join\(' · '\);\n {2}\});/, SITE_JS2())}`)((s) => s, T(lingua === 'en' ? EN : {}), lingua, 'Língua da frase', 'Português', textos);
  const p = { opcoes: [{ nome: 'Peças', valores: [{ nome: 'Body', suplemento: 0 }] }, { nome: 'Língua da frase', valores: [{ nome: 'Português', suplemento: 0 }, { nome: 'Français', suplemento: 0 }, { nome: 'English', suplemento: 0 }] }], personalizacao: { opcional: 'Bordar um nome' } };
  const tp = { x: { tamanhos: { '1 mês': '1 month' }, cores: { Rosa: 'Pink' }, opcoes: { Peças: { nome: 'Pieces', valores: { Body: 'Bodysuit' } }, 'Língua da frase': { nome: 'Phrase language', valores: {} } }, personalizacao: { opcional: 'Embroider a name' } } };
  const linha = { slug: 'x', tamanho: '1 mês', cor: 'Rosa', opcoes: { Peças: 'Body' }, personalizar: true };
  assert.equal(escolhas('pt', { produtos: {} })(linha, p), 'Tamanho: 1 mês · Cor: Rosa · Peças: Body · Bordar um nome', 'em português, sem «Língua da frase: Português»');
  assert.equal(escolhas('pt', { produtos: {} })({ ...linha, opcoes: { Peças: 'Body', 'Língua da frase': 'Français' } }, p), 'Tamanho: 1 mês · Cor: Rosa · Peças: Body · Língua da frase: Français · Bordar um nome');
  assert.equal(escolhas('en', { produtos: tp })(linha, p), 'Size: 1 month · Colour: Pink · Pieces: Bodysuit · Phrase language: Português · Embroider a name', 'em inglês mostra-a sempre (mesmo a de omissão)');
  assert.equal(escolhas('en', { produtos: tp })({ ...linha, opcoes: { Peças: 'Body', 'Língua da frase': 'English' } }, p), 'Size: 1 month · Colour: Pink · Pieces: Bodysuit · Phrase language: English · Embroider a name');
  assert.equal(escolhas('en', { produtos: {} })({ slug: 'x', opcoes: {} }, { opcoes: [] }), '', 'sem traduções (o ficheiro não veio): o português');
  // em francês os dois pontos levam o espaço inseparável antes (como nos emails do Worker); em português e inglês fica «: »
  assert.equal(escolhas('fr', { produtos: {} })(linha, p), 'Tamanho\u00a0: 1 mês · Cor\u00a0: Rosa · Peças\u00a0: Body · Língua da frase\u00a0: Português · Bordar um nome');
  // o texto da personalização no carrinho: em francês, U+00A0 antes de «:» e por dentro das « »
  const textoDe = (lingua) => new Function('esc', 'T', 'LINGUA', 'doProduto', 'em', `return ${pedaco(/const textoDe = (\(i, p\) => [^\n]+);/, SITE_JS2())}`)((x) => x, (x) => x, lingua, () => ({}), (o, k, pt) => pt);
  const pers = { personalizacao: { rotulo: 'Nome a bordar' } };
  assert.equal(textoDe('fr')({ slug: 'x', texto: 'Clara' }, pers), '<p class="item__texto">Nome a bordar\u00a0: «\u00a0Clara\u00a0»</p>');
  // em inglês, as aspas inglesas (como as do dicionário e dos emails: «Message for the card: “…”»)
  assert.equal(textoDe('en')({ slug: 'x', texto: 'Clara' }, pers), '<p class="item__texto">Nome a bordar: “Clara”</p>');
  assert.equal(textoDe('pt')({ slug: 'x', texto: 'Clara' }, pers), '<p class="item__texto">Nome a bordar: «Clara»</p>');
});
teste('línguas: semDesistencia (o aviso dos personalizados) e o preço de uma linha guardada sem «Língua da frase»', async () => {
  const sem = new Function('GRUPO_LINGUA', 'LINGUA_DE_OMISSAO', `return ${pedaco(/const semDesistencia = (\(itens\) => [\s\S]*?\n {2}\}\));/, SITE_JS2())}`)('Língua da frase', 'Português');
  assert.equal(sem([{ texto: 'Ana' }]), true);
  assert.equal(sem([{ opcoes: { 'Língua da frase': 'English' } }]), true);
  assert.equal(sem([{ opcoes: { 'Língua da frase': 'Français' } }]), true);
  assert.equal(sem([{ opcoes: { 'Língua da frase': 'Português' } }]), false);
  assert.equal(sem([{ opcoes: {} }, { texto: '' }]), false);
  assert.equal(sem([]), false);
  assert.equal(sem([{ opcoes: {} }, { texto: 'Ana' }]), true, 'basta uma linha');
  // o nome do grupo é o de regras.mjs
  assert.equal(R.GRUPO_LINGUA_DA_FRASE, 'Língua da frase');
  assert.ok(SITE_JS2().includes(`const GRUPO_LINGUA = '${R.GRUPO_LINGUA_DA_FRASE}';`));
  assert.ok(SITE_JS2().includes(`const LINGUA_DE_OMISSAO = '${R.LINGUAS_DA_FRASE[0]}';`));
  // um carrinho guardado antes de a peça ter a «Língua da frase» continua a ter preço (vale o «Português»)
  const unidade = new Function('cents', `return ${pedaco(/const unidade = (\(i, cat\) => \{[\s\S]*?\n {2}\});/, SITE_JS2())}`)((v) => Math.round(v * 100));
  const publicado = { ...produto('manta-remalhada'), frase: 'O meu primeiro Natal' };
  const opcoes = R.opcoesDe(publicado);
  assert.equal(opcoes.at(-1).nome, 'Língua da frase');
  const cat2 = { produtos: { manta: { preco: 20, tamanhos: [], cores: [], opcoes, personalizacao: null } } };
  assert.equal(unidade({ slug: 'manta', opcoes: {}, qtd: 1 }, cat2), 2000, 'sem «Língua da frase» guardada');
  assert.equal(unidade({ slug: 'manta', opcoes: { 'Língua da frase': 'English' }, qtd: 1 }, cat2), 2000);
  assert.equal(unidade({ slug: 'manta', opcoes: { 'Língua da frase': 'Deutsch' }, qtd: 1 }, cat2), null);
});
teste('línguas: a barra da primeira visita escolhe a primeira língua do navegador que o site fala, e só oferece o inglês e o francês', () => {
  const sugerida = new Function(`return ${pedaco(/const linguaSugerida = (\(lista\) => \{[\s\S]*?\n {2}\});/, SITE_JS2())}`)();
  assert.equal(sugerida(['en-GB', 'pt-PT']), 'en');
  assert.equal(sugerida(['fr-CA', 'en']), 'fr');
  assert.equal(sugerida(['pt-PT', 'en']), null, 'o português primeiro: nada a oferecer');
  assert.equal(sugerida(['de-DE', 'fr', 'en']), 'fr', 'as que o site não fala saltam-se');
  assert.equal(sugerida(['de', 'es']), null);
  assert.equal(sugerida(['EN-us']), 'en');
  assert.equal(sugerida([]), null);
  assert.equal(sugerida(undefined), null);
  assert.equal(sugerida([null, 'fr']), 'fr');
  const js = SITE_JS2();
  // o texto é o da proposta (inglês e francês, com «—», e «Português» para ficar)
  assert.ok(js.includes("aviso: 'This site is also in English —', nome: 'English', pt: 'Português'"));
  assert.ok(js.includes("aviso: 'Ce site existe aussi en français —', nome: 'Français', pt: 'Português'"));
  // só nas páginas em português, e só sem língua guardada; o armazenamento vai dentro de try
  assert.match(js, /if \(LINGUA === 'pt'\) \{\s*const sugerida = linguaSugerida\(/);
  assert.match(js, /!linguaGuardada\(\)/);
  assert.match(js, /const guardarLingua = \(l\) => \{ try \{ localStorage\.setItem\(CHAVE_LINGUA, l\); \} catch/);
  assert.match(js, /const linguaGuardada = \(\) => \{ try \{ return localStorage\.getItem\(CHAVE_LINGUA\); \} catch/);
  assert.ok(js.includes("const CHAVE_LINGUA = 'franja:lingua';"));
  // não muda de página sozinha: nada de location.assign/replace a partir da barra
  const barra = js.slice(js.indexOf('A barra da primeira visita'));
  assert.doesNotMatch(barra, /location\.(assign|replace|href)/);
  // o seletor das línguas também guarda a escolha
  assert.match(js, /\$\$\('\.linguas a\[hreflang\]'\)\.forEach\(\(a\) => a\.addEventListener\('click', \(\) => guardarLingua\(/);
});
await teste('site.js: o seletor das línguas fecha com o Escape (o foco volta ao botão), com um toque ou clique fora (pointerdown: o Safari do iPhone não leva ao documento o click num sítio sem nada clicável) e com o foco que passa para fora; o foco que vai para lado nenhum (o Safari, ao clicar numa língua) não o fecha', async () => {
  const sumario = { focado: 0, focus() { this.focado += 1; } };
  let dentro;
  const detalhes = { open: true, ouvintes: {}, addEventListener(t, f) { (this.ouvintes[t] ||= []).push(f); }, contains: (x) => x === dentro || x === sumario, querySelector: (q) => (q === 'summary' ? sumario : null) };
  const s = await correrSite({ lingua: 'pt', elementos: { '.linguas details': detalhes }, responder: () => resposta({}) });
  dentro = s.novo();
  const fora = s.novo();
  const tecla = (key) => (detalhes.ouvintes.keydown || []).forEach((f) => f({ key, stopPropagation() {} }));
  const clique = (target) => (s.doDocumento.pointerdown || []).forEach((f) => f({ target }));
  const foco = (relatedTarget) => (detalhes.ouvintes.focusout || []).forEach((f) => f({ relatedTarget }));
  // o Escape fecha e devolve o foco ao botão; fechado, já não mexe no foco
  tecla('Escape');
  assert.equal(detalhes.open, false, 'o Escape fecha');
  assert.equal(sumario.focado, 1, 'e o foco volta ao botão');
  tecla('Escape');
  assert.equal(sumario.focado, 1);
  detalhes.open = true;
  tecla('ArrowDown');
  assert.equal(detalhes.open, true, 'outra tecla não fecha');
  // um clique dentro não fecha; um clique fora fecha
  clique(dentro);
  assert.equal(detalhes.open, true);
  clique(fora);
  assert.equal(detalhes.open, false, 'um clique fora fecha');
  // o foco: para dentro fica aberto, para lado nenhum também (fechado, o clique na língua perdia-se), para fora fecha
  detalhes.open = true;
  foco(dentro);
  foco(null);
  assert.equal(detalhes.open, true);
  foco(fora);
  assert.equal(detalhes.open, false, 'o foco que sai fecha');
  // ao voltar atrás (bfcache), a página volta com ele fechado
  detalhes.open = true;
  (s.daJanela.pageshow || []).forEach((f) => f({ persisted: true }));
  assert.equal(detalhes.open, false, 'o voltar atrás fecha');
});

await teste('SEO de 22 nov 2026: o cartão de partilha com o logótipo, os títulos das fichas, os portes no Offer, o nome colado e a chave do IndexNow', () => {
  // os títulos das fichas, com produtos de faz-de-conta: a 1.ª forma que cabe nos 65 caracteres
  const t = (nome, categorias, pers = true) => SEO.tituloDoProduto({ nome, _categorias: categorias, _pers: pers ? { rotulo: 'Nome' } : null }); // sem L: em português
  assert.equal(t('Body «Preparem o colinho»', ['personalizados/bodies']), 'Body «Preparem o colinho» · Bodies personalizados para bebé');
  assert.equal(t('Babygrow', ['bebe/bodies-e-babygrows', 'personalizados/babygrows']), 'Babygrow · Babygrows personalizados com nome', 'num artigo personalizável, a categoria dos Personalizados passa à frente');
  assert.equal(t('Body «Aceitas ser meu padrinho?»', ['personalizados/bodies']), 'Body personalizado «Aceitas ser meu padrinho?»', 'sem espaço para a categoria, o tipo de peça com «personalizado»');
  assert.equal(t('T-shirt «Eu posso ser tudo o que eu quiser»', ['crianca-e-familia/t-shirts-de-crianca']), 'T-shirt personalizada «Eu posso ser tudo o que eu quiser»', 'no feminino');
  assert.equal(t('Manta remalhada com um nome muito comprido para caber', ['bebe/mantas-e-cobertores'], false), 'Manta remalhada com um nome muito comprido para caber', 'sem personalização não se diz «personalizada»');
  assert.equal(t('Caixa surpresa personalizada', ['presentes/caixas-presente']), 'Caixa surpresa personalizada', 'o nome que já o diz fica como está');
  assert.equal(t('Body «Sou a prova de que o meu pai não joga padel o tempo todo»', ['personalizados/bodies']), 'Body «Sou a prova de que o meu pai não joga padel o tempo todo»', 'nada cabe: o nome');
  assert.equal(t('Lenço', ['bebe/outros']), 'Lenço', 'uma categoria sem título não acrescenta nada');

  repor();
  mexer('loja.json', (o) => { legal(o); });
  const r = construir(['--producao']);
  assert.equal(r.status, 0, r.stderr);
  const og = (h) => ({ img: h.match(/<meta property="og:image" content="([^"]*)"/)[1], w: h.match(/og:image:width" content="(\d+)"/)[1], h: h.match(/og:image:height" content="(\d+)"/)[1] });
  const noSite = (u) => path.join(SAIDA, u.replace(/^https?:\/\/[^/]+/, '').replace(/^\//, ''));
  // o início e as páginas gerais partilham o logótipo num cartão 1200×630 (a regra do Renato, 16 nov 2026)
  for (const rel of ['index.html', 'sobre/index.html', 'contactos/index.html', 'perguntas-frequentes/index.html', 'como-funciona/index.html']) {
    const o = og(pagina(rel));
    assert.match(o.img, /\/assets\/marca\/franjakids-[0-9a-f]{10}-partilha\.jpg$/, `${rel}: o cartão com o logótipo`);
    assert.deepEqual([o.w, o.h], ['1200', '630'], rel);
    assert.ok(fs.existsSync(noSite(o.img)), `${rel}: o cartão existe no site`);
  }
  // as fichas partilham a fotografia delas, e o Offer leva os portes do continente (grátis acima do limiar)
  const lojaEnsaio = JSON.parse(fs.readFileSync(path.join(CONTEUDO, 'loja.json'), 'utf8'));
  let comOferta = 0;
  for (const slug of fs.readdirSync(path.join(SAIDA, 'produtos'))) {
    const h = pagina(`produtos/${slug}/index.html`);
    const o = og(h);
    assert.match(o.img, /\/assets\/img\/.+\.jpg$/, `${slug}: a fotografia`);
    assert.ok(fs.existsSync(noSite(o.img)), `${slug}: a fotografia existe`);
    const produto = [...h.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1])).find((j) => j['@type'] === 'Product');
    if (!produto) continue;
    comOferta += 1;
    const portes = Number(produto.offers.price) >= lojaEnsaio.entrega.gratisAPartirDe ? 0 : lojaEnsaio.entrega.zonas.find((z) => z.id === 'continente').portes;
    assert.deepEqual(produto.offers.shippingDetails, { '@type': 'OfferShippingDetails', shippingRate: { '@type': 'MonetaryAmount', value: portes.toFixed(2), currency: 'EUR' }, shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'PT' } }, slug);
    const titulo = h.match(/<title>(.*?)<\/title>/s)[1];
    assert.ok(titulo.length <= 65 + 20, `${slug}: o título (com as entidades) não cresceu sem conta`);
  }
  assert.ok(comOferta > 0, 'há fichas com Offer no ensaio');
  // o nome do site também colado (como no Instagram e no domínio)
  const site = [...pagina('index.html').matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map((m) => JSON.parse(m[1])).find((j) => j['@type'] === 'WebSite');
  assert.equal(site.alternateName, 'FranjaKids');
  // a chave do IndexNow, na raiz, com ela própria lá dentro
  assert.match(SEO.INDEXNOW, /^[0-9a-f]{32}$/);
  assert.equal(fs.readFileSync(path.join(SAIDA, `${SEO.INDEXNOW}.txt`), 'utf8'), SEO.INDEXNOW);
});

// ---------------------------------------------------------------- as traduções do conteúdo (scripts/i18n.mjs)
console.log('traduções do conteúdo');
const i18n = (...args) => spawnSync(process.execPath, ['scripts/i18n.mjs', ...args], { cwd: COPIA, encoding: 'utf8' });
const ficheirosDoEnsaio = () => fs.readdirSync(path.join(ENSAIO, 'produtos')).sort().map((f) => [`produtos/${f}`, 'produto', lerEnsaio(`produtos/${f}`)])
  .concat([['catalogo.json', 'catalogo', catalogo], ['loja.json', 'loja', lerEnsaio('loja.json')]]);
const todosOsTextosDoEnsaio = async () => {
  const { textosTraduziveis, coresDosProdutos } = await import('../src/i18n/conteudo.mjs');
  const cores = coresDosProdutos(ficheirosDoEnsaio().filter(([, tipo]) => tipo === 'produto').map(([, , o]) => o));
  const lista = ficheirosDoEnsaio().flatMap(([ficheiro, tipo, obj]) => textosTraduziveis(tipo, obj, undefined, tipo === 'catalogo' ? cores : []).map(({ chave, pt }) => ({ ficheiro, chave, pt })));
  for (const [id, f] of Object.entries(lerEnsaio('fotos.json'))) lista.push(...textosTraduziveis('foto', f).map(({ chave, pt }) => ({ ficheiro: 'fotos.json', chave: `${id}.${chave}`, pt })));
  return lista;
};
await teste('traduções: textosTraduziveis dá as chaves que as páginas leem, e deixa de fora os nomes do glossário', async () => {
  const { textosTraduziveis: tt } = await import('../src/i18n/conteudo.mjs');
  const chaves = (tipo, o) => tt(tipo, o).map((x) => x.chave);
  // «Babygrow» é só um nome do glossário: o nome não se traduz
  assert.deepEqual(chaves('produto', produto('babygrow-com-nome')), ['resumo', 'personalizacao.rotulo', 'personalizacao.pista', 'personalizacao.opcional']);
  assert.deepEqual(chaves('produto', produto('manta-remalhada')).slice(0, 2), ['nome', 'resumo']);
  assert.deepEqual(chaves('produto', produto('box-franja')), ['resumo', 'detalhes.0', 'personalizacao.rotulo', 'personalizacao.pista', 'personalizacao.opcional']);
  const dad = tt('produto', { ...produto('body-dad-mini'), frase: ' Tal pai, tal mini ' });
  for (const c of ['nome', 'frase', 'opcoes.Manga', 'opcoes.Manga.Manga curta', 'opcoes.Peças', 'opcoes.Peças.Body e t-shirt Dad']) assert.ok(dad.some((x) => x.chave === c), c);
  assert.equal(dad.find((x) => x.chave === 'frase').pt, 'Tal pai, tal mini');
  assert.ok(!dad.some((x) => x.chave.includes('Língua da frase')), 'a «Língua da frase» é do código');
  // os detalhes contam-se entre os que têm texto (como o gerador); valores que são só nomes do glossário ficam de fora
  const o = { nome: 'Peça', detalhes: ['Um', '  ', 'Dois'], opcoes: [{ nome: 'Tipo', valores: [{ nome: 'Body' }, { nome: 'Babygrow' }] }] };
  assert.deepEqual(chaves('produto', o), ['nome', 'detalhes.0', 'detalhes.1', 'opcoes.Tipo']);
  const c = chaves('catalogo', catalogo);
  for (const k of ['seccoes.bebe.nome', 'seccoes.bebe.frase', 'seccoes.bebe.bodies-e-babygrows.nome', 'seccoes.presentes.papas.frase', 'tamanhos.babygrow.1 mês', 'cores.Rosa']) assert.ok(c.includes(k), k);
  assert.ok(!c.includes('seccoes.colecoes.baby-2027.nome'), '«Baby 2027» é do glossário');
  // cada produto escreve o nome da sua cor («Rosa bebé»), e a página procura-o à letra: entra nas cores do catálogo
  const { coresDosProdutos } = await import('../src/i18n/conteudo.mjs');
  assert.deepEqual(coresDosProdutos([{ cores: [{ nome: 'Rosa bebé' }, { nome: 'Azul' }] }, { cores: [{ nome: 'Azul' }] }]), ['Rosa bebé', 'Azul']);
  assert.deepEqual(tt('catalogo', { cores: { 'Rosa Bebé': '#f2c5d5' } }, undefined, ['Rosa bebé']).map((x) => x.chave), ['cores.Rosa Bebé', 'cores.Rosa bebé']);
  const l = chaves('loja', lerEnsaio('loja.json'));
  for (const k of ['slogan', 'descricao', 'producao', 'preparacao', 'entrega.prazoContinente', 'entrega.ue.nome', 'entrega.mao.nome']) assert.ok(l.includes(k), k);
  assert.deepEqual(tt('foto', { alt: 'Um babygrow branco', foco: '50% 45%' }), [{ chave: 'alt', pt: 'Um babygrow branco', campo: 'alt', modo: 'texto', caminho: 'alt' }]);
  assert.deepEqual(tt('foto', {}), []);
});
await teste('traduções: toda a chave que as páginas leem por L.c é uma das que textosTraduziveis lista', async () => {
  const { textosTraduziveis, eTraduzivel } = await import('../src/i18n/conteudo.mjs');
  repor();
  const registo = path.join(tmp, 'registo-c.jsonl');
  fs.rmSync(registo, { force: true });
  const r = spawnSync(process.execPath, ['--import', path.join(RAIZ, 'scripts/testes/registar-c.mjs'), 'src/build.mjs', '--base=/franjakids', '--site=https://renatovalente5.github.io'],
    { cwd: COPIA, encoding: 'utf8', env: { ...process.env, GITHUB_ACTIONS: 'true', BASE: '', SITE_URL: '', PRODUCAO: '', REGISTAR_C: registo } });
  assert.equal(r.status, 0, r.stderr);
  const listados = new Set((await todosOsTextosDoEnsaio()).map((x) => `${x.chave.endsWith('.alt') && x.ficheiro === 'fotos.json' ? 'foto|alt' : `${x.ficheiro}|${x.chave}`}|${x.pt}`));
  const tipoDe = (campos) => campos.includes('seccoes') ? 'catalogo.json' : campos.includes('slogan') ? 'loja.json' : campos.includes('preco') ? 'produtos/' : campos.includes('alt') ? 'foto' : '?';
  const lidos = fs.readFileSync(registo, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  assert.ok(lidos.length > 100, `o registo tem as chamadas de L.c (${lidos.length})`);
  assert.deepEqual([...new Set(lidos.map((x) => tipoDe(x.campos)))].sort(), ['catalogo.json', 'foto', 'loja.json', 'produtos/']);
  const faltam = new Set();
  for (const { campos, chave, pt } of lidos) {
    if (typeof pt !== 'string' || !pt.trim() || !eTraduzivel(pt)) continue;
    const t = tipoDe(campos);
    const achou = t === 'produtos/' ? [...listados].some((k) => k.startsWith('produtos/') && k.endsWith(`|${chave}|${pt.trim()}`)) : listados.has(t === 'foto' ? `foto|alt|${pt.trim()}` : `${t}|${chave}|${pt.trim()}`);
    if (!achou) faltam.add(`${t} ${chave}: ${pt}`);
  }
  assert.deepEqual([...faltam], [], 'chaves lidas pelas páginas que nenhuma ferramenta oferece para traduzir');
});
await teste('traduções: «extrair» dá tudo o que falta, e deixa de fora o que vale e o que a dona escreveu', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  repor();
  const todos = await todosOsTextosDoEnsaio();
  assert.ok(todos.length > 60);
  for (const l of ['en', 'fr']) {
    const r = i18n('extrair', l);
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), todos, l);
  }
  mexer('produtos/manta-remalhada.json', (o) => { o.i18n = { en: {
    nome: { t: 'Knitted blanket', h: hashDoTexto(o.nome), auto: true },
    resumo: { t: 'Mine, but old', h: hashDoTexto('um resumo de antes'), auto: false } } }; });
  const en = JSON.parse(i18n('extrair', 'en').stdout);
  assert.ok(!en.some((x) => x.ficheiro === 'produtos/manta-remalhada.json' && (x.chave === 'nome' || x.chave === 'resumo')), 'valida e da dona: fora');
  assert.equal(en.length, todos.length - 2);
  assert.equal(JSON.parse(i18n('extrair', 'fr').stdout).length, todos.length, 'o francês continua inteiro');
  mexer('produtos/manta-remalhada.json', (o) => { o.nome = 'Manta de malha'; });
  assert.ok(JSON.parse(i18n('extrair', 'en').stdout).some((x) => x.ficheiro === 'produtos/manta-remalhada.json' && x.chave === 'nome' && x.pt === 'Manta de malha'), 'o português mudou: volta a faltar');
  assert.equal(i18n('extrair', 'de').status, 2);
});
await teste('traduções: «aplicar» escreve os hashes certos, respeita o auto: false e o português que mudou, e a página mostra a tradução', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  repor();
  const antigo = { t: 'Mine, but old', h: hashDoTexto('um resumo de antes'), auto: false };
  mexer('produtos/manta-remalhada.json', (o) => { o.i18n = { en: { resumo: antigo } }; });
  const manta = lerEnsaio('produtos/manta-remalhada.json');
  const pedidas = [
    { ficheiro: 'produtos/manta-remalhada.json', chave: 'nome', pt: manta.nome, t: 'Knitted blanket' },
    { ficheiro: 'produtos/manta-remalhada.json', chave: 'resumo', pt: manta.resumo, t: 'Over the dona' },
    { ficheiro: 'produtos/box-franja.json', chave: 'resumo', pt: 'um resumo de antes', t: 'Stale' },
    { ficheiro: 'produtos/box-franja.json', chave: 'nao-existe', pt: 'x', t: 'Ghost' },
    { ficheiro: 'produtos/body-dad-mini.json', chave: 'nome', pt: lerEnsaio('produtos/body-dad-mini.json').nome, t: '   ' },
    { ficheiro: 'catalogo.json', chave: 'cores.Rosa', pt: 'Rosa', t: 'Pink' },
    { ficheiro: 'loja.json', chave: 'slogan', pt: lerEnsaio('loja.json').slogan, t: 'A slogan' },
    { ficheiro: 'fotos.json', chave: 'babygrow-com-nome-1.alt', pt: lerEnsaio('fotos.json')['babygrow-com-nome-1'].alt, t: 'White babygrow' },
  ];
  const f = path.join(tmp, 'traducoes.json');
  fs.writeFileSync(f, JSON.stringify(pedidas));
  const r = i18n('aplicar', 'en', f);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /4 traduções escritas em en, 4 saltadas/);
  for (const m of [/resumo.*auto: false/, /box-franja\.json · resumo: o português mudou/, /nao-existe: já não é/, /body-dad-mini\.json · nome: tradução vazia/]) assert.match(r.stderr, m);
  const lido = (rel) => { const t = fs.readFileSync(path.join(COPIA, 'content', rel), 'utf8'); const o = JSON.parse(t); assert.equal(t, JSON.stringify(o, null, 2) + '\n', `${rel}: escrito como o painel`); return o; };
  const m = lido('produtos/manta-remalhada.json');
  assert.deepEqual(m.i18n.en.nome, { t: 'Knitted blanket', h: hashDoTexto(manta.nome), auto: true });
  assert.deepEqual(m.i18n.en.resumo, antigo, 'a da dona não se toca');
  assert.equal(Object.keys(m).at(-1), 'i18n', 'o i18n vai para o fim');
  assert.deepEqual(Object.keys(m).slice(0, -1), Object.keys(manta), 'as chaves de antes ficam pela ordem');
  assert.equal(lido('produtos/box-franja.json').i18n, undefined);
  assert.deepEqual(lido('catalogo.json').i18n.en['cores.Rosa'], { t: 'Pink', h: hashDoTexto('Rosa'), auto: true });
  assert.equal(lido('loja.json').i18n.en.slogan.t, 'A slogan');
  const foto = lido('fotos.json')['babygrow-com-nome-1'];
  assert.deepEqual(Object.keys(foto), ['alt', 'foco', 'i18n']);
  assert.equal(foto.i18n.en.alt.t, 'White babygrow');
  assert.equal(i18n('aplicar', 'fr', f).status, 0, 'o francês é à parte');
  assert.equal(lido('produtos/manta-remalhada.json').i18n.fr.nome.t, 'Knitted blanket');
  assert.equal(i18n('aplicar', 'en', path.join(tmp, 'nao-existe.json')).status, 2);
  assert.equal(construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']).status, 0);
  assert.match(pagina('en/produtos/manta-remalhada/index.html'), /<h1[^>]*>Knitted blanket<\/h1>/);
  assert.match(pagina('produtos/manta-remalhada/index.html'), /<h1[^>]*>Manta remalhada<\/h1>/);
  assert.ok(!JSON.parse(i18n('extrair', 'en').stdout).some((x) => x.ficheiro === 'catalogo.json' && x.chave === 'cores.Rosa'));
});
await teste('traduções: sem glossário que se leia, as ferramentas param (não oferecem «Body» nem «Dad» para traduzir)', () => {
  repor();
  const g = path.join(CONTEUDO, 'i18n/glossario.json');
  for (const conteudo of [null, '{ não é json', '{ "fixas": {} }']) {
    if (conteudo === null) fs.rmSync(g); else fs.writeFileSync(g, conteudo);
    const r = i18n('extrair', 'en');
    assert.notEqual(r.status, 0, String(conteudo));
    assert.match(r.stderr, /glossario\.json/);
    assert.equal(r.stdout, '');
  }
  repor();
});
await teste('traduções: «conferir» lista as quatro coisas, e sai com 1 só pelas três últimas', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  repor();
  mexer('loja.json', legal);
  const tr = (pt, t) => ({ t, h: hashDoTexto(pt), auto: true });
  let r = i18n('conferir');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /1\. Falta traduzir: \d+ \(en \d+, fr \d+/);
  for (const n of [2, 3, 4]) assert.match(r.stdout, new RegExp(`^${n}\\. .*: 0$`, 'm'));
  // uma tradução boa não é problema (e continua a faltar o resto); as «…» de um nome sem frase traduzem-se à vontade
  mexer('produtos/manta-remalhada.json', (o) => { o.nome = 'Manta «Entre Duas Culturas»'; o.i18n = { en: { nome: tr(o.nome, 'Blanket «Between Two Cultures»') } }; });
  r = i18n('conferir');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  // uma frase estampada com tradução válida (o significado), num nome que a guarda em português: não é problema
  mexer('produtos/body-preparem-o-colinho.json', (o) => { o.frase = 'Preparem o colinho'; o.i18n = { en: { nome: tr(o.nome, 'Body «Preparem o colinho»'), frase: tr(o.frase, 'Get your cuddles ready') } }; });
  // o português que fica de propósito: o nome igual ao português (o da frase, acima) e o valor de uma escolha «<pt> (<significado>)»
  mexer('produtos/body-dad-mini.json', (o) => { o.i18n = { en: { 'opcoes.Peças.Body e t-shirt Dad': tr('Body e t-shirt Dad', 'Body e t-shirt Dad (Body and Dad tee)') } }; });
  // e o nome de uma zona de entrega que é o mesmo nas duas línguas («Portugal continental», em francês), e que o texto do
  // site também usa («… par CTT au Portugal continental»)
  mexer('loja.json', (o) => { const z = o.entrega.zonas.find((x) => x.id === 'continente'); assert.equal(z.nome, 'Portugal continental'); o.i18n = { fr: { 'entrega.continente.nome': tr(z.nome, z.nome) } }; });
  r = i18n('conferir');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^2\. .*: 0$/m);
  // a exceção da zona é só a conhecida: o mesmo nome copiado para o inglês (lá é «Mainland Portugal») é português por traduzir
  mexer('loja.json', (o) => { o.i18n.en = { 'entrega.continente.nome': tr('Portugal continental', 'Portugal continental') }; });
  r = i18n('conferir');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^2\. .*: 1\n   en loja\.json · entrega\.continente\.nome: Portugal continental$/m);
  mexer('loja.json', (o) => { delete o.i18n.en; });
  // as três estragadas de propósito
  mexer('produtos/body-preparem-o-colinho.json', (o) => { o.i18n = { fr: { nome: tr(o.nome, 'Body Préparez le câlin') } }; });  // perdeu a frase
  mexer('produtos/body-dad-mini.json', (o) => { o.i18n = { en: {
    'opcoes.Peças.Body e t-shirt Dad': tr('Body e t-shirt Dad', 'Bodysuit and tee'),  // perdeu «Body» e «Dad»
    resumo: tr(o.resumo, o.resumo) } }; });  // um resumo copiado à letra: português por traduzir
  // o português à vista numa página em inglês, havendo outra tradução (válida e diferente): o resumo do babygrow aparece, em português, na ficha da box
  mexer('produtos/babygrow-com-nome.json', (o) => { o.i18n = { en: { resumo: tr(o.resumo, 'Soft cotton with the Franja Kids label.') } }; });
  const resumoDoBabygrow = lerEnsaio('produtos/babygrow-com-nome.json').resumo;
  mexer('produtos/box-franja.json', (o) => { o.resumo = resumoDoBabygrow; });
  r = i18n('conferir');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  mexer('produtos/manta-remalhada.json', (o) => { o.i18n.en.resumo = tr(o.resumo, `${o.resumo} Knitted blanket`); });  // o português com inglês colado
  r = i18n('conferir');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /^2\. .*: 3$/m);
  for (const f of ['babygrow-com-nome', 'body-dad-mini', 'manta-remalhada']) assert.match(r.stdout, new RegExp(`^   en produtos/${f}\\.json · resumo`, 'm'));
  assert.match(r.stdout, /^3\. .*: 1\n.*fr produtos\/body-preparem-o-colinho\.json · perdeu a frase «Preparem o colinho»/m);
  assert.match(r.stdout, /^4\. .*: 2\n.*en produtos\/body-dad-mini\.json · opcoes\.Peças\.Body e t-shirt Dad: perdeu «Body»/m);
  assert.match(r.stdout, /perdeu «Dad»/);
  repor();
});
await teste('traduções: «conferir» aceita o português de propósito só nos valores de uma escolha (opcoes.<g>.<v>), não no rótulo do grupo (opcoes.<g>)', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  repor();
  mexer('loja.json', legal);
  const tr = (pt, t) => ({ t, h: hashDoTexto(pt), auto: true });
  const grupo = 'Peças do conjunto';
  mexer('produtos/body-dad-mini.json', (o) => { o.opcoes[0].nome = grupo; o.i18n = { en: { [`opcoes.${grupo}.Body e t-shirt Dad`]: tr('Body e t-shirt Dad', 'Body e t-shirt Dad (Body and Dad tee)') } }; });
  let r = i18n('conferir');
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /^2\. .*: 0$/m);
  // o rótulo do grupo copiado à letra é português por traduzir
  mexer('produtos/body-dad-mini.json', (o) => { o.i18n.en[`opcoes.${grupo}`] = tr(grupo, `${grupo} (pieces)`); });
  r = i18n('conferir');
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, new RegExp(`^2\\. .*: 1\\n   en produtos/body-dad-mini\\.json · opcoes\\.${grupo}: ${grupo}$`, 'm'));
  repor();
});

// ---------------------------------------------------------------- os cupões (11 nov 2026)
console.log('cupões');
await teste('cupões: o campo «Tenho um cupão» só com o Worker das encomendas; o catálogo leva as categorias de cada produto e os nomes', () => {
  repor();
  let r = construir();
  assert.equal(r.status, 0, r.stderr);
  assert.doesNotMatch(pagina('finalizar/index.html'), /data-cupao/, 'a pré-visualização sem o Worker não tem cupões');
  r = construir(['--api=https://franjakids-encomendas.exemplo.workers.dev']);
  assert.equal(r.status, 0, r.stderr);
  const f = pagina('finalizar/index.html');
  assert.match(f, /<details data-cupao-abrir><summary>Tenho um cupão<\/summary>/);
  assert.match(f, /<dt data-desconto-rotulo hidden>Cupão<\/dt><dd data-desconto hidden><\/dd>/);
  const c = JSON.parse(pagina('assets/catalogo.json'));
  assert.deepEqual(c.produtos['babygrow-com-nome'].categorias, produto('babygrow-com-nome').categorias);
  // os nomes das secções e das categorias (a frase de um cupão «só em Bodies», «só nos Presentes»)
  assert.equal(c.categorias['personalizados/babygrows'], 'Babygrows');
  assert.equal(c.categorias.presentes, 'Presentes');
  // a conta do desconto do finalizar é a do Worker (cupoes.js, descontoDoCupao)
  const doWorker = fs.readFileSync(path.join(RAIZ, 'worker/encomendas/cupoes.js'), 'utf8');
  const corpo = (de, re) => pedaco(re, de).replace(/\s+/g, ' ').replace(/regra/g, 'r');
  assert.equal(corpo(SITE_JS2(), /const descontoDe = \(r, linhas\) => \{([\s\S]*?)\n {4}\};/), corpo(doWorker, /export function descontoDoCupao\(regra, linhas\) \{([\s\S]*?)\n\}/));
  repor();
});

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`\n${feitos} testes ${process.exitCode ? 'com falhas' : 'passaram'}`);
