/* AS ROTAS DO PAINEL (§5 do contrato): o painel (renatovalente5/franjakids-painel) nunca lê o KV;
 * fala com estas rotas com `Authorization: Bearer <PAINEL_SEGREDO>` (o mesmo segredo nos dois
 * Workers). Sem o segredo, 401; sem CORS (é servidor a servidor).
 *
 *   GET  /painel/saude
 *   GET  /painel/encomendas?estado=&desde=&ate=&q=&pagina=
 *   GET  /painel/encomendas/<id>
 *   GET  /painel/exportar?cursor=          todas, inteiras, lote a lote (o ficheiro que a loja descarrega)
 *   POST /painel/encomendas/<id>/estado   { estado, nota?, por, avisar? }
 *   POST /painel/encomendas/<id>/nota     { texto, por }
 *   POST /painel/encomendas/<id>/reembolso { por }   pede à Stripe o reembolso do que falta devolver (o estado
 *                                          muda no webhook: charge.refunded → «reembolsada»)
 *   GET    /painel/cupoes                 os cupões, com os usos e a frase (cupoes.js)
 *   PUT    /painel/cupoes/<CÓDIGO>        cria ou muda um cupão (a regra: cupoes.js, validarRegra) → a regra gravada
 *   DELETE /painel/cupoes/<CÓDIGO>        apaga um cupão (as encomendas que o usaram ficam como estão)
 *   GET    /painel/avisos                 os avisos de stock à espera, por produto e escolha (sem os emails: avisos.js)
 *   POST   /painel/avisos/<produto>/enviar  avisa quem pediu o que já não está esgotado no site, no máximo MAX_POR_ENVIO
 *                                          por clique → { enviados, falharam, esperam, faltam }
 */

import { json, lerCorpoJson } from './http.js';
import { lerEncomenda, alterarEncomenda, mudarEstado, anotarHistorico, razaoParaNao, resumoDeMetadados, RE_ID, iguais, agoraISO } from './encomenda.js';
import { lerCatalogo, modoDe, lerTextosDaLingua } from './catalogo.js';
import { avisar, eur } from './email.js';
import { limpar } from './contas.js';
import { stripeFetch } from './stripe.js';
import { pedirCupoes, normalizarCodigo, validarRegra, descricaoDe, acertarCupao, fazerAcerto } from './cupoes.js';
import { pedirAvisos, disponivel, MAX_POR_ENVIO } from './avisos.js';
import { enviar, emailDeStock } from './email.js';
import { linguaValida } from '../../src/i18n/frases.mjs';

const POR_PAGINA = 200;
/* As transições do painel que avisam o cliente (§6). «levantada» não manda nada. */
const AVISAM = ['paga', 'pronta', 'enviada', 'anulada'];

export async function rotaPainel(request, env, url, caminho) {
  if (!env.PAINEL_SEGREDO) return json({ erro: 'O painel não está ligado: falta o PAINEL_SEGREDO no Worker.' }, 503);
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') || '');
  if (!m || !iguais(m[1].trim(), env.PAINEL_SEGREDO)) return json({ erro: 'Não autorizado.' }, 401);

  const resto = caminho.slice('/painel'.length);
  if (resto === '/saude') return request.method === 'GET' ? saude(env) : json({ erro: 'Método não permitido.' }, 405);
  if (resto === '/encomendas') return request.method === 'GET' ? listar(env, url) : json({ erro: 'Método não permitido.' }, 405);
  if (resto === '/exportar') return request.method === 'GET' ? exportar(env, url) : json({ erro: 'Método não permitido.' }, 405);
  if (resto === '/cupoes') return request.method === 'GET' ? listarCupoes(env) : json({ erro: 'Método não permitido.' }, 405);
  const rc = /^\/cupoes\/([^/]+)$/.exec(resto);
  if (rc) return cupao(request, env, decodeURIComponent(rc[1]));
  if (resto === '/avisos') return request.method === 'GET' ? listarAvisos(env) : json({ erro: 'Método não permitido.' }, 405);
  const ra = /^\/avisos\/([a-z0-9-]+)\/enviar$/.exec(resto);
  if (ra) return request.method === 'POST' ? enviarAvisos(env, ra[1]) : json({ erro: 'Método não permitido.' }, 405);
  const r = /^\/encomendas\/([^/]+)(?:\/(estado|nota|reembolso))?$/.exec(resto);
  if (!r) return json({ erro: 'Rota desconhecida.' }, 404);
  const id = r[1];
  if (!RE_ID.test(id)) return json({ erro: 'Encomenda não encontrada.' }, 404);
  if (!r[2]) {
    if (request.method !== 'GET') return json({ erro: 'Método não permitido.' }, 405);
    const enc = await lerEncomenda(env, id);
    return enc ? json(enc) : json({ erro: 'Encomenda não encontrada.' }, 404);
  }
  if (request.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405);
  return r[2] === 'estado' ? mudar(request, env, id) : r[2] === 'nota' ? anotar(request, env, id) : reembolsar(request, env, id);
}

