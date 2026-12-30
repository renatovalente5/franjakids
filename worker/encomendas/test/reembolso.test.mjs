/* O REEMBOLSO PELO PAINEL (30 nov 2026): POST /painel/encomendas/<id>/reembolso pede à Stripe o reembolso do que falta
   devolver de uma encomenda paga pela Stripe; o estado muda no webhook (charge.refunded), não aqui. */
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../index.js';
import { gravarEncomenda } from '../encomenda.js';
import { catalogoDeEnsaio, envFalso, redeFalsa, stripeDosReembolsos, pedir, registar, bearer } from './ajuda.mjs';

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
/* A rede com uma Stripe que devolve. → a Stripe (stripe.pedidos, stripe.reembolsos) */
function comStripe(sobre) {
  const stripe = stripeDosReembolsos(sobre);
  rede = redeFalsa({ catalogo: catalogoDeEnsaio(), stripe: stripe.responder });
  return stripe;
}

test('reembolsar uma encomenda paga: um POST /v1/refunds com o PaymentIntent e a Idempotency-Key; o estado fica (muda no webhook)', async () => {
  const stripe = comStripe({ valor: 2380 });
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const id = await paga(env);
  const r = await reembolsar(env, id);
  assert.equal(r.status, 200, r.texto);
  assert.equal(stripe.pedidos.length, 1, 'pediu o reembolso à Stripe');
  const { corpo, chave } = stripe.pedidos[0];
  assert.equal(corpo.get('payment_intent'), 'pi_pago');
  assert.equal(corpo.get('reason'), 'requested_by_customer');
  assert.equal(corpo.get('metadata[encomenda]'), id);
  assert.equal(corpo.get('amount'), null, 'sem valor: a Stripe devolve o que falta');
  assert.equal(chave, `reembolso-${id}-0-0`);
  assert.equal(r.json.estado, 'paga', 'o estado só muda com o charge.refunded');
  assert.deepEqual({ ...r.json.stripe.reembolso, pedido_em: undefined }, { id: 're_1', estado: 'succeeded', valor_cents: 2380, pedido_em: undefined, por: 'dona@exemplo.pt' });
  assert.match(r.json.historico.at(-1).nota, /^Reembolso de 23,80 € pedido à Stripe\.$/);
  assert.equal(r.json.historico.at(-1).por, 'dona@exemplo.pt');
});

test('uma paga e depois anulada também se reembolsa (é para isso que se anula)', async () => {
  comStripe();
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const id = await paga(env, { estado: 'anulada' });
  const r = await reembolsar(env, id);
  assert.equal(r.status, 200, r.texto);
  assert.equal(r.json.estado, 'anulada');
});

test('não se reembolsa: por pagar, já reembolsada, ou sem a Stripe ligada (409 com a frase); sem o segredo, 401', async () => {
  const stripe = comStripe();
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
  assert.equal(stripe.pedidos.length, 0, 'nenhuma destas chegou à Stripe');
  assert.equal((await reembolsar(env, toda, {})).status, 401);
  assert.equal((await reembolsar(env, 'FK-20261130-AAAAAA')).status, 404);
  const semStripe = envFalso({});
  const outra = await paga(semStripe);
  const r3 = await reembolsar(semStripe, outra);
  assert.equal(r3.status, 409);
  assert.match(r3.json.erro, /não está ligada/);
});

test('a Stripe recusa (a chave sem a permissão dos reembolsos): 409 a dizê-lo, e não fica «pedido» nem no histórico', async () => {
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
  const stripe = comStripe();
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const id = await paga(env);
  const kv = await lerKV(env, id);
  await gravarEncomenda(env, { ...kv, stripe: { ...kv.stripe, reembolsado_cents: 500 } });
  assert.equal((await reembolsar(env, id)).status, 200);
  assert.equal(stripe.pedidos[0].chave, `reembolso-${id}-500-0`);
});

