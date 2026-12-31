/* O GET /encomenda (a resposta pública, sem dados pessoais) e as rotas do painel (o segredo, a
   lista, a ficha, os estados e as transições proibidas, as notas, a saúde). */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { razaoParaNao, TRANSICOES_PAINEL, ESTADOS, metadadosDe, resumoDeMetadados, gravarEncomenda } from '../encomenda.js';
import { catalogoDeEnsaio, envFalso, redeFalsa, TEXTOS, pedir, pedidoValido, clienteValido, moradaValida, registar, bearer, ORIGEM } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });
const porCorreio = (sobre = {}) => ({ entrega: 'continente', cliente: clienteValido(moradaValida()), total_cents: 2380, ...sobre });

test('GET /encomenda: com a chave certa dá só o que a pessoa já sabe (§3); sem ela, ou errada, 404', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  const { encomenda, chave } = await registar(worker, env, porCorreio({ total_cents: 2380, cliente: clienteValido({ ...moradaValida(), nif: '123456789' }), oferta: true, mensagem: 'Para a avó Rosa', notas: 'Deixar no café' }));
  const r = await pedir(worker, env, 'GET', `/encomenda?e=${encomenda}&c=${chave}`, { cabecalhos: { Origin: ORIGEM } });
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('Access-Control-Allow-Origin'), ORIGEM);
  assert.deepEqual(r.json, {
    encomenda, estado: 'registada', modo: 'encomenda', entrega: 'continente', portes_por_confirmar: false,
    linhas: [{ nome: 'Babygrow', qtd: 1, total_cents: 1990, escolhas: ['Tamanho: 1 mês', 'Cor: Rosa', 'Nome a bordar: Clara'] }],
    artigos_cents: 1990, portes_cents: 390, total_cents: 2380,
    cliente: { nome: 'Maria' },
  });
  const texto = JSON.stringify(r.json);
  for (const proibido of ['maria@exemplo.pt', '912', '123456789', chave, 'Rua das Flores', '4440', 'Valongo', 'Fernanda', 'avó Rosa', 'café']) {
    assert.equal(texto.includes(proibido), false, `não pode levar «${proibido}»`);
  }
  for (const mau of [`/encomenda?e=${encomenda}&c=${'A'.repeat(20)}`, `/encomenda?e=${encomenda}`, `/encomenda?e=FK-20261109-ZZZZZZ&c=${chave}`, `/encomenda?e=${encomenda.toLowerCase()}&c=${chave}`, `/encomenda?e=${encomenda.replace('FK-', 'LF-')}&c=${chave}`, '/encomenda?e=order:x&c=y', `/encomenda?e=${encomenda}&c=${chave.toLowerCase()}`]) {
    const m = await pedir(worker, env, 'GET', mau);
    assert.equal(m.status, 404, mau);
    assert.deepEqual(m.json, { erro: 'Encomenda não encontrada.' });
  }
  const falta = await pedir(worker, env, 'GET', '/encomenda');
  assert.equal(falta.status, 400);
  assert.deepEqual(falta.json, { erro: 'Falta o número da encomenda.' });
});

test('GET /encomenda?s=: pela sessão da Stripe (só as que este Worker abriu), e a sessão paga adianta-se ao webhook', async () => {
  let paga = false;
  rede = redeFalsa({
    catalogo: catalogoDeEnsaio({ modo: 'online' }),
    stripe: (url, init) => (init.method === 'GET'
      ? Response.json({ id: 'cs_test_a1b2c3d4e5f6', payment_status: paga ? 'paid' : 'unpaid' })
      : Response.json({ id: 'cs_test_a1b2c3d4e5f6', url: 'https://checkout.stripe.com/c/pay/cs_test_a1b2c3d4e5f6' })),
  });
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const { encomenda } = await registar(worker, env);
  const antes = await pedir(worker, env, 'GET', '/encomenda?s=cs_test_a1b2c3d4e5f6');
  assert.equal(antes.status, 200);
  assert.equal(antes.json.encomenda, encomenda);
  assert.equal(antes.json.estado, 'pendente');
  assert.equal(antes.json.modo, 'online');
  paga = true;
  const depois = await pedir(worker, env, 'GET', '/encomenda?s=cs_test_a1b2c3d4e5f6');
  assert.equal(depois.json.estado, 'paga', 'mostra «paga» pela sessão…');
  assert.equal(JSON.parse(await env.ORDERS.get(`order:${encomenda}`)).estado, 'pendente', '…mas quem grava é o webhook');
  const chamadas = rede.stripe().length;
  assert.equal((await pedir(worker, env, 'GET', '/encomenda?s=cs_test_outra_sessao')).status, 404);
  assert.equal((await pedir(worker, env, 'GET', '/encomenda?s=lixo')).status, 404);
  assert.equal(rede.stripe().length, chamadas, 'uma sessão que não é nossa nem chega à Stripe');
});