/* ---------------------------------------------------------------- saúde
   O que está ligado (booleanos, nunca os valores), e se o catálogo publicado se lê: é a resposta
   que diz porque é que as encomendas pararam (memória wrangler-deploy-apaga-vars). */

async function saude(env) {
  const out = {
    ok: true,
    modo: null,
    stripe: Boolean(env.STRIPE_SECRET_KEY),
    webhook: Boolean(env.STRIPE_WEBHOOK_SECRET),
    email: Boolean((env.EMAIL && typeof env.EMAIL.send === 'function') || env.RESEND_API_KEY),
    dona: Boolean(env.STORE_EMAIL),
    catalogo: 'ok',
  };
  try {
    out.modo = modoDe(await lerCatalogo(env), env);
  } catch (e) {
    out.catalogo = e.message;
    out.modo = env.MODO === 'encomenda' ? 'encomenda' : null;
  }
  return json(out);
}

/* ---------------------------------------------------------------- a lista */

/* Todas as chaves order:, com os metadados (o list() dá 1 000 de cada vez). A lista do painel
   faz-se SÓ dos metadados: ler cada encomenda esgotava os subpedidos de um pedido. Por isso uma
   mudança de estado pode levar até 60 s a aparecer na lista (o list() do KV atrasa-se); a ficha é a
   de agora (lê o objecto da encomenda: objecto.js). */
async function todasAsChaves(env) {
  const chaves = [];
  let cursor;
  do {
    const r = await env.ORDERS.list({ prefix: 'order:', cursor, limit: 1000 });
    chaves.push(...(r.keys || []));
    cursor = r.list_complete ? null : r.cursor;
  } while (cursor);
  return chaves;
}

