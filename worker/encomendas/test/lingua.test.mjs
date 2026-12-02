/* A LÍNGUA NO WORKER (a parte 1 das línguas, tarefa 8): as peças (os textos da língua, as linhas traduzidas, as
   mensagens com marcadores, o endereço do site) e a cobertura dos dicionários: cada frase que o Worker diz ao cliente
   tem tradução em inglês e em francês, na tipografia certa. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import EN from '../../../src/i18n/en.mjs';
import FR from '../../../src/i18n/fr.mjs';
import { lerTextosDaLingua, traduzirLinhas, siteDaLingua } from '../catalogo.js';
import { traduzirMensagem, linguaDoCorpo } from '../lingua.js';
import { envFalso, redeFalsa, TEXTOS, SITE } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });
const calar = async (fn) => { const e = console.error; console.error = () => {}; try { return await fn(); } finally { console.error = e; } };

test('siteDaLingua: o endereço do site com o prefixo da língua (o português não leva nenhum)', () => {
  const env = envFalso();
  assert.equal(siteDaLingua(env, 'pt'), SITE);
  assert.equal(siteDaLingua(env, 'en'), `${SITE}/en`);
  assert.equal(siteDaLingua(env, 'fr'), `${SITE}/fr`);
  assert.equal(siteDaLingua(env, 'xx'), SITE);
  assert.equal(siteDaLingua(env, undefined), SITE);
});

test('linguaDoCorpo: só pt, en e fr; o resto é português', () => {
  assert.equal(linguaDoCorpo({ lingua: 'fr' }), 'fr');
  assert.equal(linguaDoCorpo({ lingua: 'de' }), 'pt');
  assert.equal(linguaDoCorpo({}), 'pt');
  assert.equal(linguaDoCorpo(null), 'pt');
  assert.equal(linguaDoCorpo('en'), 'pt');
});

test('lerTextosDaLingua: em português é null sem pedir nada; as outras vêm do catalogo.<l>.json; um erro dá null', async () => {
  rede = redeFalsa({ textos: TEXTOS });
  const env = envFalso();
  assert.equal(await lerTextosDaLingua(env, 'pt'), null);
  assert.equal(await lerTextosDaLingua(env, 'xx'), null);
  assert.equal(rede.chamadas.length, 0);
  const fr = await lerTextosDaLingua(env, 'fr');
  assert.equal(fr.produtos['babygrow-com-nome'].nome, 'Babygrow brodé');
  assert.equal(rede.chamadas[0].url, `${SITE}/assets/catalogo.fr.json`);
  assert.deepEqual(rede.chamadas[0].init.cf, { cacheTtl: 60, cacheEverything: true }, 'a mesma cache do catálogo');
  rede.repor();
  rede = redeFalsa({});   // 404
  assert.equal(await calar(() => lerTextosDaLingua(env, 'en')), null);
  rede.repor();
  rede = redeFalsa({ textos: { en: { v: 1, lingua: 'fr', produtos: {} } } });   // a língua não é a pedida
  assert.equal(await calar(() => lerTextosDaLingua(env, 'en')), null);
  rede.repor();
  rede = redeFalsa({ textos: { en: { v: 9, lingua: 'en', produtos: {} } } });   // uma forma que não conhecemos
  assert.equal(await calar(() => lerTextosDaLingua(env, 'en')), null);
  // o endereço dos textos vem do do catálogo, quando este se mudou
  rede.repor();
  rede = redeFalsa({});
  const outro = envFalso({ CATALOGO_URL: 'https://outro.exemplo/x/catalogo.json' });
  const originalFetch = globalThis.fetch; const pedidos = [];
  globalThis.fetch = async (u) => { pedidos.push(String(u)); return Response.json({ v: 1, lingua: 'en', produtos: {} }); };
  try { await lerTextosDaLingua(outro, 'en'); } finally { globalThis.fetch = originalFetch; }
  assert.deepEqual(pedidos, ['https://outro.exemplo/x/catalogo.en.json']);
});

test('traduzirLinhas: o nome e as escolhas; o texto da personalização e o que não tem tradução ficam; sem textos, tudo igual', () => {
  const linhas = [
    { produto: 'babygrow-com-nome', nome: 'Babygrow', qtd: 1, texto: 'Clara', escolhas: ['Tamanho: 1 mês', 'Cor: Rosa', 'Nome a bordar: Clara'], total_cents: 1990 },
    { produto: 'manta-remalhada', nome: 'Manta remalhada', qtd: 1, texto: '', escolhas: ['Cor: Areia', 'Língua da frase: Français'], total_cents: 2190 },
    { produto: 'saiu-do-catalogo', nome: 'Saiu', qtd: 1, texto: '', escolhas: ['Tamanho: 2 anos'], total_cents: 1000 },
    { produto: 'babygrow-com-nome', nome: 'Babygrow', qtd: 1, texto: '', escolhas: ['Tamanho: 9 anos', 'Cor: Verde', 'Sem dois pontos'], total_cents: 1 },
  ];
  const copia = JSON.parse(JSON.stringify(linhas));
  const en = traduzirLinhas(TEXTOS.en, linhas);
  assert.deepEqual(en[0], { ...linhas[0], nome: 'Embroidered Babygrow', escolhas: ['Size: 1 month', 'Colour: Pink', 'Embroidered name: Clara'] });
  assert.deepEqual(en[1].escolhas, ['Colour: Sand', 'Language of the phrase: Français'], 'o valor da língua da frase nunca se traduz');
  assert.deepEqual(en[2], linhas[2], 'um produto sem textos fica como está');
  assert.deepEqual(en[3].escolhas, ['Size: 9 anos', 'Colour: Verde', 'Sem dois pontos'], 'o que não tem tradução fica; o rótulo sim');
  const fr = traduzirLinhas(TEXTOS.fr, linhas);
  assert.deepEqual(fr[0].escolhas, ['Taille : 1 mois', 'Couleur : Rose', 'Prénom brodé : Clara']);
  assert.deepEqual(linhas, copia, 'não muda as linhas de quem chama');
  assert.equal(traduzirLinhas(null, linhas), linhas);
  assert.deepEqual(traduzirLinhas(TEXTOS.en, undefined), []);
});

test('traduzirMensagem: as frases com marcadores (R.conferirEscolha, contas.js, cupoes.js) saem na língua, com o nome do produto traduzido', () => {
  assert.equal(traduzirMensagem('pt', 'Escolhe o tamanho de «Babygrow».'), 'Escolhe o tamanho de «Babygrow».');
  assert.equal(traduzirMensagem('en', 'Escolhe o tamanho de «Babygrow».', { Babygrow: 'Embroidered Babygrow' }), 'Choose the size of “Embroidered Babygrow”.');
  assert.equal(traduzirMensagem('fr', 'O tamanho 1 mês de «Babygrow» está esgotado.', { Babygrow: 'Babygrow brodé', '1 mês': '1 mois' }), 'La taille 1 mois de « Babygrow brodé » est épuisée.');
  // o mais específico ganha: «Grupo: valor» de «produto» está esgotado ≠ «produto» está esgotado
  assert.equal(traduzirMensagem('en', '«Texto: Irmã mais velha» de «T-shirt «Fui promovido»» está esgotado.'), '“Texto: Irmã mais velha” of “T-shirt «Fui promovido»” is sold out.');
  assert.equal(traduzirMensagem('en', '«Babygrow» está esgotado.'), '“Babygrow” is sold out.');
  assert.equal(traduzirMensagem('fr', 'O código postal tem no máximo 12 caracteres.'), 'Le code postal comporte 12 caractères au maximum.');
  // sem tradução, o português; uma língua que não existe, também
  assert.equal(traduzirMensagem('en', 'Uma frase que ninguém previu.'), 'Uma frase que ninguém previu.');
  assert.equal(traduzirMensagem('xx', 'Escreve a morada.'), 'Escreve a morada.');
  assert.equal(traduzirMensagem('en', undefined), '');
});

/* ---------------------------------------------------------------- a cobertura dos dicionários */

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const FICHEIROS = ['index.js', 'email.js', 'email-html.js', 'stripe.js', 'catalogo.js', 'avisos.js', 'cupoes.js', 'contas.js', 'painel.js', 'lingua.js'];
const frasesDoWorker = () => {
  const fonte = FICHEIROS.map((f) => fs.readFileSync(path.join(AQUI, '..', f), 'utf8')).join('\n');
  return new Set([...fonte.matchAll(/\bt\('((?:[^'\\]|\\.)*)'/g)].map((m) => m[1].replace(/\\(.)/g, '$1')));
};
// as frases que o Worker diz ao cliente e que não passam por um t('…') literal: as de outros módulos (as mensagens de
// R.conferirEscolha, contas.js, cupoes.js) chegam a traduzirMensagem
const DE_OUTROS_MODULOS = [
  '«{nome}» já não se vende no site.', '«{nome}» está esgotado.', 'Escolhe o tamanho de «{nome}».', 'O tamanho {tamanho} de «{nome}» está esgotado.',
  'Escolhe a cor de «{nome}».', 'A cor {cor} de «{nome}» está esgotada.', '«{valor}» já não é uma escolha de «{nome}». Escolhe outra vez.',
  '«{grupo}: {valor}» de «{nome}» está esgotado.', 'Escreve «{rotulo}» de «{nome}», ou tira a personalização.', 'Escreve «{rotulo}» de «{nome}».',
  '«{rotulo}» de «{nome}» tem mais de {max} caracteres.', '«{rotulo}» de «{nome}» tem caracteres que não se podem usar.',
  'O carrinho está vazio.', 'O carrinho tem produtos a mais: divide a encomenda em duas.', 'Um produto do carrinho não se reconhece. Vê o carrinho outra vez.',
  'Um produto do carrinho já não se vende no site. Tira-o do carrinho para continuar.', 'A quantidade de cada produto vai de 1 a {max}.',
  'Escreve o teu nome.', 'Escreve um email como nome@exemplo.pt.', 'Escreve o telemóvel com 9 algarismos.', 'O NIF não está certo. Confirma-o ou deixa-o em branco.',
  'Escreve a morada.', 'Escreve o código postal.', 'O código postal tem no máximo {max} caracteres.', 'Escreve o código postal como 9500-000.',
  'Escreve o código postal como 4440-000.', 'Em Portugal continental o código postal começa por 1 a 8. Para os Açores e a Madeira, escolhe essa entrega.',
  'Nos Açores e na Madeira o código postal começa por 9. Para Portugal continental, escolhe essa entrega.', 'Escreve a localidade.', 'Escolhe o país.',
  'Escolhe o país da lista: esta entrega é só para a União Europeia.', 'A mensagem para o cartão tem mais de {max} caracteres.', 'As notas têm mais de {max} caracteres.',
  'Pedido inválido.', 'Escolhe como queres receber a encomenda.', 'Para esta entrega, os portes e o prazo são sob consulta: fala connosco no Instagram.',
  'Para encomendar, aceita os termos e condições.', 'Pedido inválido: falta o total.',
  // as que se escolhem por uma variável (t(ERRO), t(a ? b : c)) ou por outro caminho (os títulos das secções do email)
  'Demasiadas tentativas. Espera um minuto e tenta outra vez.', 'Não foi possível abrir o pagamento. Tenta outra vez ou manda-nos mensagem no Instagram.',
  'Não foi possível registar a encomenda agora. Tenta daqui a pouco ou manda-nos mensagem no Instagram.', 'Este email já tem muitos avisos à espera. Fala connosco no Instagram.',
  'Não conseguimos guardar mais avisos agora. Fala connosco no Instagram.', 'Entrega', 'Oferta', 'Pagar por Multibanco', 'Mensagem para o cartão: «{mensagem}»', 'tamanho', 'cor',
  'Este cupão não existe ou já não vale.', 'O cupão {codigo} só vale a partir de {data}.', 'O cupão {codigo} acabou a {data}.', 'O cupão {codigo} é para compras a partir de {valor}.',
  'O cupão {codigo} já foi usado o número de vezes que podia.', 'O cupão {codigo} só se usa uma vez por pessoa, e já foi usado com este email.',
  'O cupão {codigo} é de portes grátis e não se aplica a esta entrega.', 'O cupão {codigo} não dá desconto nestes artigos.',
];

/* A lista DE_OUTROS_MODULOS é à mão; este teste lê as mensagens dos próprios módulos (as frases de R.conferirEscolha, de
   contas.js e de porQueNaoVale em cupoes.js) e falha quando um deles ganha uma que a lista não tem (e, por isso, que
   ninguém conferiu nos dicionários). Os {marcadores} comparam-se sem o nome (`${x}` e `{nome}` são «{}»). */
const REGRAS = path.join(AQUI, '../../../src/lib/regras.mjs');
const fatia = (texto, de, ate) => { const i = texto.indexOf(de); assert.ok(i >= 0, `não encontrei «${de}»`); const f = texto.indexOf(ate, i + de.length); return texto.slice(i, f < 0 ? undefined : f); };
const frasesDosModulos = () => {
  const modulos = [
    fatia(fs.readFileSync(REGRAS, 'utf8'), 'export function conferirEscolha', '\nexport function portesDe'),
    fs.readFileSync(path.join(AQUI, '../contas.js'), 'utf8'),
    fatia(fs.readFileSync(path.join(AQUI, '../cupoes.js'), 'utf8'), 'export function porQueNaoVale', '\n}\n'),
  ];
  const frases = new Set();
  for (const fonte of modulos) {
    for (const m of fonte.matchAll(/'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g)) {
      const texto = (m[1] ?? m[2]).replace(/\\(.)/g, '$1').replace(/\$\{[^}]*\}/g, '{}');
      // uma frase: maiúscula (ou «) no princípio, espaços lá dentro, ponto final
      if (/^[A-ZÀ-Ú«][^]* [^]*[.!?»]$/.test(texto) && !/^[A-Z]{2,}/.test(texto)) frases.add(texto);
    }
  }
  return frases;
};
const semNomes = (f) => f.replace(/\{\w*\}/g, '{}');

test('mensagens dos outros módulos: nenhuma que o dicionário não confira (a lista DE_OUTROS_MODULOS acompanha R.conferirEscolha, contas.js e cupoes.js)', () => {
  const lista = new Set(DE_OUTROS_MODULOS.map(semNomes));
  const doModulo = frasesDosModulos();
  assert.ok(doModulo.size >= 30, `só ${doModulo.size} mensagens nos módulos (o teste deixou de as achar?)`);
  assert.deepEqual([...doModulo].filter((f) => !lista.has(f)), [], 'uma mensagem nova num módulo: acrescenta-a (com a tradução) a DE_OUTROS_MODULOS e aos dicionários');
});

test('dicionários: cada frase do Worker (t(…) e as mensagens dos outros módulos) tem tradução em inglês e em francês, com os marcadores e a tipografia', () => {
  const frases = frasesDoWorker();
  assert.ok(frases.size > 60, `só ${frases.size} frases no Worker`);
  for (const f of DE_OUTROS_MODULOS) frases.add(f);
  for (const [l, d] of [['en', EN], ['fr', FR]]) {
    assert.deepEqual([...frases].filter((f) => typeof d[f] !== 'string' || !d[f].trim()), [], `${l}: sem tradução`);
    for (const f of frases) {
      for (const m of f.match(/\{\w+\}/g) || []) assert.ok(d[f].includes(m), `${l}: «${f}» perdeu o ${m}`);
      assert.ok(!/[<>"]/.test(d[f]), `${l}: «${f}» com HTML ou aspas`);
    }
    if (l === 'fr') for (const f of frases) assert.doesNotMatch(FR[f], / [!?:;»%]|« /, `fr: «${FR[f]}» sem o espaço inseparável`);
  }
});