test('GET /encomenda à espera do Multibanco: a referência vem do PaymentIntent da sessão (antes do webhook) e, depois, da encomenda; paga, já não', async () => {
  const MB = { entity: '12345', reference: '123 456 789', expires_at: 1800600000, hosted_voucher_url: 'https://payments.stripe.com/multibanco/voucher/x' };
  let pi = null;
  rede = redeFalsa({
    catalogo: catalogoDeEnsaio({ modo: 'online' }),
    stripe: (url, init) => (init.method === 'GET'
      ? Response.json({ id: 'cs_test_a1b2c3d4e5f6', status: 'complete', payment_status: 'unpaid', payment_intent: pi })
      : Response.json({ id: 'cs_test_a1b2c3d4e5f6', url: 'https://checkout.stripe.com/c/pay/cs_test_a1b2c3d4e5f6' })),
  });
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const { encomenda, chave } = await registar(worker, env);
  const pela = `/encomenda?e=${encomenda}&c=${chave}&s=cs_test_a1b2c3d4e5f6`;
  // ainda sem PaymentIntent (a pessoa não escolheu o meio): nada de referência
  assert.equal((await pedir(worker, env, 'GET', pela)).json.multibanco, undefined);
  pi = { id: 'pi_mb', object: 'payment_intent', status: 'requires_action', next_action: { type: 'multibanco_display_details', multibanco_display_details: MB } };
  const r = await pedir(worker, env, 'GET', pela);
  assert.equal(r.json.estado, 'pendente');
  assert.deepEqual(r.json.multibanco, { entidade: '12345', referencia: '123 456 789', validade: 1800600000 }, 'sem o endereço da Stripe: só o que a pessoa precisa para pagar');
  assert.match(rede.stripe().at(-1).url, /\/checkout\/sessions\/cs_test_a1b2c3d4e5f6\?expand%5B%5D=payment_intent$/);
  // gravada pelo webhook: vem da encomenda, também sem a sessão no endereço (a ligação do email)
  const kv = JSON.parse(await env.ORDERS.get(`order:${encomenda}`));
  await gravarEncomenda(env, { ...kv, stripe: { ...kv.stripe, payment_intent: 'pi_mb', multibanco: { entidade: '12345', referencia: '123 456 789', validade: 1800600000, url: MB.hosted_voucher_url } } });
  assert.deepEqual((await pedir(worker, env, 'GET', `/encomenda?e=${encomenda}&c=${chave}`)).json.multibanco, { entidade: '12345', referencia: '123 456 789', validade: 1800600000 });
  // paga: já não há referência a mostrar
  const pago = JSON.parse(await env.ORDERS.get(`order:${encomenda}`));
  await gravarEncomenda(env, { ...pago, estado: 'paga' });
  assert.equal((await pedir(worker, env, 'GET', `/encomenda?e=${encomenda}&c=${chave}`)).json.multibanco, undefined);
});

test('o painel: sem o bearer 401, com o bearer errado 401, sem segredo no Worker 503, sem CORS', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  assert.equal((await pedir(worker, env, 'GET', '/painel/saude')).status, 401);
  assert.equal((await pedir(worker, env, 'GET', '/painel/saude', { cabecalhos: bearer('segredo-do-painel-de-tesTE') })).status, 401, 'outro segredo do mesmo tamanho');
  assert.equal((await pedir(worker, env, 'GET', '/painel/saude', { cabecalhos: bearer('outro') })).status, 401);
  assert.equal((await pedir(worker, env, 'GET', '/painel/encomendas', { cabecalhos: { Authorization: 'Basic abc' } })).status, 401);
  assert.equal((await pedir(worker, env, 'GET', '/painel/saude', { cabecalhos: bearer() })).status, 200);
  assert.equal((await pedir(worker, envFalso({ PAINEL_SEGREDO: '' }), 'GET', '/painel/saude', { cabecalhos: bearer() })).status, 503);
  const semCors = await pedir(worker, env, 'GET', '/painel/saude', { cabecalhos: { ...bearer(), Origin: ORIGEM } });
  assert.equal(semCors.headers.get('Access-Control-Allow-Origin'), null, 'o painel não tem CORS');
});