/* Sem acentos nem maiúsculas, para a procura (\p{M}: as marcas que a NFD separa das letras). */
export const normalizar = (s) => String(s || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
const soAlgarismos = (s) => String(s || '').replace(/\D/g, '');

export function corresponde(nome, m, texto) {
  const id = nome.replace(/^order:/, '');
  if (normalizar(id).includes(texto)) return true;
  if (!m) return false;
  if (normalizar(m.nome).includes(texto) || normalizar(m.email).includes(texto)) return true;
  const algarismos = soAlgarismos(texto);
  return algarismos.length >= 3 && soAlgarismos(m.telefone).includes(algarismos);
}

/* O dia (de Lisboa) de uma encomenda está no id: FK-AAAAMMDD-…. */
const diaDe = (nome) => { const r = /^order:FK-(\d{4})(\d{2})(\d{2})-/.exec(nome); return r ? `${r[1]}-${r[2]}-${r[3]}` : ''; };
const RE_DIA = /^\d{4}-\d{2}-\d{2}$/;

async function listar(env, url) {
  const q = url.searchParams;
  const estado = q.get('estado') || '';
  const desde = RE_DIA.test(q.get('desde') || '') ? q.get('desde') : '';
  const ate = RE_DIA.test(q.get('ate') || '') ? q.get('ate') : '';
  const texto = normalizar(q.get('q'));
  const pagina = Math.max(1, parseInt(q.get('pagina') || '1', 10) || 1);

  let itens = (await todasAsChaves(env)).map((k) => ({ nome: k.name, m: k.metadata || null }));
  if (estado) itens = itens.filter((x) => x.m && x.m.estado === estado);
  if (desde) itens = itens.filter((x) => diaDe(x.nome) >= desde);
  if (ate) itens = itens.filter((x) => diaDe(x.nome) <= ate);
  if (texto) itens = itens.filter((x) => corresponde(x.nome, x.m, texto));
  // As mais recentes primeiro: pela hora de criação (o id só ordena por dia).
  itens.sort((a, b) => {
    const ca = (a.m && a.m.criada_em) || diaDe(a.nome), cb = (b.m && b.m.criada_em) || diaDe(b.nome);
    return cb < ca ? -1 : cb > ca ? 1 : (b.nome < a.nome ? -1 : 1);
  });
  const total = itens.length;
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA));
  const fatia = itens.slice((pagina - 1) * POR_PAGINA, pagina * POR_PAGINA);
  return json({ encomendas: fatia.map((x) => resumoDeMetadados(x.nome, x.m)), pagina, paginas, total });
}

/* TODAS AS ENCOMENDAS, INTEIRAS, para o ficheiro que a loja descarrega no painel. Vão em lotes, pela ordem dos números: o
   plano gratuito dá 10 ms de CPU a cada pedido. Cada uma lê-se do objeto dela, por isso é a de agora, e não a da lista. O
   `cursor` é o do KV, e vem a null no último lote. Uma que se apagou entre a lista e a leitura salta-se; uma que não se
   consegue ler falha o lote inteiro: um ficheiro com encomendas a menos, sem ninguém o saber, era pior do que nenhum. */
const POR_LOTE = 40;
async function exportar(env, url) {
  const r = await env.ORDERS.list({ prefix: 'order:', cursor: url.searchParams.get('cursor') || undefined, limit: POR_LOTE });
  const lidas = await Promise.all(r.keys.map((k) => lerEncomenda(env, k.name.slice('order:'.length))));
  return json({ encomendas: lidas.filter(Boolean), cursor: r.list_complete ? null : r.cursor });
}

/* ---------------------------------------------------------------- mudar o estado */

/* Uma encomenda «pendente» tem a página da Stripe aberta (dura uma hora), ou uma referência
   Multibanco à espera de ser paga (a página já se completou). Quando a dona a anula, ou a marca paga
   por outro meio, a página fecha-se, para a pessoa não pagar uma encomenda anulada nem pagar duas
   vezes; se já se completou à espera do Multibanco, cancela-se o pagamento e a referência deixa de
   valer (como na LF Mobile; a chave restrita precisa de «PaymentIntents: Write»). Se a Stripe recusar
   (a pessoa pagou nesse instante), segue na mesma: um pagamento que chegue a uma encomenda anulada
   tem o seu caminho no webhook (a loja é avisada para o devolver). */
async function fecharPaginaDaStripe(env, id, sessao, pi) {
  if (!sessao || !env.STRIPE_SECRET_KEY) return;
  try {
    await stripeFetch(env, `/checkout/sessions/${encodeURIComponent(sessao)}/expire`, { method: 'POST' });
    return;
  } catch (e) {
    if (!pi) { console.error('a página da Stripe não fechou', id, sessao, e.status, e.message); return; }
  }
  try {
    await stripeFetch(env, `/payment_intents/${encodeURIComponent(pi)}/cancel`, { body: { cancellation_reason: 'abandoned' } });
  } catch (e) {
    console.error('o pagamento na Stripe não se cancelou (pago entretanto?)', id, pi, e.status, e.message);
  }
}

