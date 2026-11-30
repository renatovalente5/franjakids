/* O REEMBOLSO PELO PAINEL (30 nov 2026): POST /painel/encomendas/<id>/reembolso pede à Stripe o reembolso do que falta
   devolver de uma encomenda paga pela Stripe; o estado muda no webhook (charge.refunded), não aqui. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { gravarEncomenda } from '../encomenda.js';
import { catalogoDeEnsaio, envFalso, redeFalsa, pedir, registar, bearer } from './ajuda.mjs';

let rede;
afterEach(() => { if (rede) rede.repor(); rede = null; });

const reembolsar = (env, id, cab = bearer()) => pedir(worker, env, 'POST', `/painel/encomendas/${id}/reembolso`, { cabecalhos: cab, corpo: { por: 'dona@exemplo.pt' } });
const lerKV = async (env, id) => JSON.parse(await env.ORDERS.get(`order:${id}`));
/* Uma encomenda paga pela Stripe (o que o webhook deixa): o PaymentIntent, a hora do pagamento e «paga» no histórico. */
async function paga(env, sobre = {}) {
  const { encomenda } = await registar(worker, env);
  const kv = await lerKV(env, encomenda);
  const em = '2026-11-30T20:42:20.000Z';
  await gravarEncomenda(env, { ...kv, estado: 'paga', stripe: { ...(kv.stripe || {}), payment_intent: 'pi_pago', pago_em: em, metodo: 'mb_way' },
    historico: [...(kv.historico || []), { em, estado: 'paga', por: 'stripe' }], ...sobre });
  return encomenda;
}
const stripeQueReembolsa = (respostas) => (url, init) => {
  respostas.push({ url, init });
  if (url.endsWith('/refunds') && init.method === 'POST') return Response.json({ id: 're_1', object: 'refund', amount: 2380, status: 'succeeded' });
  return Response.json({});
};

test('reembolsar uma encomenda paga: um POST /v1/refunds com o PaymentIntent e a Idempotency-Key; o estado fica (muda no webhook)', async () => {
  const pedidos = [];
  rede = redeFalsa({ catalogo: catalogoDeEnsaio(), stripe: stripeQueReembolsa(pedidos) });
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const id = await paga(env);
  const r = await reembolsar(env, id);
  assert.equal(r.status, 200, r.texto);
  const chamada = pedidos.find((c) => c.url.endsWith('/refunds'));
  assert.ok(chamada, 'pediu o reembolso à Stripe');
  const corpo = new URLSearchParams(String(chamada.init.body));
  assert.equal(corpo.get('payment_intent'), 'pi_pago');
  assert.equal(corpo.get('reason'), 'requested_by_customer');
  assert.equal(corpo.get('metadata[encomenda]'), id);
  assert.equal(corpo.get('amount'), null, 'sem valor: a Stripe devolve o que falta');
  assert.equal(chamada.init.headers['Idempotency-Key'], `reembolso-${id}-0`);
  assert.equal(r.json.estado, 'paga', 'o estado só muda com o charge.refunded');
  assert.deepEqual({ ...r.json.stripe.reembolso, pedido_em: undefined }, { id: 're_1', estado: 'succeeded', valor_cents: 2380, pedido_em: undefined, por: 'dona@exemplo.pt' });
  assert.match(r.json.historico.at(-1).nota, /^Reembolso de 23,80 € pedido à Stripe\.$/);
  assert.equal(r.json.historico.at(-1).por, 'dona@exemplo.pt');
});

test('uma paga e depois anulada também se reembolsa (é para isso que se anula)', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio(), stripe: stripeQueReembolsa([]) });
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const id = await paga(env, { estado: 'anulada' });
  const r = await reembolsar(env, id);
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.estado, 'anulada');
});

test('não se reembolsa: por pagar, já reembolsada, ou sem a Stripe ligada (409 com a frase); sem o segredo, 401', async () => {
  const pedidos = [];
  rede = redeFalsa({ catalogo: catalogoDeEnsaio(), stripe: stripeQueReembolsa(pedidos) });
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const { encomenda: porPagar } = await registar(worker, env);
  const r1 = await reembolsar(env, porPagar);
  assert.equal(r1.status, 409);
  assert.match(r1.json.erro, /não foi paga pela Stripe/);
  const ja = await paga(env, { estado: 'reembolsada' });
  const r2 = await reembolsar(env, ja);
  assert.equal(r2.status, 409);
  assert.match(r2.json.erro, /já foi reembolsada/);
  const toda = await paga(env);
  const kv = await lerKV(env, toda);
  await gravarEncomenda(env, { ...kv, stripe: { ...kv.stripe, reembolsado_cents: kv.total_cents } });
  assert.equal((await reembolsar(env, toda)).status, 409, 'já devolvida por inteiro (no Dashboard) mas ainda sem o estado');
  assert.equal(pedidos.filter((c) => c.url.endsWith('/refunds')).length, 0, 'nenhuma destas chegou à Stripe');
  assert.equal((await reembolsar(env, toda, {})).status, 401);
  assert.equal((await reembolsar(env, 'FK-20261130-AAAAAA')).status, 404);
  const semStripe = envFalso({});
  rede.repor(); rede = redeFalsa({ catalogo: catalogoDeEnsaio(), stripe: stripeQueReembolsa(pedidos) });
  const outra = await paga(semStripe);
  const r3 = await reembolsar(semStripe, outra);
  assert.equal(r3.status, 409);
  assert.match(r3.json.erro, /não está ligada/);
});

test('a Stripe recusa (a chave sem a permissão dos reembolsos): 409 a dizê-lo, e nada se grava', async () => {
  rede = redeFalsa({ catalogo: catalogoDeEnsaio(), stripe: (url) => (url.endsWith('/refunds')
    ? Response.json({ error: { type: 'invalid_request_error', message: 'The provided key does not have the required permissions for this endpoint.' } }, { status: 403 })
    : Response.json({})) });
  const env = envFalso({ STRIPE_SECRET_KEY: 'rk_live_x' });
  const id = await paga(env);
  const antes = await lerKV(env, id);
  const r = await reembolsar(env, id);
  assert.equal(r.status, 409);
  assert.match(r.json.erro, /não tem a permissão dos reembolsos/);
  const depois = await lerKV(env, id);
  assert.equal(depois.stripe.reembolso, undefined);
  assert.equal(depois.historico.length, antes.historico.length);
});

test('um reembolso parcial antes (no Dashboard): a Idempotency-Key leva o que já se devolveu', async () => {
  const pedidos = [];
  rede = redeFalsa({ catalogo: catalogoDeEnsaio(), stripe: stripeQueReembolsa(pedidos) });
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const id = await paga(env);
  const kv = await lerKV(env, id);
  await gravarEncomenda(env, { ...kv, stripe: { ...kv.stripe, reembolsado_cents: 500 } });
  assert.equal((await reembolsar(env, id)).status, 200);
  assert.equal(pedidos.find((c) => c.url.endsWith('/refunds')).init.headers['Idempotency-Key'], `reembolso-${id}-500`);
});