test('GET /painel/saude diz o modo e o que está ligado (booleanos), e o erro do catálogo quando não se lê', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const r = await pedir(worker, envFalso({ RESEND_API_KEY: 're_x', STORE_EMAIL: 'loja@exemplo.pt' }), 'GET', '/painel/saude', { cabecalhos: bearer() });
  assert.deepEqual(r.json, { ok: true, modo: 'encomenda', stripe: false, webhook: false, email: true, dona: true, catalogo: 'ok' });
  rede.repor();
  rede = redeFalsa({ catalogo: catalogoDeEnsaio({ modo: 'online' }) });
  const online = await pedir(worker, envFalso({ STRIPE_SECRET_KEY: 'sk_x', STRIPE_WEBHOOK_SECRET: 'whsec_x' }), 'GET', '/painel/saude', { cabecalhos: bearer() });
  assert.deepEqual(online.json, { ok: true, modo: 'online', stripe: true, webhook: true, email: false, dona: false, catalogo: 'ok' });
  rede.repor();
  rede = redeFalsa({ catalogo: null });
  const semCat = await pedir(worker, envFalso(), 'GET', '/painel/saude', { cabecalhos: bearer() });
  assert.equal(semCat.json.ok, true);
  assert.equal(semCat.json.modo, null);
  assert.match(semCat.json.catalogo, /HTTP 404/);
  rede.repor();
  rede = redeFalsa({ catalogo: { ...catalogoDeEnsaio(), v: 4 } });
  const versao = await pedir(worker, envFalso({ MODO: 'encomenda' }), 'GET', '/painel/saude', { cabecalhos: bearer() });
  assert.match(versao.json.catalogo, /versão 4, e o Worker só conhece a 3/);
  assert.equal(versao.json.modo, 'encomenda', 'com o travão, o modo sabe-se na mesma');
});

test('a lista do painel: as mais recentes primeiro, com o resumo, e os filtros por estado, dia e texto', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  const a = await registar(worker, env, { cliente: { nome: 'José Antão', email: 'jose@exemplo.pt', telefone: '911111111' } });
  await new Promise((r) => setTimeout(r, 5));
  const b = await registar(worker, env, porCorreio({ cliente: { nome: 'Maria Conceição', email: 'conceicao@exemplo.pt', telefone: '922 222 222', ...moradaValida() } }));
  const lista = await pedir(worker, env, 'GET', '/painel/encomendas', { cabecalhos: bearer() });
  assert.equal(lista.status, 200);
  assert.equal(lista.json.total, 2);
  assert.equal(lista.json.pagina, 1);
  assert.equal(lista.json.paginas, 1);
  assert.deepEqual(lista.json.encomendas.map((e) => e.encomenda), [b.encomenda, a.encomenda]);
  const resumo = lista.json.encomendas[1];
  assert.deepEqual(Object.keys(resumo).sort(), ['actualizada_em', 'cliente', 'criada_em', 'encomenda', 'entrega', 'estado', 'linhas', 'modo', 'total_cents']);
  assert.deepEqual(resumo.cliente, { nome: 'José Antão', telefone: '911111111' });
  assert.deepEqual(resumo.linhas, [{ nome: 'Babygrow', qtd: 1, produto: 'babygrow-com-nome' }]);
  assert.equal(resumo.estado, 'registada');
  assert.equal(resumo.entrega, 'mao');
  assert.equal(lista.json.encomendas[0].entrega, 'continente');
  assert.equal(lista.json.encomendas[0].total_cents, 2380);
  assert.equal(JSON.stringify(lista.json).includes('jose@exemplo.pt'), false, 'o resumo não leva o email');
  const q = async (s) => (await pedir(worker, env, 'GET', `/painel/encomendas?${s}`, { cabecalhos: bearer() })).json;
  assert.deepEqual((await q('q=conceicao')).encomendas.map((e) => e.encomenda), [b.encomenda], 'sem acentos nem maiúsculas');
  assert.deepEqual((await q('q=ANTÃO')).encomendas.map((e) => e.encomenda), [a.encomenda]);
  assert.deepEqual((await q('q=JOSE@')).encomendas.map((e) => e.encomenda), [a.encomenda], 'pelo email');
  assert.deepEqual((await q('q=922222')).encomendas.map((e) => e.encomenda), [b.encomenda], 'o telefone compara-se só pelos algarismos');
  assert.deepEqual((await q(`q=${a.encomenda.slice(-6).toLowerCase()}`)).encomendas.map((e) => e.encomenda), [a.encomenda], 'pelo id');
  const hoje = a.encomenda.slice(3, 11).replace(/(\d{4})(\d{2})(\d{2})/, '$1-$2-$3');
  assert.equal((await q(`desde=${hoje}&ate=${hoje}`)).total, 2);
  assert.equal((await q('ate=2020-01-01')).total, 0);
  assert.equal((await q('desde=lixo')).total, 2, 'um dia que não é dia não filtra');
  assert.equal((await q('estado=paga')).total, 0);
  assert.equal((await q('estado=registada')).total, 2);
  assert.equal((await q('pagina=2')).encomendas.length, 0);
  assert.equal((await pedir(worker, env, 'POST', '/painel/encomendas', { cabecalhos: bearer(), corpo: {} })).status, 405);
});