/* MUDAR O ESTADO, sem perder outra escrita (alterarEncomenda). A ordem importa (11 nov 2026, da
   revisão a fundo): primeiro GRAVA-SE o estado novo; só depois se fecha a página da Stripe (o
   «expired» que ela manda logo a seguir encontra a encomenda já anulada, ou paga, e não lhe mexe —
   antes, lia «pendente» e gravava «expirou» por cima, com emails); por fim, o email, cujo resultado
   se junta às marcas. Se a encomenda mudou entre a leitura e a escrita (outro aparelho, um pagamento
   que chegou), a mudança não se faz: 409, com o estado de agora — quem pediu decidiu sobre outro. */
async function mudar(request, env, id) {
  const { corpo, resposta } = await lerCorpoJson(request);
  if (resposta) return resposta;
  const novo = typeof corpo.estado === 'string' ? corpo.estado : '';
  const por = limpar(corpo.por, 160) || 'painel';
  const nota = limpar(corpo.nota, 1000, { linhas: true });
  const avisarCliente = !(corpo.avisar === false || corpo.avisar === 'false');
  const em = agoraISO();
  let visto = null;   // o estado da 1.ª leitura: foi sobre esse que se decidiu
  let antes = null;
  const r = await alterarEncomenda(env, id, (enc) => {
    if (visto === null) visto = enc.estado;
    else if (enc.estado !== visto) return { razao: `A encomenda mudou entretanto: está «${enc.estado}». Veja-a outra vez antes de a mudar.`, parar: true };
    const razao = razaoParaNao(enc, novo);
    if (razao) return { razao, parar: true };
    antes = { estado: enc.estado, sessao: enc.stripe && enc.stripe.session_id, pi: enc.stripe && enc.stripe.payment_intent };
    mudarEstado(enc, novo, { por, nota, em });
    return { acerto: acertarCupao(enc) };
  }, { em });
  if (!r.enc) return json({ erro: 'Encomenda não encontrada.' }, 404);
  if (r.razao) return json({ erro: r.razao }, 409);
  if (r.acerto) await fazerAcerto(env, r.acerto, r.enc);

  if (antes.estado === 'pendente') await fecharPaginaDaStripe(env, id, antes.sessao, antes.pi);
  let enc = r.enc;
  // Um email que falhe não desfaz a mudança (a dona pediu-a): fica registado em `avisos`, e o painel mostra-o.
  if (avisarCliente && AVISAM.includes(novo)) {
    const resultado = await avisar(env, novo, enc, { nota, origem: 'painel' });
    // com a mesma hora da mudança: o email faz parte dela (actualizada_em continua a ser a da linha do histórico)
    const r2 = await alterarEncomenda(env, id, (x) => { x.avisos = { ...(x.avisos || {}), [novo]: resultado }; return {}; }, { em });
    if (r2.enc) enc = r2.enc;
  }
  return json(enc);
}

/* ---------------------------------------------------------------- o reembolso
   O botão «Reembolsar» do painel (30 nov 2026; antes, só no Dashboard da Stripe). Devolve o que falta devolver de uma
   encomenda PAGA pela Stripe (o valor todo, ou o resto de um reembolso parcial). O estado NÃO muda aqui: muda no
   webhook (charge.refunded → «reembolsada», com o email «Reembolso feito» ao cliente), como quando se reembolsa no
   Dashboard; aqui fica no histórico quem pediu, e o reembolso da Stripe em stripe.reembolso. Uma recusa da Stripe (a
   chave sem a permissão dos reembolsos, um pagamento que já não se devolve) é 409, com a frase.
   A IDEMPOTENCY-KEY leva o número, o que já se devolveu e quantas vezes já falhou. Dois cliques são o mesmo pedido, e
   devolvem uma vez; depois de uma falha, o pedido é outro: com a mesma chave, a Stripe repetia aquela resposta durante um
   dia, mesmo já com saldo. Nem assim devolve a dobrar: o pedido é «tudo o que falta», e a Stripe recusa o segundo
   (charge_already_refunded). */
