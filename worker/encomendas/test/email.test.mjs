/* Os emails: todos em texto E HTML com os mesmos factos, curtos, com o logótipo, o número, as
   escolhas e o texto da personalização, o total e o contacto da loja; a livre resolução certa para o
   que é e o que não é personalizado; o NIF nunca no email do cliente; e NUNCA a frase do botão da
   lei sobre o pagamento (montada por pedaços em ajuda.mjs, para nem os testes a terem). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mensagens, avisar, eur, dataPT } from '../email.js';
import { CORES, CORES_ESCURAS } from '../email-html.js';
import EN from '../../../src/i18n/en.mjs';
import FR from '../../../src/i18n/fr.mjs';
import { frase } from '../../../src/i18n/frases.mjs';
import { envFalso, redeFalsa, semAcentos, FRASE_PROIBIDA, clone, TEXTOS } from './ajuda.mjs';

const env = envFalso({ STORE_EMAIL: 'loja@exemplo.pt' });
const BABYGROW = { produto: 'babygrow-com-nome', nome: 'Babygrow', qtd: 1, tamanho: '1 mês', cor: 'Rosa', opcoes: {}, personalizar: true, texto: 'Clara', escolhas: ['Tamanho: 1 mês', 'Cor: Rosa', 'Nome a bordar: Clara'], personalizada: true, unidade_cents: 1990, total_cents: 1990 };
const MANTA = { produto: 'manta-remalhada', nome: 'Manta remalhada', qtd: 2, cor: 'Areia', opcoes: {}, personalizar: false, texto: '', escolhas: ['Cor: Areia'], personalizada: false, unidade_cents: 2190, total_cents: 4380 };
const enc = {
  v: 1, encomenda: 'FK-20261109-7K2Q9M', chave: 'ABCDEFGHJKLMNPQRSTUV', modo: 'encomenda', estado: 'registada', entrega: 'continente',
  linhas: [BABYGROW, MANTA],
  artigos_cents: 6370, portes_cents: 0, portes_por_confirmar: false, total_cents: 6370,
  cliente: { nome: 'Maria Fernanda Silva', email: 'maria@exemplo.pt', telefone: '912 345 678', nif: '123456789', morada: 'Rua das Flores, 10', codigoPostal: '4440-503', localidade: 'Valongo' },
  oferta: { sim: true, mensagem: 'Parabéns, Clara!\nCom amor, avó Rosa' },
  notas: 'Preciso para dia 20.',
  termos: { aceites_em: '2026-11-09T21:02:11.000Z', pagina: 'https://renatovalente5.github.io/franjakids/termos/' },
  stripe: { session_id: 'cs_1', payment_intent: 'pi_1', metodo: 'mb_way', pago_em: '2026-11-09T21:05:00.000Z', reembolsado_cents: 6370 },
  historico: [{ em: '2026-11-09T21:02:11.000Z', estado: 'registada', por: 'site' }],
  criada_em: '2026-11-09T21:02:11.000Z', actualizada_em: '2026-11-09T21:02:11.000Z',
};
const MOMENTOS = ['registada', 'paga', 'multibanco', 'pronta', 'enviada', 'anulada', 'reembolsada', 'falhou', 'expirou'];
const MB = { entidade: '12345', referencia: '123 456 789', validade: 1800600000, url: 'https://payments.stripe.com/multibanco/voucher/x' };
const extras = { nota: 'CTT RR000111222PT', origem: 'stripe' };   // um registo que não se confunde com o NIF
/* A entrega de cada momento: «pronta» é só da entrega em mão. O «multibanco» é de uma encomenda
   pendente, com a referência. */
const paraMomento = (momento, e = enc) => ({
  ...e, entrega: momento === 'pronta' ? 'mao' : e.entrega, estado: momento === 'registada' ? 'registada' : momento === 'multibanco' ? 'pendente' : momento,
  ...(momento === 'multibanco' ? { stripe: { ...e.stripe, metodo: undefined, pago_em: undefined, multibanco: MB } } : {}),
});
const tudo = (m) => [m.cliente && m.cliente.assunto, m.cliente && m.cliente.texto, m.cliente && m.cliente.html, m.loja && m.loja.assunto, m.loja && m.loja.texto, m.loja && m.loja.html].filter(Boolean).join('\n');