test('os metadados da chave cabem em 1 024 BYTES (não caracteres), mesmo com nomes acentuados e um carrinho enorme', () => {
  const nomeLongo = 'T-shirt «Fui promovido a irmão mais velho» ção ção ção';
  const enc = { estado: 'registada', modo: 'encomenda', entrega: 'mao', total_cents: 1, criada_em: new Date().toISOString(), actualizada_em: new Date().toISOString(), cliente: { nome: '鈴木'.repeat(60), telefone: '9'.repeat(50), email: `${'e'.repeat(200)}@x.pt` }, linhas: Array.from({ length: 50 }, () => ({ nome: nomeLongo, qtd: 20 })) };
  const m = metadadosDe(enc);
  const bytes = new TextEncoder().encode(JSON.stringify(m)).length;
  assert.ok(bytes <= 1024, `tem ${bytes} bytes`);
  assert.ok(JSON.stringify(m).length < bytes, 'em caracteres pareceria caber mais: conta-se em bytes');
  assert.ok(m.mais > 0, 'diz quantas linhas ficaram de fora');
  assert.equal(m.linhas.length + m.mais, 50);
  assert.equal(metadadosDe({ ...enc, linhas: [{ nome: 'Babygrow', qtd: 1 }] }).mais, undefined, 'quando cabe tudo, não há «mais»');
});

test('a lista do painel diz que produto é cada linha (é dele a fotografia); numa encomenda antiga, só o nome', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  const { encomenda } = await registar(worker, env);
  const r = await pedir(worker, env, 'GET', '/painel/encomendas', { cabecalhos: bearer() });
  const ficha = await pedir(worker, env, 'GET', `/painel/encomendas/${encomenda}`, { cabecalhos: bearer() });
  assert.deepEqual(r.json.encomendas[0].linhas, ficha.json.linhas.map((l) => ({ nome: l.nome, qtd: l.qtd, produto: l.produto })));
  assert.ok(r.json.encomendas[0].linhas[0].produto, 'o produto vem escrito');
  assert.deepEqual(resumoDeMetadados('order:FK-20261109-7K2Q9M', { estado: 'paga', linhas: [['Babygrow', 1]] }).linhas, [{ nome: 'Babygrow', qtd: 1 }]);
  assert.deepEqual(metadadosDe({ linhas: [{ nome: 'Babygrow', qtd: 2 }] }).linhas, [['Babygrow', 2]], 'sem produto, não fica um texto vazio');
});

test('a ficha do painel traz a encomenda inteira; um id que não existe, 404', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  const { encomenda, chave } = await registar(worker, env, { cliente: clienteValido({ nif: '123456789' }) });
  const r = await pedir(worker, env, 'GET', `/painel/encomendas/${encomenda}`, { cabecalhos: bearer() });
  assert.equal(r.status, 200);
  assert.equal(r.json.chave, chave);
  assert.equal(r.json.cliente.email, 'maria@exemplo.pt');
  assert.equal(r.json.cliente.nif, '123456789');
  assert.equal(r.json.linhas[0].texto, 'Clara');
  assert.equal((await pedir(worker, env, 'GET', '/painel/encomendas/FK-20261109-ZZZZZZ', { cabecalhos: bearer() })).status, 404);
  assert.equal((await pedir(worker, env, 'GET', '/painel/encomendas/lixo', { cabecalhos: bearer() })).status, 404);
  assert.equal((await pedir(worker, env, 'GET', '/painel/outra', { cabecalhos: bearer() })).status, 404);
  assert.equal((await pedir(worker, env, 'POST', `/painel/encomendas/${encomenda}`, { cabecalhos: bearer(), corpo: {} })).status, 405);
  assert.equal((await pedir(worker, env, 'GET', `/painel/encomendas/${encomenda}/estado`, { cabecalhos: bearer() })).status, 405);
});

/* ---------------------------------------------------------------- todas, para o ficheiro */