export const PAGOU = (enc) => Boolean(enc && enc.stripe && enc.stripe.pago_em) || (enc && Array.isArray(enc.historico) ? enc.historico : []).some((h) => h && h.estado === 'paga');
async function reembolsar(request, env, id) {
  const { corpo, resposta } = await lerCorpoJson(request);
  if (resposta) return resposta;
  const por = limpar(corpo.por, 160) || 'painel';
  const enc = await lerEncomenda(env, id);
  if (!enc) return json({ erro: 'Encomenda não encontrada.' }, 404);
  const pi = enc.stripe && typeof enc.stripe.payment_intent === 'string' ? enc.stripe.payment_intent : '';
  const devolvido = Number.isInteger(enc.stripe && enc.stripe.reembolsado_cents) ? enc.stripe.reembolsado_cents : 0;
  if (!pi || !PAGOU(enc)) return json({ erro: 'Esta encomenda não foi paga pela Stripe: não há nada a reembolsar.' }, 409);
  if (enc.estado === 'reembolsada' || devolvido >= enc.total_cents) return json({ erro: 'Esta encomenda já foi reembolsada.' }, 409);
  if (!env.STRIPE_SECRET_KEY) return json({ erro: 'A Stripe não está ligada neste Worker.' }, 409);
  const falhas = (enc.stripe.reembolsos_recusados || 0) + (enc.stripe.reembolsos_falhados || []).length;
  let reembolso;
  try {
    reembolso = await stripeFetch(env, '/refunds', {
      body: { payment_intent: pi, reason: 'requested_by_customer', metadata: { encomenda: id } },
      idempotencyKey: `reembolso-${id}-${devolvido}-${falhas}`,
    });
    // fora dos cartões, sem saldo, a Stripe pode aceitar o pedido já falhado
    if (reembolso.status === 'failed') throw Object.assign(new Error('o reembolso falhou logo'), { status: 402, codigo: reembolso.failure_reason });
  } catch (e) {
    console.error('o reembolso não se fez', id, e.status, e.codigo, e.message);
    await alterarEncomenda(env, id, (x) => { x.stripe = { ...x.stripe, reembolsos_recusados: (x.stripe.reembolsos_recusados || 0) + 1 }; return {}; })
      .catch((err) => console.error('a recusa do reembolso não ficou contada', id, err.message));
    return json({ erro: porqueNaoDevolveu(e, enc.total_cents - devolvido) }, 409);
  }
  const em = agoraISO();
  const valor = Number.isInteger(reembolso && reembolso.amount) ? reembolso.amount : enc.total_cents - devolvido;
  const r = await alterarEncomenda(env, id, (x) => {
    // o refund.failed pode chegar antes desta escrita
    const falhou = Boolean(reembolso) && ((x.stripe || {}).reembolsos_falhados || []).some((f) => f.id === reembolso.id);
    x.stripe = { ...(x.stripe || {}), reembolso: { id: reembolso && reembolso.id, estado: falhou ? 'failed' : reembolso && reembolso.status, valor_cents: valor, pedido_em: em, por } };
    anotarHistorico(x, { por, nota: `Reembolso de ${(valor / 100).toFixed(2).replace('.', ',')} € pedido à Stripe.`, em });
    return {};
  }, { em });
  return json(r.enc || enc);
}