/* A Stripe repete durante um dia a primeira resposta de cada Idempotency-Key, também um erro: a chave conta as falhas. */
const recusaDaStripe = (message, status = 400, code) => () => Response.json({ error: { message, code } }, { status });
const SEM_SALDO = 'O saldo da sua conta da Stripe não chega para devolver 19,90 €. Tente outra vez depois da próxima venda, ou devolva o dinheiro de outra forma e escreva-o numa nota.';
const SEM_RESPOSTA = 'A Stripe não respondeu, e não se sabe se o reembolso ficou feito. Se daqui a um minuto a encomenda não estiver «Reembolsada», tente outra vez.';
const JA_DEVOLVIDO = 'A Stripe diz que já devolveu este dinheiro. Confirme no pagamento, na Stripe, antes de o devolver de outra forma.';
/* Uma encomenda paga pela Stripe (19,90 €), com o «Reembolsar» à mão. */
async function pagaPelaStripe(t) {
  t.mock.method(console, 'error', () => {});
  const stripe = comStripe();
  const env = envFalso({ STRIPE_SECRET_KEY: 'sk_test_x' });
  const id = await paga(env);
  return { env, id, stripe, pedirReembolso: () => reembolsar(env, id) };
}

test('dois cliques no «Reembolsar» são o mesmo pedido: devolve-se uma vez', async (t) => {
  const { id, stripe, pedirReembolso } = await pagaPelaStripe(t);
  assert.deepEqual([(await pedirReembolso()).status, (await pedirReembolso()).status], [200, 200]);
  assert.deepEqual(stripe.pedidos.map((p) => p.chave), [`reembolso-${id}-0-0`, `reembolso-${id}-0-0`]);
  assert.equal(stripe.reembolsos.length, 1);
});

test('o reembolso que falhou à primeira tenta-se outra vez, e faz-se', async (t) => {
  const { stripe, pedirReembolso } = await pagaPelaStripe(t);
  // com levantamentos todos os dias, o saldo da Stripe pode não chegar; depois da venda seguinte, já chega
  stripe.falha = recusaDaStripe('Insufficient funds in your Stripe balance.');
  const recusado = await pedirReembolso();
  assert.deepEqual([recusado.status, recusado.json], [409, { erro: SEM_SALDO }]);
  stripe.falha = null;
  const feito = await pedirReembolso();
  assert.equal(feito.status, 200, feito.texto);
  assert.equal(feito.json.stripe.reembolso.valor_cents, 1990);
  assert.equal(stripe.reembolsos.length, 1);
});

test('um reembolso aceite já falhado, por falta de saldo: diz-se porquê, e pode pedir-se outra vez', async (t) => {
  const { env, id, stripe, pedirReembolso } = await pagaPelaStripe(t);
  Object.assign(stripe, { estado: 'failed', razao: 'insufficient_funds' });
  const recusado = await pedirReembolso();
  assert.deepEqual([recusado.status, recusado.json], [409, { erro: SEM_SALDO }]);
  assert.equal((await lerKV(env, id)).stripe.reembolso, undefined, 'não fica «pedido»');
  Object.assign(stripe, { estado: 'pending', razao: null });
  const feito = await pedirReembolso();
  assert.equal(feito.status, 200, feito.texto);
  assert.equal(feito.json.stripe.reembolso.estado, 'pending');
});

test('uma resposta que se perde, ou um erro da Stripe, depois de o dinheiro ser devolvido: não se devolve duas vezes, e o painel di-lo', async (t) => {
  for (const perder of [() => { throw new TypeError('a ligação caiu'); }, recusaDaStripe('An unknown error occurred', 500)]) {
    const { stripe, pedirReembolso } = await pagaPelaStripe(t);
    stripe.falha = () => { stripe.devolver('pi_pago'); return perder(); };
    const perdido = await pedirReembolso();
    assert.deepEqual([perdido.status, perdido.json], [409, { erro: SEM_RESPOSTA }]);
    stripe.falha = null;
    const outra = await pedirReembolso();
    assert.deepEqual([outra.status, outra.json], [409, { erro: JA_DEVOLVIDO }]);
    assert.equal(stripe.reembolsos.length, 1);
    rede.repor();
  }
});

test('a recusa de um reembolso diz o que se passou: o mesmo pedido ainda a meio (409), sem a permissão, e outra razão', async (t) => {
  const { stripe, pedirReembolso } = await pagaPelaStripe(t);
  for (const [recusa, erro] of [
    [recusaDaStripe('There is currently another in-progress request using this Idempotent Key.', 409), SEM_RESPOSTA],
    [recusaDaStripe('The provided key does not have the required permissions', 403), 'A Stripe não deixou: a chave do Worker das encomendas não tem a permissão dos reembolsos. Fale com o Renato.'],
    [recusaDaStripe('This charge has been disputed.', 400, 'charge_disputed'), 'A Stripe recusou o reembolso: This charge has been disputed.'],
  ]) {
    stripe.falha = recusa;
    const r = await pedirReembolso();
    assert.deepEqual([r.status, r.json], [409, { erro }]);
  }
});