/* As encomendas todas, lote a lote, como o painel as pede. */
async function todas(env) {
  const lotes = [];
  let cursor = '';
  do {
    const r = await pedir(worker, env, 'GET', `/painel/exportar${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, { cabecalhos: bearer() });
    assert.equal(r.status, 200, r.texto);
    lotes.push(r.json.encomendas);
    cursor = r.json.cursor;
  } while (cursor);
  assert.equal(cursor, null);
  return lotes;
}

test('exportar: todas as encomendas, 40 de cada vez, até o cursor acabar: nenhuma falta nem se repete', async () => {
  const env = envFalso();
  assert.deepEqual((await pedir(worker, env, 'GET', '/painel/exportar', { cabecalhos: bearer() })).json, { encomendas: [], cursor: null }, 'ainda sem nenhuma');
  const A = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const numeros = Array.from({ length: 85 }, (_, i) => `FK-202701${String(1 + (i % 28)).padStart(2, '0')}-${A[i % 32]}${A[Math.floor(i / 32)]}AAAA`);
  for (const n of numeros) await env.ORDERS.put(`order:${n}`, JSON.stringify({ encomenda: n, cliente: { nome: `Conceição ${n}` } }), { metadata: { estado: 'paga' } });
  await env.ORDERS.put('session:cs_x', numeros[0]);
  const lotes = await todas(env);
  assert.deepEqual(lotes.map((l) => l.length), [40, 40, 5]);
  assert.deepEqual(lotes.flat().map((e) => e.encomenda).sort(), [...numeros].sort());
  assert.ok(lotes.flat().every((e) => e.cliente.nome === `Conceição ${e.encomenda}`));
});

test('exportar: cada encomenda inteira e como está agora, mesmo que a lista ainda a mostre como estava', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  const x = await registar(worker, env);
  const chave = `order:${x.encomenda}`, copia = env.ORDERS.dados.get(chave);
  const nota = await pedir(worker, env, 'POST', `/painel/encomendas/${x.encomenda}/nota`, { cabecalhos: bearer(), corpo: { texto: 'Para a Conceição; ela disse «sim» e "já"\nObrigada!', por: 'loja@exemplo.pt' } });
  assert.equal(nota.status, 200, nota.texto);
  assert.equal((await pedir(worker, env, 'POST', `/painel/encomendas/${x.encomenda}/estado`, { cabecalhos: bearer(), corpo: { estado: 'paga', por: 'loja@exemplo.pt' } })).status, 200);
  // a cópia do KV atrasa-se: a lista ainda diz o estado de antes
  env.ORDERS.dados.set(chave, copia);
  assert.notEqual((await pedir(worker, env, 'GET', '/painel/encomendas', { cabecalhos: bearer() })).json.encomendas[0].estado, 'paga');
  const [[e]] = await todas(env);
  assert.deepEqual(e, (await pedir(worker, env, 'GET', `/painel/encomendas/${x.encomenda}`, { cabecalhos: bearer() })).json);
  assert.equal(e.estado, 'paga');
  assert.match(e.notas_painel.at(-1).texto, /^Para a Conceição; ela disse «sim» e "já"\s+Obrigada!$/);
});

test('exportar: uma que se apagou entre a lista e a leitura salta-se', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  const x = await registar(worker, env);
  const apagada = 'order:FK-20260101-ZZZZZZ', listar = env.ORDERS.list;
  await env.ORDERS.put(apagada, '{}', { metadata: { estado: 'paga' } });
  env.ORDERS.list = async (o) => { const r = await listar(o); await env.ORDERS.delete(apagada); return r; };
  assert.deepEqual((await todas(env)).flat().map((e) => e.encomenda), [x.encomenda]);
});

test('exportar: uma que não se consegue ler falha o lote inteiro, sem dados de ninguém nos registos', async (t) => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  const x = await registar(worker, env);
  const { cliente } = (await pedir(worker, env, 'GET', `/painel/encomendas/${x.encomenda}`, { cabecalhos: bearer() })).json;
  const dados = [...Object.values(cliente), x.chave].filter((v) => typeof v === 'string' && v);
  assert.ok(dados.length > 3, dados.join());
  const ditas = [], verdadeira = console.error;
  console.error = (...o) => { ditas.push(o.map(String).join(' ')); };
  t.after(() => { console.error = verdadeira; });
  const get = env.ENCOMENDA.get;
  env.ENCOMENDA.get = (nome) => (nome === x.encomenda ? { fetch: async () => { throw new Error('em baixo'); } } : get(nome));
  const r = await pedir(worker, env, 'GET', '/painel/exportar', { cabecalhos: bearer() });
  assert.equal(r.status, 500);
  assert.deepEqual(Object.keys(r.json), ['erro']);
  assert.match(ditas.join('\n'), /em baixo/);
  for (const d of dados) assert.ok(!ditas.join('\n').includes(d), 'um dado do cliente ficou no registo');
});

test('exportar: só com o segredo, e só se lê', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  const x = await registar(worker, env);
  for (const cabecalhos of [{}, bearer('errado')]) {
    const r = await pedir(worker, env, 'GET', '/painel/exportar', { cabecalhos });
    assert.equal(r.status, 401);
    assert.ok(!r.texto.includes(x.encomenda));
  }
  assert.equal((await pedir(worker, env, 'POST', '/painel/exportar', { cabecalhos: bearer(), corpo: {} })).status, 405);
});

const muda = (env, id, estado, extra = {}) => pedir(worker, env, 'POST', `/painel/encomendas/${id}/estado`, { cabecalhos: bearer(), corpo: { estado, por: 'dona@exemplo.pt', ...extra } });

test('entrega em mão: «registada» não passa a «pronta»; registada → paga → pronta → levantada, com o histórico e os emails', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso({ RESEND_API_KEY: 're_x', STORE_EMAIL: 'loja@exemplo.pt' });
  const { encomenda } = await registar(worker, env);
  rede.chamadas.length = 0;
  const cedo = await muda(env, encomenda, 'pronta');
  assert.equal(cedo.status, 409);
  assert.deepEqual(cedo.json, { erro: 'De «registada» só se passa a «paga», «anulada».' });
  assert.equal(rede.resend().length, 0, 'uma transição recusada não avisa ninguém');

  const paga = await muda(env, encomenda, 'paga', { nota: 'MB WAY recebido' });
  assert.equal(paga.status, 200, paga.texto);
  assert.equal(paga.json.estado, 'paga');
  assert.equal(paga.json.historico.length, 2);
  assert.deepEqual({ ...paga.json.historico[1], em: 'x' }, { em: 'x', estado: 'paga', por: 'dona@exemplo.pt', nota: 'MB WAY recebido' });
  assert.equal(paga.json.actualizada_em, paga.json.historico[1].em);
  let emails = rede.resend();
  assert.equal(emails.length, 1, 'marcada pela dona, só o cliente é avisado');
  assert.equal(emails[0].subject, `Pagamento recebido — encomenda ${encomenda}`);
  assert.match(emails[0].text, /Recebemos o teu pagamento\. Quando a encomenda estiver pronta, contactamos-te pelo WhatsApp para combinar o levantamento\./);
  assert.doesNotMatch(emails[0].text, /pré-visualização/, 'em modo «encomenda», a pré-visualização combina-se antes');
  assert.deepEqual({ ...paga.json.avisos.paga, em: 'x' }, { em: 'x', cliente: 'enviado', loja: 'não se aplica' });

  rede.chamadas.length = 0;
  const pronta = await muda(env, encomenda, 'pronta');
  assert.equal(pronta.status, 200, pronta.texto);
  emails = rede.resend();
  assert.equal(emails.length, 1);
  assert.equal(emails[0].subject, `A tua encomenda ${encomenda} está pronta`);
  assert.match(emails[0].text, /Vamos contactar-te pelo WhatsApp para combinar o levantamento\./);
  assert.equal(JSON.parse(await env.ORDERS.get(`order:${encomenda}`)).estado, 'pronta');
  assert.equal(env.ORDERS.dados.get(`order:${encomenda}`).metadata.estado, 'pronta', 'os metadados acompanham');

  rede.chamadas.length = 0;
  const levantada = await muda(env, encomenda, 'levantada');
  assert.equal(levantada.status, 200);
  assert.equal(rede.resend().length, 0, '«levantada» não manda email');
  assert.equal('levantada' in (levantada.json.avisos || {}), false);
  assert.deepEqual(levantada.json.historico.map((h) => h.estado), ['registada', 'paga', 'pronta', 'levantada']);
  const depois = await muda(env, encomenda, 'anulada');
  assert.equal(depois.status, 409);
  assert.deepEqual(depois.json, { erro: 'Uma encomenda «levantada» não muda mais de estado.' });
});

test('as transições proibidas dão 409 com a razão (a «pronta» de uma encomenda por CTT, a «enviada» de uma em mão…); «avisar: false» não manda email', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso({ RESEND_API_KEY: 're_x' });
  const mao = await registar(worker, env);
  const ctt = await registar(worker, env, porCorreio());
  rede.chamadas.length = 0;
  assert.equal((await muda(env, ctt.encomenda, 'paga', { avisar: false })).status, 200);
  assert.equal((await muda(env, mao.encomenda, 'paga', { avisar: false })).status, 200);
  const casos = [
    [ctt.encomenda, 'pronta', 'Só uma encomenda com entrega em mão fica «pronta»; uma que segue pelos CTT marca-se «enviada».'],
    [ctt.encomenda, 'levantada', 'Só uma encomenda com entrega em mão se marca «levantada».'],
    [mao.encomenda, 'enviada', 'Uma encomenda com entrega em mão não se marca «enviada»: marque-a «pronta» e, depois, «levantada».'],
    [mao.encomenda, 'paga', 'A encomenda já está «paga».'],
    [mao.encomenda, 'registada', 'De «paga» só se passa a «pronta», «levantada», «anulada».'],
    [ctt.encomenda, 'registada', 'De «paga» só se passa a «enviada», «anulada».'],
    [mao.encomenda, 'reembolsada', 'De «paga» só se passa a «pronta», «levantada», «anulada».'],
    [mao.encomenda, 'pendente', 'De «paga» só se passa a «pronta», «levantada», «anulada».'],
    [mao.encomenda, 'inventado', 'Esse estado não existe.'],
    [mao.encomenda, 'constructor', 'Esse estado não existe.'],
  ];
  for (const [id, estado, erro] of casos) {
    const r = await muda(env, id, estado);
    assert.equal(r.status, 409, `${estado}: ${r.texto}`);
    assert.deepEqual(r.json, { erro }, estado);
  }
  assert.equal((await pedir(worker, env, 'POST', `/painel/encomendas/${mao.encomenda}/estado`, { cabecalhos: bearer(), corpo: 'lixo' })).status, 400);
  assert.equal((await muda(env, 'FK-20261109-ZZZZZZ', 'paga')).status, 404);
  assert.equal(rede.resend().length, 0, '«avisar: false» e as recusas não mandam nada');
  assert.equal('avisos' in JSON.parse(await env.ORDERS.get(`order:${ctt.encomenda}`)), false);

  rede.chamadas.length = 0;
  let r = await muda(env, ctt.encomenda, 'enviada', { nota: 'CTT RR123456789PT' });
  assert.equal(r.status, 200);
  let emails = rede.resend();
  assert.equal(emails.length, 1);
  assert.equal(emails[0].subject, `A tua encomenda ${ctt.encomenda} seguiu`);
  assert.match(emails[0].text, /seguiu pelo correio para Rua das Flores, 10, 2\.º Esq\., 4440-503 Valongo\.\n\nCTT RR123456789PT/);
  assert.match(emails[0].html, /CTT RR123456789PT/);
  r = await muda(env, ctt.encomenda, 'anulada', { nota: 'Devolvemos o dinheiro por MB WAY.' });
  assert.equal(r.status, 200);
  emails = rede.resend();
  assert.equal(emails.at(-1).subject, `A tua encomenda ${ctt.encomenda} foi anulada`);
  // já estava paga: o email diz que se devolve o valor (22 nov 2026), e a nota da loja vem a seguir
  assert.match(emails.at(-1).text, /A tua encomenda foi anulada\. Como já estava paga, devolvemos-te o valor e avisamos-te quando estiver feito\.\n\nDevolvemos o dinheiro por MB WAY\./);
  assert.doesNotMatch(emails.at(-1).text, /14 dias|desistência/, 'anulada não fala da livre resolução');
  assert.deepEqual(r.json.historico.map((h) => h.estado), ['registada', 'paga', 'enviada', 'anulada']);
});

test('a tabela das transições do painel é a do contrato (§4), e está fechada sobre os estados', () => {
  assert.deepEqual(ESTADOS, ['registada', 'pendente', 'paga', 'pronta', 'enviada', 'levantada', 'anulada', 'reembolsada', 'falhou', 'expirou']);
  assert.deepEqual(TRANSICOES_PAINEL, {
    registada: ['paga', 'anulada'],
    pendente: ['paga', 'anulada'],
    paga: ['pronta', 'enviada', 'levantada', 'anulada'],
    pronta: ['levantada', 'anulada'],
    enviada: ['anulada'],
    falhou: ['paga', 'anulada'],
    expirou: ['paga', 'anulada'],
    levantada: [],
    anulada: [],
    reembolsada: [],
  });
  for (const [de, para] of Object.entries(TRANSICOES_PAINEL)) {
    assert.ok(ESTADOS.includes(de), de);
    for (const e of para) assert.ok(ESTADOS.includes(e), e);
    assert.equal(para.includes(de), false, 'nunca para o mesmo');
  }
  // Cada par (estado, entrega) × destino: só passa o que a tabela deixa E a entrega permite.
  const SO_MAO = ['pronta', 'levantada'];
  for (const de of ESTADOS) {
    for (const entrega of ['mao', 'continente', 'ilhas', 'ue', 'estrangeiro']) {
      for (const para of ESTADOS) {
        const pode = TRANSICOES_PAINEL[de].includes(para) && (entrega === 'mao' ? para !== 'enviada' : !SO_MAO.includes(para));
        assert.equal(razaoParaNao({ estado: de, entrega }, para) === null, pode, `${de} → ${para} (${entrega})`);
      }
    }
  }
  assert.notEqual(razaoParaNao({ estado: 'registada', entrega: 'mao' }, 'pronta'), null, 'a Franja Kids só produz depois do pagamento');
});

test('as notas do painel acrescentam-se e ficam na ficha', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const env = envFalso();
  const { encomenda } = await registar(worker, env);
  const r = await pedir(worker, env, 'POST', `/painel/encomendas/${encomenda}/nota`, { cabecalhos: bearer(), corpo: { texto: 'Pré-visualização enviada por mensagem.\nAprovou.', por: 'dona@exemplo.pt' } });
  assert.equal(r.status, 200);
  assert.equal(r.json.notas_painel.length, 1);
  assert.equal(r.json.notas_painel[0].texto, 'Pré-visualização enviada por mensagem.\nAprovou.');
  assert.equal(r.json.notas_painel[0].por, 'dona@exemplo.pt');
  assert.equal(r.json.estado, 'registada', 'uma nota não muda o estado');
  await pedir(worker, env, 'POST', `/painel/encomendas/${encomenda}/nota`, { cabecalhos: bearer(), corpo: { texto: 'Segunda nota' } });
  const ficha = await pedir(worker, env, 'GET', `/painel/encomendas/${encomenda}`, { cabecalhos: bearer() });
  assert.equal(ficha.json.notas_painel.length, 2);
  assert.equal(ficha.json.notas_painel[1].por, 'painel');
  const vazia = await pedir(worker, env, 'POST', `/painel/encomendas/${encomenda}/nota`, { cabecalhos: bearer(), corpo: { texto: '   ' } });
  assert.equal(vazia.status, 400);
  assert.equal(vazia.json.campo, 'texto');
});

test('língua: o GET /encomenda de uma encomenda inglesa traz as linhas traduzidas; a portuguesa (e a de antes das línguas) fica como estava', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio(), textos: TEXTOS });
  const env = envFalso();
  const en = await registar(worker, env, { lingua: 'en' });
  const r = await pedir(worker, env, 'GET', `/encomenda?e=${en.encomenda}&c=${en.chave}`, { cabecalhos: { Origin: ORIGEM } });
  assert.equal(r.status, 200);
  assert.deepEqual(r.json.linhas, [{ nome: 'Embroidered Babygrow', qtd: 1, total_cents: 1990, escolhas: ['Size: 1 month', 'Colour: Pink', 'Embroidered name: Clara'] }]);
  // a verdade guardada continua em português (a loja e o painel leem-na)
  const guardada = JSON.parse(await env.ORDERS.get(`order:${en.encomenda}`));
  assert.equal(guardada.linhas[0].nome, 'Babygrow');
  assert.deepEqual(guardada.linhas[0].escolhas, ['Tamanho: 1 mês', 'Cor: Rosa', 'Nome a bordar: Clara']);
  // pelo ?s= (a sessão) também
  const pt = await registar(worker, env, {});
  const rp = await pedir(worker, env, 'GET', `/encomenda?e=${pt.encomenda}&c=${pt.chave}`, { cabecalhos: { Origin: ORIGEM } });
  assert.equal(rp.json.linhas[0].nome, 'Babygrow');
  assert.deepEqual(rp.json.linhas[0].escolhas, ['Tamanho: 1 mês', 'Cor: Rosa', 'Nome a bordar: Clara']);
  // sem os textos da língua (404 no site), o que há: as linhas em português, sem estragar a página
  rede.repor();
  rede = redeFalsa({ catalogo: catalogoDeEnsaio() });
  const erros = console.error; console.error = () => {};
  let sem;
  try { sem = await pedir(worker, env, 'GET', `/encomenda?e=${en.encomenda}&c=${en.chave}`, { cabecalhos: { Origin: ORIGEM } }); } finally { console.error = erros; }
  assert.equal(sem.status, 200);
  assert.equal(sem.json.linhas[0].nome, 'Babygrow');
});