/* Porque é que a Stripe não devolveu os `cents`, dito à loja. */
function porqueNaoDevolveu(e, cents) {
  if (e.status === 401 || e.status === 403 || /permission/i.test(e.message)) return 'A Stripe não deixou: a chave do Worker das encomendas não tem a permissão dos reembolsos. Fale com o Renato.';
  if (e.codigo === 'charge_already_refunded') return 'A Stripe diz que já devolveu este dinheiro. Confirme no pagamento, na Stripe, antes de o devolver de outra forma.';
  if (/insufficient|balance/i.test(`${e.codigo} ${e.message}`)) return `O saldo da sua conta da Stripe não chega para devolver ${eur(cents)}. Tente outra vez depois da próxima venda, ou devolva o dinheiro de outra forma e escreva-o numa nota.`;
  // sem resposta, com um erro dela, ou com o mesmo pedido ainda a meio (409), o reembolso pode ter ficado feito
  if (!e.status || e.status === 409 || e.status >= 500) return 'A Stripe não respondeu, e não se sabe se o reembolso ficou feito. Se daqui a um minuto a encomenda não estiver «Reembolsada», tente outra vez.';
  return `A Stripe recusou o reembolso: ${String(e.message).slice(0, 200)}`;
}

/* ---------------------------------------------------------------- uma nota */

async function anotar(request, env, id) {
  const { corpo, resposta } = await lerCorpoJson(request);
  if (resposta) return resposta;
  const texto = limpar(corpo.texto, 1000, { linhas: true });
  if (!texto) return json({ erro: 'Escreva a nota.', campo: 'texto' }, 400);
  const por = limpar(corpo.por, 160) || 'painel';
  const em = agoraISO();
  // a nota junta-se à encomenda de AGORA (antes, gravada por cima de uma leitura atrasada, apagava um pagamento)
  const r = await alterarEncomenda(env, id, (enc) => { enc.notas_painel = [...(enc.notas_painel || []), { em, por, texto }]; return {}; }, { em });
  if (!r.enc) return json({ erro: 'Encomenda não encontrada.' }, 404);
  return json(r.enc);
}

/* ---------------------------------------------------------------- os cupões
   A dona cria-os, muda-os e apaga-os no painel (o ecrã «Cupões»); vivem no objecto dos cupões
   (cupoes.js). As categorias conferem-se com o catálogo publicado, e a frase leva os nomes delas. */
async function nomesDasCategorias(env) {
  try { const cat = await lerCatalogo(env); return cat && typeof cat.categorias === 'object' && cat.categorias ? cat.categorias : null; } catch { return null; }
}

async function listarCupoes(env) {
  const [{ cupoes }, nomes] = await Promise.all([pedirCupoes(env, { op: 'listar' }), nomesDasCategorias(env)]);
  const lista = (Array.isArray(cupoes) ? cupoes : []).map((r) => ({ ...r, descricao: descricaoDe(r, nomes || {}) }));
  lista.sort((a, b) => String(b.actualizado_em || '').localeCompare(String(a.actualizado_em || '')));
  return json({ cupoes: lista });
}

async function cupao(request, env, codigoUrl) {
  const codigo = normalizarCodigo(codigoUrl);
  if (!codigo) return json({ erro: 'Código inválido.' }, 404);
  if (request.method === 'DELETE') {
    const r = await pedirCupoes(env, { op: 'apagar', codigo });
    return r.ok ? json({ ok: true }) : json({ erro: 'Cupão não encontrado.' }, 404);
  }
  if (request.method !== 'PUT') return json({ erro: 'Método não permitido.' }, 405);
  const { corpo, resposta } = await lerCorpoJson(request);
  if (resposta) return resposta;
  const nomes = await nomesDasCategorias(env);
  const v = validarRegra({ ...corpo, codigo }, { categorias: nomes ? Object.keys(nomes) : null });
  if (v.erro) return json({ erro: v.erro, campo: v.campo }, 400);
  const { regra } = await pedirCupoes(env, { op: 'gravar', codigo, regra: v.regra });
  return json({ ...regra, descricao: descricaoDe(regra, nomes || {}) });
}

/* ---------------------------------------------------------------- os avisos de stock (avisos.js; 20 nov 2026) */

async function listarAvisos(env) {
  try {
    return json(await pedirAvisos(env, { op: 'contar' }));
  } catch (e) {
    console.error('avisos por ler', e.message);
    return json({ erro: 'Os avisos não se conseguem ler agora.' }, 503);
  }
}