test('cada momento tem o email ao cliente em texto e HTML, com o número, o logótipo, a saudação e o contacto da loja', () => {
  for (const momento of MOMENTOS) {
    const m = mensagens(env, momento, paraMomento(momento), extras);
    assert.ok(m.cliente, momento);
    const { assunto, texto, html } = m.cliente;
    assert.ok(assunto.includes('FK-20261109-7K2Q9M'), `${momento}: o assunto leva o número`);
    assert.ok(texto.length > 100 && texto.length < 2500, `${momento}: curto (${texto.length})`);
    assert.match(texto, /^Olá Maria,\n/);
    assert.match(texto, /Franja Kids · mensagem no Instagram: https:\/\/ig\.me\/m\/franjakids · loja@exemplo\.pt$/);
    assert.match(texto, /Ver a encomenda: https:\/\/renatovalente5\.github\.io\/franjakids\/obrigado\/\?e=FK-20261109-7K2Q9M&c=ABCDEFGHJKLMNPQRSTUV/);
    assert.match(html, /^<!DOCTYPE html/);
    assert.match(html, /<html lang="pt-PT"/);
    assert.match(html, /<img src="https:\/\/renatovalente5\.github\.io\/franjakids\/assets\/marca\/logotipo-320\.png" width="160" height="114" alt="Franja Kids"/);
    assert.match(html, /Encomenda FK-20261109-7K2Q9M · 9 de novembro de 2026/);
    assert.match(html, /obrigado\/\?e=FK-20261109-7K2Q9M&amp;c=ABCDEFGHJKLMNPQRSTUV/, 'o botão «Ver a encomenda»');
    assert.match(html, /href="https:\/\/ig\.me\/m\/franjakids"/);
    assert.match(html, /renatovalente5\.github\.io\/franjakids\. É sobre a tua encomenda, não é publicidade\./);
    assert.doesNotMatch(html, /<script/i);
    assert.doesNotMatch(texto, /undefined|null|NaN|\[object/);
    assert.doesNotMatch(html, /undefined|NaN|\[object|>null</);
  }
});

test('nunca a frase proibida, em nenhum email (ao cliente e à loja), nem sem acentos', () => {
  for (const momento of MOMENTOS) {
    for (const origem of ['stripe', 'painel']) {
      for (const e of [paraMomento(momento), { ...paraMomento(momento), entrega: 'mao' }, { ...paraMomento(momento), linhas: [MANTA] }]) {
        assert.doesNotMatch(semAcentos(tudo(mensagens(env, momento, e, { ...extras, origem }))), FRASE_PROIBIDA, momento);
      }
    }
  }
});

test('o NIF nunca vai no email do cliente (em nenhum momento); vai sempre no da loja', () => {
  for (const momento of MOMENTOS) {
    const m = mensagens(env, momento, paraMomento(momento), extras);
    const doCliente = [m.cliente.assunto, m.cliente.texto, m.cliente.html].join('\n');
    assert.equal(doCliente.includes('123456789'), false, `${momento}: o NIF não vai ao cliente`);
    assert.equal(doCliente.includes('Preciso para dia 20'), false, `${momento}: as notas são para a loja`);
    if (m.loja) {
      assert.match(m.loja.texto, /NIF: 123456789/, momento);
      assert.match(m.loja.html, /123456789/, momento);
    }
  }
  const semNif = mensagens(env, 'registada', { ...enc, cliente: { ...enc.cliente, nif: undefined } }).loja;
  assert.match(semNif.texto, /NIF: \(não indicado\)/);
});

test('cada linha mostra as escolhas e o texto da personalização; os portes e o total como o site', () => {
  const { texto, html } = mensagens(env, 'registada', enc).cliente;
  assert.match(texto, /ARTIGOS\n {2}1 × Babygrow — 19,90 €\n {6}Tamanho: 1 mês · Cor: Rosa · Nome a bordar: Clara\n {2}2 × Manta remalhada — 43,80 €\n {6}Cor: Areia\n {2}Portes: Grátis\n {2}Total: 63,70 €/);
  assert.match(html, /1 × Babygrow/);
  assert.match(html, /Tamanho: 1 mês · Cor: Rosa · Nome a bordar: Clara/);
  assert.match(html, /19,90&nbsp;€/);
  assert.match(html, /63,70 €/);
  const comPortes = mensagens(env, 'registada', { ...enc, linhas: [BABYGROW], artigos_cents: 1990, portes_cents: 390, total_cents: 2380 }).cliente.texto;
  assert.match(comPortes, /Portes: 3,90 €\n {2}Total: 23,80 €/);
  const porConfirmar = mensagens(env, 'registada', { ...enc, linhas: [BABYGROW], artigos_cents: 1990, portes_por_confirmar: true, total_cents: 1990 });
  assert.match(porConfirmar.cliente.texto, /Portes: a confirmar\n {2}Total: 19,90 € \+ portes/);
  assert.match(porConfirmar.cliente.texto, /Envio para Rua das Flores, 10, 4440-503 Valongo\. Confirmamos os portes contigo antes do pagamento\./);
  assert.equal(porConfirmar.loja.assunto, 'Nova encomenda FK-20261109-7K2Q9M — 19,90 € + portes');
  const mao = mensagens(env, 'registada', { ...enc, entrega: 'mao', cliente: { nome: 'Maria', email: 'maria@exemplo.pt', telefone: '912345678' } });
  assert.match(mao.cliente.texto, /Levantamento em mão: Grátis/);
  assert.match(mao.cliente.texto, /ENTREGA\n {2}Levantamento em mão: quando a encomenda estiver pronta, contactamos-te pelo WhatsApp para combinar o levantamento\./);
  assert.match(mao.loja.texto, /ENTREGA\n {2}Levantamento em mão\n {2}Combinar o levantamento pelo WhatsApp: 912345678\n/);
  const ue = mensagens(env, 'registada', { ...enc, entrega: 'ue', cliente: { ...enc.cliente, morada: '12 Rue de la Paix', codigoPostal: '75002', localidade: 'Paris', pais: 'França' } });
  assert.match(ue.cliente.texto, /Envio para 12 Rue de la Paix, 75002 Paris, França\./);
  assert.match(ue.loja.texto, /União Europeia\n {2}Maria Fernanda Silva, 12 Rue de la Paix, 75002 Paris, França/);
});

test('a oferta: «não pomos preços» e a mensagem do cartão, ao cliente na confirmação e sempre à loja; o texto do cliente vai escapado no HTML', () => {
  const m = mensagens(env, 'registada', enc);
  assert.match(m.cliente.texto, /OFERTA\n {2}É para oferecer: não pomos preços na encomenda\.\n {2}Mensagem para o cartão: «Parabéns, Clara!\n {4}Com amor, avó Rosa»/);
  assert.match(m.cliente.html, /Mensagem para o cartão: «Parabéns, Clara!<br>Com amor, avó Rosa»/);
  assert.match(m.loja.texto, /OFERTA\n {2}É para oferecer: não pomos preços na encomenda\./);
  assert.match(m.loja.texto, /NOTAS DO CLIENTE\n {2}Preciso para dia 20\./);
  assert.doesNotMatch(mensagens(env, 'registada', { ...enc, oferta: { sim: false } }).cliente.texto, /OFERTA/);
  assert.doesNotMatch(mensagens(env, 'pronta', { ...enc, entrega: 'mao' }).cliente.texto, /OFERTA|ENTREGA/, 'a oferta e a entrega vão na confirmação, não em cada email');
  const malandro = mensagens(env, 'registada', { ...enc, oferta: { sim: true, mensagem: '<img src=x onerror=alert(1)>' }, linhas: [{ ...BABYGROW, escolhas: ['Nome a bordar: <b>Ana</b>'] }] });
  for (const html of [malandro.cliente.html, malandro.loja.html]) {
    assert.doesNotMatch(html, /<img src=x|<b>Ana/);
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
    assert.match(html, /&lt;b&gt;Ana&lt;\/b&gt;/);
  }
});

test('a livre resolução: 14 dias para o que não é personalizado; os personalizados não a têm; sempre com /trocas-e-devolucoes/ e /termos/', () => {
  const T = 'https://renatovalente5.github.io/franjakids/trocas-e-devolucoes/';
  const termos = 'https://renatovalente5.github.io/franjakids/termos/';
  const so = (linhas) => mensagens(env, 'registada', { ...enc, linhas }).cliente;
  const misto = so([BABYGROW, MANTA]);
  assert.match(misto.texto, /O prazo para desistir dos artigos sem personalização é de 14 dias depois de receberes a encomenda; os personalizados não têm troca nem devolução por desistência\. As condições estão em /);
  const semPers = so([MANTA]);
  assert.match(semPers.texto, /O prazo para desistir da compra é de 14 dias depois de receberes a encomenda\. As condições estão em /);
  // (22 nov 2026, o Renato) sem empurrar o cliente para desistir
  for (const e of [misto, semPers]) assert.doesNotMatch(e.texto + e.html, /justifica|motivo|vê como/i);
  assert.doesNotMatch(semPers.texto, /personalizados/);
  const soPers = so([BABYGROW]);
  assert.match(soPers.texto, /Os artigos personalizados não têm troca nem devolução por desistência\./);
  assert.doesNotMatch(soPers.texto, /14 dias/, 'tudo personalizado: não há 14 dias a prometer');
  for (const m of [misto, semPers, soPers]) {
    assert.ok(m.texto.includes(T) && m.texto.includes(termos));
    assert.ok(m.html.includes(`href="${T}"`) && m.html.includes(`href="${termos}"`));
  }
  // Escolher a cor e o tamanho não é personalizar: só o nome bordado conta.
  assert.match(so([{ ...BABYGROW, personalizada: false, escolhas: ['Tamanho: 1 mês', 'Cor: Rosa'] }]).texto, /desistir da compra/);
  for (const momento of ['registada', 'paga', 'pronta', 'enviada']) {
    assert.match(mensagens(env, momento, paraMomento(momento), extras).cliente.texto, /trocas-e-devolucoes/, `${momento} leva a livre resolução`);
  }
  for (const momento of ['multibanco', 'anulada', 'reembolsada', 'falhou', 'expirou']) {
    assert.doesNotMatch(mensagens(env, momento, paraMomento(momento), extras).cliente.texto, /14 dias|desistência/, `${momento} não fala da livre resolução`);
  }
});

test('nenhum email promete a pré-visualização (21 nov 2026: só nos pedidos à medida, combinados por mensagem)', () => {
  const PREVIA = /pré-visualiza/;
  assert.doesNotMatch(mensagens(env, 'registada', enc).cliente.texto, PREVIA);
  assert.doesNotMatch(mensagens(env, 'paga', paraMomento('paga'), { origem: 'stripe' }).cliente.texto, PREVIA);
  assert.doesNotMatch(mensagens(env, 'paga', paraMomento('paga'), { origem: 'painel' }).cliente.texto, PREVIA);
  assert.match(mensagens(env, 'paga', paraMomento('paga'), { origem: 'stripe' }).loja.texto, /A seguir: a fatura\.$/);
  assert.match(mensagens(env, 'paga', { ...paraMomento('paga'), linhas: [MANTA] }, { origem: 'stripe' }).loja.texto, /A seguir: a fatura\.$/);
});

test('o texto e o HTML dizem os mesmos factos', () => {
  const site = 'https://renatovalente5.github.io/franjakids';
  for (const momento of MOMENTOS) {
    const e = paraMomento(momento);
    const m = mensagens(env, momento, e, extras);
    for (const quem of ['cliente', 'loja']) {
      const x = m[quem];
      if (!x) continue;
      // O HTML sem marcas, com as entidades desfeitas: o que lá se lê.
      const lido = x.html.replace(/<br>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ');
      const hrefs = [...x.html.matchAll(/href="([^"]+)"/g)].map((r) => r[1].replace(/&amp;/g, '&'));
      const factos = [e.encomenda, eur(e.total_cents).replace(' ', ' '), ...e.linhas.flatMap((l) => [l.nome, ...l.escolhas])];
      for (const f of factos) assert.ok(lido.includes(f), `${momento}/${quem}: o HTML não diz «${f}»`);
      for (const f of factos) assert.ok(x.texto.includes(f), `${momento}/${quem}: o texto não diz «${f}»`);
      // Cada endereço do texto está numa ligação do HTML (e o contrário, tirando o mailto).
      const urls = x.texto.match(/https:\/\/\S+[^\s.,)]/g) || [];
      for (const u of urls) assert.ok(hrefs.includes(u), `${momento}/${quem}: o HTML não liga para ${u}`);
      for (const h of hrefs.filter((u) => u.startsWith('https://'))) assert.ok(x.texto.includes(h), `${momento}/${quem}: o texto não diz ${h}`);
      if (quem === 'cliente' && !['multibanco', 'anulada', 'reembolsada', 'falhou', 'expirou'].includes(momento)) assert.ok(urls.includes(`${site}/trocas-e-devolucoes/`));
    }
  }
});

test('o «Falta pagar» do Multibanco: a entidade, a referência, o valor e a validade em texto vivo (nunca imagem), sem email à loja', () => {
  const m = mensagens(env, 'multibanco', paraMomento('multibanco'), extras);
  assert.equal(m.loja, null);
  const { assunto, texto, html } = m.cliente;
  assert.equal(assunto, 'Falta pagar: referência Multibanco da encomenda FK-20261109-7K2Q9M');
  assert.match(texto, /^Olá Maria,\n\nPara concluíres a encomenda, paga a referência Multibanco abaixo\. Assim que o pagamento entrar, avisamos-te\.\n/);
  assert.match(texto, /PAGAR POR MULTIBANCO\n {2}Entidade: 12345\n {2}Referência: 123 456 789\n {2}Valor: 63,70 €\n {2}Válida até: \d{2}\/\d{2}\/\d{4}\n/);
  assert.match(html, /Courier New/);
  assert.match(html, />12345</);
  assert.match(html, />123 456 789</);
  assert.match(html, />63,70 €</);
  assert.doesNotMatch(html, /<img[^>]*voucher/);
  // sem validade (a Stripe não a disse): a linha não aparece, nem «Invalid Date»
  const sem = mensagens(env, 'multibanco', { ...paraMomento('multibanco'), stripe: { multibanco: { ...MB, validade: null } } }).cliente;
  assert.doesNotMatch(sem.texto + sem.html, /Válida até|Invalid/);
  // a referência expirada: a frase diz que foi a referência
  const expirada = mensagens(env, 'falhou', { ...paraMomento('falhou'), stripe: { multibanco: MB } });
  assert.match(expirada.cliente.texto, /A referência Multibanco expirou sem o pagamento\. Nada foi cobrado\./);
  assert.equal(expirada.loja, null);
});

test('os emails à loja: só nos momentos certos, com tudo o que precisa (telefone, NIF, email, morada, notas)', () => {
  // à loja só o que lhe pede alguma coisa (o «expirou» e o «falhou» saíram a 11 nov 2026, a pedido do Renato)
  const comLoja = { registada: true, paga: true, multibanco: false, pronta: false, enviada: false, anulada: false, reembolsada: false, falhou: false, expirou: false };
  for (const momento of MOMENTOS) {
    assert.equal(Boolean(mensagens(env, momento, paraMomento(momento), { origem: 'stripe' }).loja), comLoja[momento], momento);
  }
  assert.equal(mensagens(env, 'paga', paraMomento('paga'), { origem: 'painel' }).loja, null, 'marcada pela dona no painel, a loja não se avisa a si própria');
  const d = mensagens(env, 'registada', enc).loja;
  assert.equal(d.assunto, 'Nova encomenda FK-20261109-7K2Q9M — 63,70 €');
  assert.match(d.texto, /^Nova encomenda FK-20261109-7K2Q9M — 63,70 €\.\n/);
  assert.match(d.texto, /CLIENTE\n {2}Nome: Maria Fernanda Silva\n {2}Telemóvel: 912 345 678\n {2}Email: maria@exemplo\.pt\n {2}NIF: 123456789/);
  assert.match(d.texto, /ENTREGA\n {2}Portugal continental\n {2}Maria Fernanda Silva, Rua das Flores, 10, 4440-503 Valongo/);
  assert.match(d.texto, /Falta confirmar a encomenda com o cliente e combinar o pagamento\./);
  assert.match(d.html, /href="mailto:maria@exemplo\.pt"/);
  assert.match(d.html, /Responder a este email é responder ao cliente\./);
  // o pagamento que não se fez: só a cliente é avisada, pela Stripe ou pelo painel
  for (const momento of ['falhou', 'expirou']) for (const origem of ['stripe', 'painel']) assert.equal(mensagens(env, momento, paraMomento(momento), { origem }).loja, null, `${momento}/${origem}`);
  assert.match(mensagens(env, 'paga', paraMomento('paga'), { origem: 'stripe' }).loja.texto, /Pagamento: MB WAY · Stripe: pi_1/);
});

test('o reembolso que falhou: só à loja, com o valor do último que falhou e o contacto do cliente', () => {
  const e = { ...paraMomento('reembolsada'), stripe: { ...enc.stripe, reembolsos_falhados: [{ id: 're_1', valor_cents: 1000 }, { id: 're_2', valor_cents: 1250 }] } };
  const { cliente, loja } = mensagens(env, 'reembolso_falhou', e, { origem: 'stripe' });
  assert.equal(cliente, null, 'o cliente ouve-o da loja');
  assert.ok(loja, 'a loja fica a saber');
  assert.equal(loja.assunto, 'O reembolso falhou: FK-20261109-7K2Q9M — 12,50 €');
  const factos = ['O reembolso de 12,50 € da encomenda FK-20261109-7K2Q9M falhou, e o cliente não recebeu o dinheiro. É preciso devolvê-lo de outra forma, por exemplo por MB WAY.', '912 345 678', 'maria@exemplo.pt', 'Pagamento: MB WAY · Stripe: pi_1'];
  const lido = loja.html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
  for (const f of factos) assert.ok(loja.texto.includes(f) && lido.includes(f), `falta «${f}»`);
});

/* O contraste (WCAG 2.x): a luminância relativa de cada cor e a razão entre as duas. */
const luminancia = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contraste = (a, b) => { const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('as cores dos emails: cada par de texto mede 4,5:1 ou mais, no claro e no escuro, e o HTML não usa outras', () => {
  const C = CORES, E = CORES_ESCURAS;
  const pares = [
    ['texto no cartão', C.tinta, C.cartao], ['texto secundário no cartão', C.tintaSuave, C.cartao], ['ligações no cartão', C.coral, C.cartao],
    ['rodapé no fundo', C.tintaSuave, C.fundo], ['texto do botão', C.botaoTexto, C.castanho],
    ['caixa Multibanco: os números', C.botaoTexto, C.castanho], ['caixa Multibanco: os rótulos', C.linha, C.castanho],
    ['escuro: texto no cartão', E.tinta, E.cartao], ['escuro: secundário no cartão', E.tintaSuave, E.cartao], ['escuro: rodapé no fundo', E.tintaSuave, E.fundo],
  ];
  for (const [nome, a, b] of pares) assert.ok(contraste(a, b) >= 4.5, `${nome}: ${contraste(a, b).toFixed(2)}:1`);
  const medidas = new Set([...Object.values(C), ...Object.values(E)].map((x) => x.toUpperCase()));
  for (const momento of MOMENTOS) {
    const m = mensagens(env, momento, paraMomento(momento), extras);
    for (const x of [m.cliente, m.loja].filter(Boolean)) {
      for (const [cor] of x.html.matchAll(/#[0-9A-Fa-f]{6}\b/g)) assert.ok(medidas.has(cor.toUpperCase()), `${momento}: ${cor} não está nas cores medidas`);
    }
  }
});

test('avisar(): sem chave do Resend não manda e di-lo; com ela manda ao cliente e à loja; sem STORE_EMAIL só ao cliente', async () => {
  const semChave = await avisar(envFalso(), 'registada', enc);
  assert.deepEqual({ ...semChave, em: 'x' }, { em: 'x', cliente: 'sem chave', loja: 'sem destinatário' });
  const rede = redeFalsa({});
  try {
    const r = await avisar(envFalso({ RESEND_API_KEY: ' re_x ', STORE_EMAIL: 'loja@exemplo.pt' }), 'registada', enc);
    assert.deepEqual({ ...r, em: 'x' }, { em: 'x', cliente: 'enviado', loja: 'enviado' });
    const emails = rede.resend();
    assert.equal(emails.length, 2);
    assert.equal(rede.chamadas[0].init.headers.Authorization, 'Bearer re_x', 'a chave sem os espaços colados');
    assert.ok(emails.every((e) => typeof e.text === 'string' && e.text.length && typeof e.html === 'string'), 'o texto nunca se omite, e o HTML vai sempre');
    assert.ok(emails.every((e) => e.from === 'Franja Kids <onboarding@resend.dev>'));
    const so = await avisar(envFalso({ RESEND_API_KEY: 're_x' }), 'pronta', { ...enc, entrega: 'mao' });
    assert.deepEqual({ ...so, em: 'x' }, { em: 'x', cliente: 'enviado', loja: 'não se aplica' });
    const semEmail = await avisar(envFalso({ RESEND_API_KEY: 're_x' }), 'pronta', { ...enc, cliente: { nome: 'X' } });
    assert.equal(semEmail.cliente, 'sem email');
    assert.deepEqual(mensagens(env, 'inventado', enc), { cliente: null, loja: null });
  } finally { rede.repor(); }
});

test('miudezas: os euros e a data por extenso na hora de Lisboa (a do Intl)', () => {
  assert.equal(eur(5), '0,05 €');
  assert.equal(eur(1990), '19,90 €');
  assert.equal(eur(123456), '1234,56 €');
  const intl = new Intl.DateTimeFormat('pt-PT', { timeZone: 'Europe/Lisbon', day: 'numeric', month: 'long', year: 'numeric' });
  for (let ms = Date.UTC(2026, 0, 1, 23, 30); ms < Date.UTC(2028, 0, 1); ms += 86400 * 1000) {
    assert.equal(dataPT(new Date(ms).toISOString()), intl.format(new Date(ms)), new Date(ms).toISOString());
  }
  assert.equal(dataPT('lixo'), '');
  const e2 = clone(enc);
  e2.criada_em = '2026-07-31T23:30:00.000Z';
  assert.match(mensagens(env, 'registada', e2).cliente.html, /· 1 de agosto de 2026/, 'às 23:30 UTC de verão já é dia 1 em Lisboa');
});

/* A CLOUDFLARE (Email Sending, o binding EMAIL) vem antes do Resend: com ele, o email sai por ele, com o
   remetente partido em { email, name } e a resposta para a loja; uma recusa dá 'falhou'. */
test('com o binding EMAIL da Cloudflare: sai por ele, com o remetente e o reply-to certos; uma recusa é «falhou»', async () => {
  const { enviar, remetenteDe } = await import('../email.js');
  assert.deepEqual(remetenteDe({ MAIL_FROM: 'Franja Kids <encomendas@franjakids.com>' }), { email: 'encomendas@franjakids.com', name: 'Franja Kids' });
  assert.deepEqual(remetenteDe({ MAIL_FROM: 'encomendas@franjakids.com' }), { email: 'encomendas@franjakids.com' });
  const enviados = [];
  const EMAIL = { send: async (m) => { enviados.push(m); return { messageId: 'm1' }; } };
  const r = await avisar(envFalso({ EMAIL, MAIL_FROM: 'Franja Kids <encomendas@franjakids.com>', STORE_EMAIL: 'loja@exemplo.pt', RESEND_API_KEY: 're_nao_usar' }), 'registada', enc);
  assert.equal(r.cliente, 'enviado');
  assert.equal(r.loja, 'enviado');
  assert.equal(enviados.length, 2);
  const aoCliente = enviados.find((m) => m.to === 'maria@exemplo.pt');
  assert.deepEqual(aoCliente.from, { email: 'encomendas@franjakids.com', name: 'Franja Kids' });
  assert.equal(aoCliente.replyTo, 'loja@exemplo.pt');
  assert.ok(aoCliente.text && aoCliente.html && aoCliente.subject.includes('FK-20261109-7K2Q9M'));
  const recusa = await avisar(envFalso({ EMAIL: { send: async () => { const e = new Error('não'); e.code = 'E_SENDER_NOT_VERIFIED'; throw e; } }, MAIL_FROM: 'x@franjakids.com' }), 'pronta', { ...enc, entrega: 'mao' });
  assert.equal(recusa.cliente, 'falhou');
});

/* O SPAM DA CAIXA DA LOJA (30 nov 2026): a Hostinger põe no Spam um email que diz vir do domínio da própria caixa
   (encomendas@franjakids.com → geral@franjakids.com) e manda responder para fora (o cliente) — é o desenho das
   burlas que fingem vir de dentro. Provado com o mesmo email: com o «Responder para» do cliente, Spam; sem ele, ou
   de outro domínio, a caixa de entrada. Com a caixa da loja no domínio do remetente, o email à loja vai sem o
   cliente no «Responder para», e o rodapé diz onde está o email dele; com a caixa noutro domínio, fica como estava. */
test('a caixa da loja no domínio do remetente: o email à loja vai sem o cliente no «Responder para» (a Hostinger punha-o no Spam)', async () => {
  const enviados = [];
  const EMAIL = { send: async (m) => { enviados.push(m); return { messageId: 'm1' }; } };
  const r = await avisar(envFalso({ EMAIL, MAIL_FROM: 'Franja Kids <encomendas@franjakids.com>', STORE_EMAIL: 'geral@franjakids.com' }), 'registada', enc);
  assert.equal(r.cliente, 'enviado');
  assert.equal(r.loja, 'enviado');
  const aLoja = enviados.find((m) => m.to === 'geral@franjakids.com');
  assert.equal(aLoja.replyTo, undefined, 'sem o cliente no «Responder para»');
  assert.match(aLoja.html, /Para escrever ao cliente, carregue no email dele, em «Cliente»\./);
  assert.doesNotMatch(aLoja.html, /Responder a este email é responder ao cliente/);
  assert.match(aLoja.html, /href="mailto:maria@exemplo\.pt"/, 'o email do cliente continua no email, a um toque');
  assert.equal(enviados.find((m) => m.to === 'maria@exemplo.pt').replyTo, 'geral@franjakids.com', 'o cliente continua a responder à loja');
  // um subdomínio do remetente conta como o mesmo domínio, e as maiúsculas não contam
  enviados.length = 0;
  await avisar(envFalso({ EMAIL, MAIL_FROM: 'encomendas@franjakids.com', STORE_EMAIL: 'Loja@Mail.FranjaKids.com' }), 'registada', enc);
  assert.equal(enviados.find((m) => m.to === 'Loja@Mail.FranjaKids.com').replyTo, undefined);
  // com a caixa noutro domínio (um Gmail, por exemplo), responder ao email da loja continua a ser responder ao cliente
  enviados.length = 0;
  await avisar(envFalso({ EMAIL, MAIL_FROM: 'Franja Kids <encomendas@franjakids.com>', STORE_EMAIL: 'loja@exemplo.pt' }), 'registada', enc);
  const fora = enviados.find((m) => m.to === 'loja@exemplo.pt');
  assert.equal(fora.replyTo, 'maria@exemplo.pt');
  assert.match(fora.html, /Responder a este email é responder ao cliente\./);
});

/* O REMETENTE É A PRÓPRIA CAIXA DA LOJA (1 dez 2026, o Renato: «Okay muda para geral»). De geral@ para geral@, com o
   cliente no «Responder para», a caixa do Renato (geral@carimbodigital.pt para ela própria) deixou passar, mas a da
   loja pôs no Spam (X-Spam: Yes, com SPF, DKIM e DMARC a passar). Sem o «Responder para», chegou à caixa de entrada.
   Por isso o «de mim para mim» NÃO abre exceção: o email à loja vai sem o cliente no «Responder para». */
test('o remetente é a caixa da loja (geral@ → geral@): o email à loja continua sem o cliente no «Responder para» (a caixa da loja punha-o no Spam)', async () => {
  const enviados = [];
  const EMAIL = { send: async (m) => { enviados.push(m); return { messageId: 'm1' }; } };
  const r = await avisar(envFalso({ EMAIL, MAIL_FROM: 'Franja Kids <geral@franjakids.com>', STORE_EMAIL: 'geral@franjakids.com' }), 'registada', enc);
  assert.equal(r.loja, 'enviado');
  const aLoja = enviados.find((m) => m.to === 'geral@franjakids.com');
  assert.deepEqual(aLoja.from, { email: 'geral@franjakids.com', name: 'Franja Kids' });
  assert.equal(aLoja.replyTo, undefined, 'sem o cliente no «Responder para»');
  assert.match(aLoja.html, /Para escrever ao cliente, carregue no email dele, em «Cliente»\./);
  assert.equal(enviados.find((m) => m.to === 'maria@exemplo.pt').replyTo, 'geral@franjakids.com', 'o cliente continua a responder à loja');
});

test('o wrangler.toml: o remetente (MAIL_FROM) é a caixa da loja, e está nos remetentes do binding EMAIL nos dois ambientes', async () => {
  const { readFileSync } = await import('node:fs');
  const toml = readFileSync(new URL('../wrangler.toml', import.meta.url), 'utf8');
  const [cima, ensaio] = toml.split(/^\[env\.ensaio\]$/m);
  const valor = (bloco, chave) => new RegExp(`^${chave} = "([^"]*)"$`, 'm').exec(bloco)?.[1] ?? '';
  const endereco = (v) => (/<([^<>]+)>/.exec(v)?.[1] ?? v).trim().toLowerCase();
  const permitidos = (bloco) => JSON.parse(/^allowed_sender_addresses = (\[.*\])$/m.exec(bloco)?.[1] ?? '[]');
  assert.ok(ensaio, 'há o [env.ensaio]');
  assert.equal(endereco(valor(cima, 'MAIL_FROM')), 'geral@franjakids.com');
  assert.equal(endereco(valor(cima, 'MAIL_FROM')), endereco(valor(cima, 'STORE_EMAIL')), 'no ar, o remetente é a caixa da loja');
  for (const [nome, bloco] of [['no ar', cima], ['ensaio', ensaio]]) {
    assert.ok(permitidos(bloco).includes(endereco(valor(bloco, 'MAIL_FROM'))), `${nome}: o MAIL_FROM está nos remetentes do binding`);
  }
});

/* ---------------------------------------------------------------- a língua do cliente (tarefa 8) */

const PERSONALIZADA_EN = { ...MANTA, qtd: 1, total_cents: 2190, escolhas: ['Cor: Areia', 'Língua da frase: English'], opcoes: { 'Língua da frase': 'English' }, personalizada: true };
const emLingua = (lingua, sobre = {}) => ({ ...enc, lingua, entrega: 'continente', linhas: [BABYGROW, MANTA], ...sobre });
/* palavras que só o português diz: não podem aparecer num email inglês ou francês */
const SO_PORTUGUES = /\b(Olá|encomenda|pagamento|Recebemos|Vê as|Lê os|Avisamos|Entrega|Portes|Obrigad[oa]|artigos|devolvemos)\b/;

test('língua: com enc.lingua «fr» o assunto do email ao cliente é o do dicionário francês, e o email à loja continua português', () => {
  const m = mensagens(env, 'registada', emLingua('fr'), extras);
  assert.equal(m.cliente.assunto, frase(FR, 'Recebemos a tua encomenda {numero}', { numero: 'FK-20261109-7K2Q9M' }));
  assert.match(m.cliente.assunto, /^Nous avons bien reçu votre commande FK-/);
  assert.equal(m.loja.assunto, 'Nova encomenda FK-20261109-7K2Q9M — 63,70 €');
  assert.match(m.loja.texto, /^Nova encomenda FK-20261109-7K2Q9M — 63,70 €\./);
  assert.ok(m.loja.texto.includes('Língua do cliente: francês'), 'a loja fica a saber em que língua responder');
  assert.ok(m.loja.html.includes('Língua do cliente: francês'));
  const en = mensagens(env, 'registada', emLingua('en'), extras);
  assert.ok(en.loja.texto.includes('Língua do cliente: inglês'));
  // o português não leva a linha, e é igual ao de sempre
  for (const pt of [mensagens(env, 'registada', enc, extras), mensagens(env, 'registada', { ...enc, lingua: 'pt' }, extras), mensagens(env, 'registada', { ...enc, lingua: 'xx' }, extras)]) {
    assert.equal(pt.loja.texto.includes('Língua do cliente'), false);
    assert.match(pt.cliente.assunto, /^Recebemos a tua encomenda FK-/);
  }
  assert.equal(JSON.stringify(mensagens(env, 'registada', { ...enc, lingua: 'pt' }, extras)), JSON.stringify(mensagens(env, 'registada', enc, extras)));
});

test('língua: o país da morada vai na língua do cliente (email ao cliente) e fica em português no email à loja', () => {
  const ue = { entrega: 'ue', cliente: { ...enc.cliente, morada: '12 Rue de la Paix', codigoPostal: '75002', localidade: 'Paris', pais: 'Alemanha' } };
  const fr = mensagens(env, 'registada', emLingua('fr', ue), extras);
  assert.match(fr.cliente.texto, /12 Rue de la Paix, 75002 Paris, Allemagne\./);
  assert.match(mensagens(env, 'registada', emLingua('en', ue), extras).cliente.texto, /75002 Paris, Germany\./);
  assert.match(fr.loja.texto, /75002 Paris, Alemanha/);
  assert.match(mensagens(env, 'enviada', emLingua('fr', ue), { ...extras, nota: '' }).cliente.texto, /Allemagne/);
});

test('língua: todos os emails ao cliente saem na língua dela, em texto e HTML, sem português, com as ligações sob /en/ ou /fr/ e o lang certo', () => {
  for (const [lingua, dic, lang] of [['en', EN, 'en'], ['fr', FR, 'fr']]) {
    for (const momento of MOMENTOS) {
      const e = { ...paraMomento(momento, emLingua(lingua)), entrega: momento === 'pronta' ? 'mao' : 'continente' };
      const m = mensagens(env, momento, e, { ...extras, textos: TEXTOS[lingua] });
      const { assunto, texto, html } = m.cliente;
      const nota = `${lingua}/${momento}`;
      assert.doesNotMatch(`${assunto}\n${texto}`.replace(/https?:\/\/\S+/g, ''), SO_PORTUGUES, nota);
      assert.doesNotMatch(html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/https?:\/\/\S+/g, ''), SO_PORTUGUES, `${nota} (html)`);
      assert.ok(html.includes(`<html lang="${lang}"`), nota);
      assert.ok(assunto.includes('FK-20261109-7K2Q9M'), nota);
      assert.ok(texto.includes(`https://renatovalente5.github.io/franjakids/${lingua}/obrigado/?e=FK-20261109-7K2Q9M&c=ABCDEFGHJKLMNPQRSTUV`), `${nota}: a ligação da encomenda`);
      assert.ok(html.includes(`href="https://renatovalente5.github.io/franjakids/${lingua}/obrigado/?e=`), `${nota}: o botão`);
      if (!['anulada', 'reembolsada', 'multibanco', 'falhou', 'expirou'].includes(momento)) {
        assert.ok(texto.includes(`https://renatovalente5.github.io/franjakids/${lingua}/trocas-e-devolucoes/`), `${nota}: as trocas`);
        assert.ok(texto.includes(`https://renatovalente5.github.io/franjakids/${lingua}/termos/`), `${nota}: os termos`);
      }
      assert.ok(texto.includes(lingua === 'en' ? 'Hello Maria,' : 'Bonjour Maria,'), nota);
      assert.ok(texto.includes(lingua === 'en' ? 'message us on Instagram' : 'message sur Instagram'), nota);
      assert.doesNotMatch(semAcentos(`${texto}\n${html}`), FRASE_PROIBIDA, nota);
    }
  }
  const fr = mensagens(env, 'registada', emLingua('fr'), extras).cliente;
  assert.ok(fr.html.includes('Commande FK-20261109-7K2Q9M · 9 novembre 2026'));
  assert.ok(mensagens(env, 'registada', emLingua('en'), extras).cliente.html.includes('Order FK-20261109-7K2Q9M · 9 November 2026'));
  assert.ok(mensagens(env, 'registada', emLingua('pt'), extras).cliente.html.includes('Encomenda FK-20261109-7K2Q9M · 9 de novembro de 2026'));
  // a tipografia francesa: nunca um espaço normal antes de ! ? : ; nem dentro de « »
  for (const momento of MOMENTOS) {
    const m = mensagens(env, momento, paraMomento(momento, emLingua('fr')), { ...extras, textos: TEXTOS.fr }).cliente;
    assert.doesNotMatch(`${m.assunto}\n${m.texto}`.replace(/https?:\/\/\S+/g, ''), / [!?;»]| :|« /, `fr/${momento}`);
  }
});

test('língua: com os textos da língua as linhas saem traduzidas (nome, escolhas, o texto da personalização fica); sem eles, ficam como estão', () => {
  const fr = mensagens(env, 'registada', emLingua('fr'), { ...extras, textos: TEXTOS.fr }).cliente;
  assert.ok(fr.texto.includes('1 × Babygrow brodé — 19,90 €'), fr.texto);
  assert.ok(fr.texto.includes('Taille\u00a0: 1 mois · Couleur\u00a0: Rose · Prénom brodé\u00a0: Clara'), fr.texto);
  assert.ok(fr.html.includes('Prénom brodé\u00a0: Clara'));
  assert.ok(fr.texto.includes('2 × Couverture tricotée'));
  const en = mensagens(env, 'registada', emLingua('en'), { ...extras, textos: TEXTOS.en }).cliente;
  assert.ok(en.texto.includes('Size: 1 month · Colour: Pink · Embroidered name: Clara'), en.texto);
  // sem os textos (a rede falhou): as linhas em português, o resto na língua
  const sem = mensagens(env, 'registada', emLingua('en'), extras).cliente;
  assert.ok(sem.texto.includes('Tamanho: 1 mês · Cor: Rosa'), sem.texto);
  assert.ok(sem.texto.includes('Babygrow'));
  // a loja nunca recebe as linhas traduzidas
  const loja = mensagens(env, 'registada', emLingua('fr'), { ...extras, textos: TEXTOS.fr }).loja;
  assert.ok(loja.texto.includes('1 × Babygrow — 19,90 €') && loja.texto.includes('Tamanho: 1 mês · Cor: Rosa · Nome a bordar: Clara'), loja.texto);
});

test('língua: a livre resolução em inglês — o personalizado não a tem, e as ligações vão para /en/', () => {
  const e = emLingua('en', { linhas: [PERSONALIZADA_EN], artigos_cents: 2190, total_cents: 2190 });
  const { texto, html } = mensagens(env, 'registada', e, { ...extras, textos: TEXTOS.en }).cliente;
  assert.ok(texto.includes(EN['Os artigos personalizados não têm troca nem devolução por desistência.']), texto);
  assert.ok(texto.includes('https://renatovalente5.github.io/franjakids/en/trocas-e-devolucoes/'));
  assert.ok(html.includes('href="https://renatovalente5.github.io/franjakids/en/trocas-e-devolucoes/"'));
  assert.ok(texto.includes('Language of the phrase: English'), texto);
  const n0 = emLingua('en', { linhas: [MANTA], artigos_cents: 4380, total_cents: 4380 });
  assert.ok(mensagens(env, 'registada', n0, extras).cliente.texto.includes(EN['O prazo para desistir da compra é de 14 dias depois de receberes a encomenda.']));
});

test('língua: o email avisar() vai buscar os textos da língua, e o do cliente leva as linhas traduzidas', async () => {
  const rede = redeFalsa({ catalogo: null, textos: TEXTOS, resend: () => Response.json({ id: 're_1' }) });
  try {
    const e2 = envFalso({ STORE_EMAIL: 'loja@exemplo.pt', RESEND_API_KEY: 're_x' });
    const r = await avisar(e2, 'registada', emLingua('fr'), extras);
    assert.deepEqual([r.cliente, r.loja], ['enviado', 'enviado']);
    const [paraCliente, paraLoja] = rede.resend();
    assert.equal(paraCliente.to[0], 'maria@exemplo.pt');
    assert.ok(paraCliente.text.includes('Couverture tricotée'));
    assert.match(paraCliente.subject, /^Nous avons bien reçu/);
    assert.ok(paraLoja.text.includes('Manta remalhada') && !paraLoja.text.includes('Couverture'));
    assert.match(paraLoja.subject, /^Nova encomenda/);
    // em português não se pede nada
    const antes = rede.chamadas.filter((c) => /catalogo\./.test(c.url)).length;
    await avisar(e2, 'registada', enc, extras);
    assert.equal(rede.chamadas.filter((c) => /catalogo\./.test(c.url)).length, antes);
  } finally { rede.repor(); }
});