/* O botão «Avisar quem pediu»: com o catálogo publicado de agora (o que o site vende), avisa quem pediu o que já
   não está esgotado, no máximo MAX_POR_ENVIO de cada vez (`faltam`: os que ficam para o clique seguinte); os pedidos
   de uma escolha ainda esgotada ficam. Cada pedido sai do objecto logo a seguir ao seu email (um envio que pára a
   meio não repete os que já foram); um email que falha fica para a próxima vez. */
async function enviarAvisos(env, produto) {
  let cat;
  try { cat = await lerCatalogo(env); } catch (e) { console.error('catálogo por ler (avisos):', e.message); return json({ erro: 'O site não respondeu: tente daqui a um minuto.' }, 503); }
  const produtos = cat && cat.produtos && typeof cat.produtos === 'object' ? cat.produtos : {};
  const p = Object.prototype.hasOwnProperty.call(produtos, produto) ? produtos[produto] : null;
  // as escolhas que já se compram: o produto inteiro (null) e cada tamanho, cor e valor que não está esgotado
  const disponiveis = [];
  if (p && disponivel(p, null)) {
    disponiveis.push(null);
    for (const t of Array.isArray(p.tamanhos) ? p.tamanhos : []) if (disponivel(p, { grupo: 'Tamanho', valor: t })) disponiveis.push(['Tamanho', t]);
    for (const c of Array.isArray(p.cores) ? p.cores : []) if (c && disponivel(p, { grupo: 'Cor', valor: c.nome })) disponiveis.push(['Cor', c.nome]);
    for (const g of Array.isArray(p.opcoes) ? p.opcoes : []) for (const v of (g && Array.isArray(g.valores) ? g.valores : [])) if (v && disponivel(p, { grupo: g.nome, valor: v.nome })) disponiveis.push([g.nome, v.nome]);
  }
  let r;
  try { r = await pedirAvisos(env, { op: 'reservar', produto, disponiveis, max: MAX_POR_ENVIO }); } catch (e) { console.error('avisos por reservar', e.message); return json({ erro: 'Os avisos não se conseguem ler agora.' }, 503); }
  let enviados = 0;
  let falharam = 0;
  let fim = { esperam: (r.esperam || 0) + (r.faltam || 0) };
  const site = String(env.SITE_URL || '').replace(/\/$/, '');
  const aSite = (u) => (/^https?:/.test(u) ? u : `${site}${u}`);
  const urlPT = aSite(p && typeof p.url === 'string' ? p.url : `/produtos/${produto}/`);
  // cada pedido sai na língua em que se fez (os textos de cada língua lêem-se uma vez por clique)
  const textosPor = {};
  const textosDe = async (l) => (Object.hasOwn(textosPor, l) ? textosPor[l] : (textosPor[l] = await lerTextosDaLingua(env, l)));
  for (const x of r.reservados || []) {
    const lingua = linguaValida(x.lingua);
    const textos = await textosDe(lingua);
    const tp = textos && textos.produtos && Object.hasOwn(textos.produtos, produto) ? textos.produtos[produto] : null;
    const url = tp && typeof tp.url === 'string' && tp.url ? aSite(tp.url) : urlPT;   // a página do artigo na língua de quem pediu
    const m = emailDeStock(env, { nome: p.nome, url, variante: x.variante, lingua, textos, produto });
    const estado = await enviar(env, { para: x.email, ...m, responderA: env.STORE_EMAIL || undefined });
    const foi = estado === 'enviado';
    if (foi) enviados += 1; else falharam += 1;
    try { fim = await pedirAvisos(env, { op: 'fechar', produto, ...(foi ? { enviados: [x.id] } : { falharam: [x.id] }) }); } catch (e) { console.error('aviso por fechar', produto, x.id, e.message); }
  }
  return json({ enviados, falharam, esperam: fim.esperam ?? 0, faltam: r.faltam || 0 });
}
