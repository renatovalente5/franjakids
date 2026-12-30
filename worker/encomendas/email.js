/* OS EMAILS DAS ENCOMENDAS (pela Cloudflare, o binding EMAIL; ou pelo Resend, RESEND_API_KEY: ver enviar()). Texto E HTML com os mesmos factos, curtos, em
 * português de Portugal e no tratamento do site (tu), com o logótipo no topo (LOGO_URL), o número
 * da encomenda, cada linha com as escolhas e o texto da personalização, o total, a entrega e o
 * contacto da loja. Ao cliente vai também o aviso da livre resolução, com a ligação a
 * /trocas-e-devolucoes/ (DL 24/2014, arts. 4.º e 6.º: a confirmação em suporte duradouro leva as
 * condições): 14 dias para o que NÃO é personalizado; os personalizados não têm livre resolução
 * (art. 17.º). Nunca a fórmula do botão da lei sobre o pagamento (memória sem-obrigacao-de-pagar):
 * os testes procuram-na em todos os emails.
 *
 * Sem RESEND_API_KEY não se manda nada e a encomenda fica gravada na mesma: até haver domínio, o
 * remetente onboarding@resend.dev só chega ao dono da conta do Resend (o Renato). Sem STORE_EMAIL,
 * o email à loja não se manda. O `text` nunca se omite: a versão de texto de um email que é
 * documento é deliberada, não um subproduto do HTML (memória email-transaccional-texto-e-html).
 *
 * Cada momento (§6 do contrato) é uma entrada de AVISOS: quem a chama é o /checkout (registada),
 * o webhook da Stripe (paga, multibanco, reembolsada, reembolso_falhou, falhou, expirou) e o painel (paga,
 * pronta, enviada, anulada). avisar() manda e devolve o que aconteceu a cada destinatário ({ em, cliente, loja }).
 * À loja só vai o que lhe pede alguma coisa: a encomenda nova e a paga (fazer, enviar, faturar), o
 * pagamento que chega a uma anulada (devolvê-lo) e o reembolso que falhou (devolver o dinheiro de outra
 * forma). O «expirou» e o «falhou» não lhe pedem nada — a encomenda não se fez e o painel mostra-a —: só a
 * cliente é avisada (o Renato, 11 nov 2026).
 *
 * A LÍNGUA (a parte 1 das línguas): o email ao cliente sai na língua da encomenda (enc.lingua: pt, en ou fr; a de antes
 * das línguas é pt), com as frases do dicionário dela, as linhas traduzidas e as ligações sob /en ou /fr. O email à
 * loja é sempre português (e, quando o cliente é de outra língua, diz qual).
 */

import { documento, tabelaArtigos, ficha, botao, caixaMultibanco, separador, bloco, h2, p, pequeno, ligacao, esc, linhas } from './email-html.js';
import { pedirAoObjecto } from './objecto.js';
import { primeiroNome, ENTREGA_EM_MAO } from './encomenda.js';
import { horaDeLisboa } from './contas.js';
import { siteUrl, siteDaLingua, lerTextosDaLingua, traduzirLinhas, textoDe } from './catalogo.js';
import { NOMES_ZONAS } from '../../src/lib/regras.mjs';
import { criarFrases, linguaValida, HTML_LANG } from '../../src/i18n/frases.mjs';

const RESEND = 'https://api.resend.com/emails';

export const eur = (c) => `${(c / 100).toFixed(2).replace('.', ',')} €`;

/* A data por extenso («9 de novembro de 2026», «9 November 2026», «9 novembre 2026»), na hora de Lisboa e sem o Intl
   (contas.js diz porquê). */
const MESES = {
  pt: ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  fr: ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'],
};
export function dataEm(iso, lingua = 'pt') {
  const l = linguaValida(lingua);
  const d = horaDeLisboa(new Date(iso));
  if (Number.isNaN(d.getTime())) return '';
  const dia = d.getUTCDate(), mes = MESES[l][d.getUTCMonth()], ano = d.getUTCFullYear();
  return l === 'pt' ? `${dia} de ${mes} de ${ano}` : l === 'fr' ? `${dia === 1 ? '1er' : dia} ${mes} ${ano}` : `${dia} ${mes} ${ano}`;
}
export const dataPT = (iso) => dataEm(iso, 'pt');

const marcaDe = (env) => env.STORE_NAME || 'Franja Kids';
const logoDe = (env) => env.LOGO_URL || `${siteUrl(env)}/assets/marca/logotipo-320.png`;
const dominioDe = (env) => siteUrl(env).replace(/^https?:\/\//, '');
const instagramDe = (env) => String(env.STORE_INSTAGRAM || '').trim().replace(/^@/, '');
const juntar = (...frases) => frases.filter(Boolean).join(' ');
const METODOS = { card: 'cartão', mb_way: 'MB WAY', multibanco: 'Multibanco' };
const metodoPT = (m) => (m ? METODOS[m] || m : '—');

/* ---------------------------------------------------------------- a língua
   O email ao cliente sai na língua da encomenda (enc.lingua; as de antes das línguas são portuguesas): as frases pelo
   dicionário dela (src/i18n), as linhas e o nome da zona pelos textos que o site publica (catalogo.<l>.json), as ligações
   sob o prefixo dela (/en, /fr). O email à loja é SEMPRE português: usa o contexto do português. */
const LOCALE = { pt: 'pt-PT', en: 'en-GB', fr: 'fr-FR' };
const LINGUA_POR_EXTENSO = { en: 'inglês', fr: 'francês' };   // para a loja saber em que língua responder
const contextoDe = (env, lingua, textos = null) => {
  const l = linguaValida(lingua);
  return { lingua: l, t: criarFrases(l), site: siteDaLingua(env, l), locale: LOCALE[l], textos: l === 'pt' ? null : textos };
};
/* «Rótulo: valor», com a pontuação da língua (em francês, o espaço inseparável antes dos dois pontos). */
const junta = (t, rotulo, valor) => t('{rotulo}: {valor}', { rotulo, valor });
/* Uma frase com partes em HTML (uma ligação, o texto do cliente): o resto escapa-se, as partes entram como vêm. */
function fraseHtml(t, pt, vars = {}, htmls = {}) {
  const marcas = Object.fromEntries(Object.keys(htmls).map((k) => [k, `\u0001${k}\u0002`]));
  let s = esc(t(pt, { ...vars, ...marcas }));
  for (const [k, h] of Object.entries(htmls)) s = s.replace(`\u0001${k}\u0002`, () => h);
  return s;
}

/* ---------------------------------------------------------------- as peças comuns */

const emMao = (enc) => enc.entrega === ENTREGA_EM_MAO;

/* Os portes e o total, como o site os mostra: «Grátis», «a confirmar», ou o valor. */
function totais(enc, t) {
  const valor = enc.portes_por_confirmar ? t('a confirmar') : (enc.portes_cents ? eur(enc.portes_cents) : enc.cupao_portes ? t('Grátis (cupão)') : t('Grátis'));
  const portes = { rotulo: emMao(enc) ? t('Levantamento em mão') : t('Portes'), valor };
  const total = enc.portes_por_confirmar ? t('{total} + portes', { total: eur(enc.total_cents) }) : eur(enc.total_cents);
  // o desconto do cupão, quando o há (o de portes grátis diz-se nos portes)
  const desconto = enc.cupao && enc.desconto_cents > 0 ? { rotulo: t('Cupão {codigo}', { codigo: enc.cupao }), valor: `−${eur(enc.desconto_cents)}` } : null;
  return { portes, total, desconto };
}
const totalCurto = (enc) => totais(enc, criarFrases('pt')).total;

function artigosTexto(enc, c) {
  const { t } = c;
  const { portes, total, desconto } = totais(enc, t);
  const ls = (enc.linhas || []).flatMap((l) => [
    `  ${l.qtd} × ${l.nome} — ${eur(l.total_cents)}`,
    ...(l.escolhas && l.escolhas.length ? [`      ${l.escolhas.join(' · ')}`] : []),
  ]);
  return [t('Artigos').toLocaleUpperCase(c.locale), ...ls, ...(desconto ? [`  ${junta(t, desconto.rotulo, desconto.valor)}`] : []), `  ${junta(t, portes.rotulo, portes.valor)}`, `  ${junta(t, t('Total'), total)}`];
}

/* A morada numa linha. Com `t` (o email ao cliente) o país vai na língua dele; sem ela (o email à loja) fica o que foi escrito. */
export const moradaDe = (c, t) => [c.morada, [c.codigoPostal, c.localidade].filter(Boolean).join(' '), t && c.pais ? t(c.pais) : c.pais].filter(Boolean).join(', ');
const nomeDaZona = (enc, c) => {
  const z = c.textos && c.textos.zonas;
  return (z && typeof z[enc.entrega] === 'string' && z[enc.entrega].trim()) || NOMES_ZONAS[enc.entrega] || enc.entrega;
};

/* A entrega, numa frase: o levantamento em mão (combina-se pelo WhatsApp quando a encomenda estiver pronta: o
   pedido da loja de 20 nov 2026) ou o envio para a morada que a pessoa escreveu, com os portes por confirmar
   quando o forem (as encomendas antigas). */
function entregaFrase(enc, c) {
  const { t } = c;
  if (emMao(enc)) return junta(t, nomeDaZona(enc, c), t('quando a encomenda estiver pronta, contactamos-te pelo WhatsApp para combinar o levantamento.'));
  return juntar(t('Envio para {morada}.', { morada: moradaDe(enc.cliente || {}, t) }), enc.portes_por_confirmar ? t('Confirmamos os portes contigo antes do pagamento.') : '');
}

/* A oferta: sem preços na encomenda (a promessa do finalizar) e a mensagem do cartão. */
function oferta(enc, c) {
  const o = enc.oferta;
  if (!o || !o.sim) return null;
  const { t } = c;
  const aviso = t('É para oferecer: não pomos preços na encomenda.');
  const MENSAGEM = 'Mensagem para o cartão: «{mensagem}»';
  const texto = [aviso, ...(o.mensagem ? [t(MENSAGEM, { mensagem: o.mensagem.replace(/\n/g, '\n    ') })] : [])];
  const html = p(esc(aviso), !o.mensagem) + (o.mensagem ? p(fraseHtml(t, MENSAGEM, {}, { mensagem: linhas(o.mensagem) }), true) : '');
  return { texto, html };
}

/* O que vem a seguir. Sem a pré-visualização: a loja deixou de a mandar nas peças do site (o Samuel, 21 nov 2026:
   só nos pedidos à medida, combinados por mensagem); a peça faz-se tal e qual a cliente a escreveu. */
const seguinte = (enc, t) => (emMao(enc) ? t('Quando a encomenda estiver pronta, contactamos-te pelo WhatsApp para combinar o levantamento.') : t('Avisamos-te quando a encomenda seguir.'));

const ligacaoDaEncomenda = (enc, c) => (enc.chave ? `${c.site}/obrigado/?e=${encodeURIComponent(enc.encomenda)}&c=${encodeURIComponent(enc.chave)}` : null);

/* A livre resolução: 14 dias para o que não é personalizado; os personalizados não a têm (DL
   24/2014, art. 17.º, n.º 1, al. c)). Escolher a cor ou o tamanho não é personalizar: o que conta
   é a linha levar um nome ou uma frase (`personalizada`, de R.conferirEscolha).
   (22 nov 2026, o Renato) Diz o prazo e onde estão as condições, sem empurrar o cliente para desistir: nada de
   «sem dares justificação» nem «vê como». As ligações vão para a página das condições na língua do cliente. */
function desistencia(enc, c) {
  const { t } = c;
  const trocas = `${c.site}/trocas-e-devolucoes/`;
  const termos = `${c.site}/termos/`;
  const ls = enc.linhas || [];
  const n = ls.filter((l) => l.personalizada).length;
  const termosTexto = t('Os termos e condições estão em {url}.', { url: termos });
  const termosHtml = fraseHtml(t, 'Lê os {termos}.', {}, { termos: ligacao(termos, t('termos e condições')) });
  const frase = n === 0
    ? t('O prazo para desistir da compra é de 14 dias depois de receberes a encomenda.')
    : n === ls.length
      ? t('Os artigos personalizados não têm troca nem devolução por desistência.')
      : t('O prazo para desistir dos artigos sem personalização é de 14 dias depois de receberes a encomenda; os personalizados não têm troca nem devolução por desistência.');
  return { texto: `${frase} ${t('As condições estão em {url}.', { url: trocas })} ${termosTexto}`, html: `${esc(frase)} ${ligacao(trocas, t('Vê as condições'))}. ${termosHtml}` };
}

/* O contacto da loja: a mensagem no Instagram (é onde a loja responde) e o email, quando o houver. */
function contactos(env, t) {
  const ig = instagramDe(env);
  const dm = ig ? `https://ig.me/m/${ig}` : '';
  return {
    texto: [marcaDe(env), dm ? t('mensagem no Instagram: {ligacao}', { ligacao: dm }) : '', env.STORE_EMAIL].filter(Boolean).join(' · '),
    html: [esc(marcaDe(env)), dm ? ligacao(dm, t('@{ig} no Instagram', { ig })) : '', env.STORE_EMAIL ? ligacao(`mailto:${env.STORE_EMAIL}`, env.STORE_EMAIL) : ''].filter(Boolean).join(' · '),
  };
}

/* ---------------------------------------------------------------- o email ao cliente */

/* Inteiro: a saudação, a frase do momento, a nota do painel (se a houver), os artigos, a entrega e a
   oferta (na confirmação), o botão, e o rodapé com a livre resolução e o contacto. Tudo na língua `c`. */
function emailCliente(env, encOriginal, c, { assunto, titulo, frase, nota = '', comEntrega = false, semDesistencia = false, multibanco = null }) {
  const { t } = c;
  const enc = { ...encOriginal, linhas: traduzirLinhas(c.textos, encOriginal.linhas) };   // as linhas na língua; a decisão da livre resolução é da encomenda
  const nome = primeiroNome((enc.cliente || {}).nome);
  const subtitulo = t('Encomenda {numero} · {data}', { numero: enc.encomenda, data: dataEm(enc.criada_em, c.lingua) });
  const ver = ligacaoDaEncomenda(enc, c);
  const entrega = comEntrega ? entregaFrase(enc, c) : '';
  const of = comEntrega ? oferta(enc, c) : null;
  const d = semDesistencia ? null : desistencia(enc, c);
  const k = contactos(env, t);
  const titulos = (pt) => t(pt).toLocaleUpperCase(c.locale);
  const ola = nome ? t('Olá {nome},', { nome }) : t('Olá,');
  const texto = [
    ola,
    '',
    frase,
    ...(nota ? ['', nota] : []),
    '',
    ...artigosTexto(enc, c),
    '',
    ...(entrega ? [titulos('Entrega'), `  ${entrega}`, ''] : []),
    ...(of ? [titulos('Oferta'), ...of.texto.map((x) => `  ${x}`), ''] : []),
    ...(multibanco ? [titulos('Pagar por Multibanco'), `  ${junta(t, t('Entidade'), multibanco.entidade)}`, `  ${junta(t, t('Referência'), multibanco.referencia)}`, `  ${junta(t, t('Valor'), eur(enc.total_cents))}`, ...(multibanco.validade ? [`  ${junta(t, t('Válida até'), new Date(multibanco.validade * 1000).toLocaleDateString(c.locale, { timeZone: 'Europe/Lisbon' }))}`] : []), ''] : []),
    ...(ver ? [t('Ver a encomenda: {ligacao}', { ligacao: ver }), ''] : []),
    ...(d ? [d.texto, ''] : []),
    k.texto,
  ].join('\n');
  const corpo = [
    bloco(p(esc(ola)) + p(esc(frase), !nota) + (nota ? p(linhas(nota), true) : '')),
    tabelaArtigos(enc, totais(enc, t), t),
    entrega ? bloco(h2(t('Entrega')) + p(esc(entrega), true)) : '',
    of ? bloco(h2(t('Oferta')) + of.html) : '',
    multibanco ? caixaMultibanco(multibanco, enc.total_cents, t, c.locale) : '',
    ver ? botao(ver, t('Ver a encomenda')) : '',
    separador(),
    bloco((d ? pequeno(d.html) : '') + pequeno(k.html, true), '14px 40px 0 40px'),
  ].join('');
  const rodape = t('Recebeste este email porque fizeste uma encomenda em {dominio}. É sobre a tua encomenda, não é publicidade.', { dominio: dominioDe(env) });
  const html = documento({ assunto, preheader: frase, titulo, subtitulo, corpo, logo: logoDe(env), marca: marcaDe(env), rodape, lang: HTML_LANG[c.lingua] });
  return { assunto, texto, html };
}

/* ---------------------------------------------------------------- o email à loja */

/* O «RESPONDER PARA» DO EMAIL À LOJA (30 nov 2026). Responder ao email da loja respondia ao cliente (o reply_to
   com o email dele). Com a caixa da loja no domínio do remetente (geral@ e encomendas@franjakids.com), a Hostinger
   põe esse email no Spam: diz vir de dentro e manda responder para fora, o desenho das burlas que fingem vir de
   dentro. Provado com o mesmo email: com o reply_to do cliente, Spam; sem ele, ou de outro domínio, a caixa de
   entrada. Aí o email à loja vai sem ele, e o rodapé diz onde está o email do cliente. Com a caixa noutro domínio
   (um Gmail, por exemplo), fica como estava. Um subdomínio conta como o mesmo domínio.
   O REMETENTE É A CAIXA DA LOJA desde 1 dez 2026 (MAIL_FROM = geral@), e o «de mim para mim» NÃO abre exceção: de
   geral@ para geral@ com o cliente no reply_to, a caixa da loja pôs no Spam (a do Renato, de geral@carimbodigital.pt
   para ela própria, tinha deixado passar). Sem o reply_to, chega à caixa de entrada. */
function dominioDoEndereco(endereco) {
  const v = String(endereco || '').trim().toLowerCase();
  const i = v.lastIndexOf('@');
  return i > 0 ? v.slice(i + 1) : '';
}
function respondeAoCliente(env) {
  const loja = dominioDoEndereco(env.STORE_EMAIL);
  const remetente = dominioDoEndereco(remetenteDe(env).email);
  if (!loja || !remetente) return true;
  return !(loja === remetente || loja.endsWith(`.${remetente}`) || remetente.endsWith(`.${loja}`));
}

/* Tudo o que a loja precisa para fazer, enviar e faturar: as linhas com o texto da personalização,
   a entrega com a morada, a oferta, as notas e o cliente com o telefone e o NIF. Responder a este
   email responde ao cliente (reply_to), menos com a caixa da loja no domínio do remetente (acima).
   SEMPRE em português, com as linhas como a loja as produz; quando o cliente é de outra língua, uma linha diz qual
   (a loja responde-lhe nela). */
function emailLoja(env, enc, { assunto, titulo, cabecalho, rodape = [] }) {
  const c = enc.cliente || {};
  const cPT = contextoDe(env, 'pt');
  const of = oferta(enc, cPT);
  const entregaLinhas = emMao(enc)
    ? [nomeDaZona(enc, cPT), `Combinar o levantamento pelo WhatsApp: ${c.telefone || '—'}`]
    : [`${nomeDaZona(enc, cPT)}${enc.portes_por_confirmar ? ' — PORTES POR CONFIRMAR com o cliente' : ''}`, `${c.nome || '—'}, ${moradaDe(c)}`];
  const clientePares = [
    ['Nome', c.nome || '—'],
    ['Telemóvel', c.telefone || '—'],
    ['Email', c.email || '—'],
    ['NIF', c.nif || '(não indicado)'],
  ];
  const lingua = linguaValida(enc.lingua);
  const notas = [...rodape, ...(lingua !== 'pt' ? [`Língua do cliente: ${LINGUA_POR_EXTENSO[lingua]}.`] : [])];
  const texto = [
    cabecalho,
    '',
    ...artigosTexto(enc, cPT),
    '',
    'ENTREGA',
    ...entregaLinhas.map((x) => `  ${x}`),
    '',
    ...(of ? ['OFERTA', ...of.texto.map((x) => `  ${x}`), ''] : []),
    ...(enc.notas ? ['NOTAS DO CLIENTE', `  ${enc.notas.replace(/\n/g, '\n  ')}`, ''] : []),
    'CLIENTE',
    ...clientePares.map(([k, v]) => `  ${k}: ${v}`),
    ...(notas.length ? ['', ...notas] : []),
  ].join('\n');
  const corpo = [
    bloco(p(esc(cabecalho), true)),
    tabelaArtigos(enc, totais(enc, cPT.t)),
    bloco(h2('Entrega') + entregaLinhas.map((x, i) => p(esc(x), i === entregaLinhas.length - 1)).join('')),
    of ? bloco(h2('Oferta') + of.html) : '',
    enc.notas ? bloco(h2('Notas do cliente') + p(linhas(enc.notas), true)) : '',
    bloco(h2('Cliente'), '20px 40px 0 40px'),
    ficha(clientePares.map(([k, v]) => [k, k === 'Email' && c.email ? ligacao(`mailto:${c.email}`, c.email) : esc(v)])),
    notas.length ? separador() : '',
    notas.length ? bloco(notas.map((x, i) => pequeno(esc(x), i === notas.length - 1)).join(''), '14px 40px 0 40px') : '',
  ].join('');
  const html = documento({
    assunto, preheader: cabecalho, titulo, subtitulo: `Encomenda ${enc.encomenda} · ${dataPT(enc.criada_em)}`, corpo,
    logo: logoDe(env), marca: marcaDe(env),
    rodape: `Email automático da loja online. ${respondeAoCliente(env) ? 'Responder a este email é responder ao cliente.' : 'Para escrever ao cliente, carregue no email dele, em «Cliente».'}`,
  });
  return { assunto, texto, html };
}

/* ---------------------------------------------------------------- os momentos */

const pagamentoTexto = (enc) => `Pagamento: ${metodoPT((enc.stripe || {}).metodo)} · Stripe: ${(enc.stripe || {}).payment_intent || '—'}`;

/* Cada momento recebe (env, enc, extras, c): `c` é a língua do cliente (contextoDe). O que vai à loja ignora-a. */
const AVISOS = {
  registada: (env, enc, _extras, c) => ({
    cliente: emailCliente(env, enc, c, {
      assunto: c.t('Recebemos a tua encomenda {numero}', { numero: enc.encomenda }),
      titulo: c.t('Recebemos a tua encomenda'),
      frase: c.t('A tua encomenda ficou registada. Vamos confirmá-la e combinar contigo o pagamento.'),
      comEntrega: true,
    }),
    loja: emailLoja(env, enc, {
      assunto: `Nova encomenda ${enc.encomenda} — ${totalCurto(enc)}`,
      titulo: 'Nova encomenda',
      cabecalho: `Nova encomenda ${enc.encomenda} — ${totalCurto(enc)}.`,
      rodape: ['Falta confirmar a encomenda com o cliente e combinar o pagamento.'],
    }),
  }),
  paga: (env, enc, { origem }, c) => {
    const { t } = c;
    // Um pagamento que chega a uma encomenda já anulada (ou já reembolsada, por um evento atrasado)
    // não se festeja com o cliente: a loja é que tem de o devolver.
    if (enc.estado === 'anulada') {
      return {
        cliente: null,
        loja: origem === 'stripe' ? emailLoja(env, enc, {
          assunto: `Pagamento numa encomenda anulada: ${enc.encomenda} — ${eur(enc.total_cents)}`,
          titulo: 'Pagamento numa encomenda anulada',
          cabecalho: `O pagamento da encomenda ${enc.encomenda} (${eur(enc.total_cents)}) entrou depois de a encomenda ser anulada. É preciso devolvê-lo na Stripe.`,
          rodape: [pagamentoTexto(enc)],
        }) : null,
      };
    }
    if (enc.estado === 'reembolsada') return { cliente: null, loja: null };
    const stripe = origem === 'stripe';
    return {
      cliente: emailCliente(env, enc, c, {
        assunto: t('Pagamento recebido — encomenda {numero}', { numero: enc.encomenda }),
        titulo: t('Pagamento recebido'),
        // Pela Stripe, este é o primeiro email (a confirmação): leva a entrega.
        // Marcada no painel, a encomenda já foi confirmada com o cliente.
        // Em mão e pela Stripe, a entrega já diz que se combina pelo WhatsApp: a frase não o repete (22 nov 2026).
        frase: juntar(t('Recebemos o teu pagamento.'), stripe && emMao(enc) ? '' : seguinte(enc, t)),
        comEntrega: stripe,
      }),
      // Pela Stripe, a loja tem de saber (faturar, produzir); pelo painel, foi ela que marcou.
      loja: stripe ? emailLoja(env, enc, {
        assunto: `Encomenda paga ${enc.encomenda} — ${eur(enc.total_cents)}`,
        titulo: 'Encomenda paga',
        cabecalho: `Encomenda paga ${enc.encomenda} — ${eur(enc.total_cents)}.`,
        rodape: [pagamentoTexto(enc), 'A seguir: a fatura.'],
      }) : null,
    };
  },
  pronta: (env, enc, _extras, c) => ({
    cliente: emailCliente(env, enc, c, {
      assunto: c.t('A tua encomenda {numero} está pronta', { numero: enc.encomenda }),
      titulo: c.t('A tua encomenda está pronta'),
      frase: c.t('A tua encomenda está pronta. Vamos contactar-te pelo WhatsApp para combinar o levantamento.'),
    }),
    loja: null,
  }),
  enviada: (env, enc, { nota }, c) => ({
    cliente: emailCliente(env, enc, c, {
      assunto: c.t('A tua encomenda {numero} seguiu', { numero: enc.encomenda }),
      titulo: c.t('A tua encomenda seguiu'),
      frase: c.t('A tua encomenda seguiu pelo correio para {morada}.', { morada: moradaDe(enc.cliente || {}, c.t) }),
      nota,
    }),
    loja: null,
  }),
  anulada: (env, enc, { nota }, c) => ({
    cliente: emailCliente(env, enc, c, {
      assunto: c.t('A tua encomenda {numero} foi anulada', { numero: enc.encomenda }),
      titulo: c.t('Encomenda anulada'),
      // uma que já estava paga: a pessoa fica a saber do dinheiro, mesmo que a loja não escreva nota (22 nov 2026)
      frase: juntar(c.t('A tua encomenda foi anulada.'), (enc.historico || []).some((h) => h.estado === 'paga') ? c.t('Como já estava paga, devolvemos-te o valor e avisamos-te quando estiver feito.') : ''),
      nota,
      semDesistencia: true,
    }),
    loja: null,
  }),
  reembolsada: (env, enc, _extras, c) => ({
    cliente: emailCliente(env, enc, c, {
      assunto: c.t('Reembolso feito — encomenda {numero}', { numero: enc.encomenda }),
      titulo: c.t('Reembolso feito'),
      frase: c.t('Devolvemos {valor} ao meio de pagamento que usaste. O banco pode demorar alguns dias a mostrá-lo.', { valor: eur((enc.stripe || {}).reembolsado_cents || enc.total_cents) }),
      semDesistencia: true,
    }),
    loja: null,
  }),
  // Só à loja, com o contacto do cliente: ele ouve-o dela, com o dinheiro devolvido de outra forma.
  reembolso_falhou: (env, enc) => {
    const falhado = ((enc.stripe || {}).reembolsos_falhados || []).at(-1);
    const valor = eur(falhado ? falhado.valor_cents : enc.total_cents);
    return {
      cliente: null,
      loja: emailLoja(env, enc, {
        assunto: `O reembolso falhou: ${enc.encomenda} — ${valor}`,
        titulo: 'O reembolso falhou',
        cabecalho: `O reembolso de ${valor} da encomenda ${enc.encomenda} falhou, e o cliente não recebeu o dinheiro. É preciso devolvê-lo de outra forma, por exemplo por MB WAY.`,
        rodape: [pagamentoTexto(enc)],
      }),
    };
  },
  // A referência Multibanco: o pagamento ainda não entrou (o Worker manda este email; o da Stripe, com
  // as instruções, está desligado, para não chegarem dois). Sem email à loja: ela sabe quando pagar.
  multibanco: (env, enc, _extras, c) => ({
    cliente: emailCliente(env, enc, c, {
      assunto: c.t('Falta pagar: referência Multibanco da encomenda {numero}', { numero: enc.encomenda }),
      titulo: c.t('Falta pagar'),
      frase: c.t('Para concluíres a encomenda, paga a referência Multibanco abaixo. Assim que o pagamento entrar, avisamos-te.'),
      multibanco: (enc.stripe || {}).multibanco,
      semDesistencia: true,
    }),
    loja: null,
  }),
  // Pela Stripe, só um meio diferido falha depois da página: a referência Multibanco que não se pagou a tempo.
  falhou: (env, enc, _extras, c) => naoConcluido(env, enc, c, (enc.stripe || {}).multibanco ? c.t('A referência Multibanco expirou sem o pagamento.') : c.t('O pagamento não se concluiu.')),
  expirou: (env, enc, _extras, c) => naoConcluido(env, enc, c, c.t('A página de pagamento expirou sem o pagamento.')),
};

/* O pagamento que não se fez: só à cliente (à loja não pede nada; o painel mostra a encomenda). */
function naoConcluido(env, enc, c, razao) {
  return {
    cliente: emailCliente(env, enc, c, {
      assunto: c.t('O pagamento da encomenda {numero} não se concluiu', { numero: enc.encomenda }),
      titulo: c.t('O pagamento não se concluiu'),
      frase: `${razao} ${c.t('Nada foi cobrado. Podes encomendar outra vez no site ou mandar-nos mensagem no Instagram.')}`,
      semDesistencia: true,
    }),
    loja: null,
  };
}

/* As mensagens de um momento, sem as mandar (os testes lêem-nas). `extras.textos`: os textos da língua do cliente
   (catalogo.<l>.json), para as linhas e a zona; sem eles, as linhas ficam em português. */
export function mensagens(env, aviso, enc, extras = {}) {
  const f = AVISOS[aviso];
  return f ? f(env, enc, extras, contextoDe(env, enc.lingua, extras.textos)) : { cliente: null, loja: null };
}

/* ---------------------------------------------------------------- o aviso de stock (20 nov 2026; avisos.js)
   «Voltou»: a quem pediu, na página de um artigo esgotado, para ser avisada. Uma vez, quando a loja carrega em
   «Avisar quem pediu» no painel. Não é uma encomenda: sem artigos, sem livre resolução. `variante`: null (o
   artigo inteiro) ou { grupo, valor }; `url`: a página do artigo (na língua de quem pediu). `lingua` e `textos`
   (catalogo.<l>.json) põem o nome e a escolha na língua dela; `produto` é o slug. */
export function emailDeStock(env, { nome, url, variante = null, lingua = 'pt', textos = null, produto = '' }) {
  const c = contextoDe(env, lingua, textos);
  const { t } = c;
  const tp = c.textos && c.textos.produtos && Object.hasOwn(c.textos.produtos, produto) ? c.textos.produtos[produto] : null;
  if (tp) nome = textoDe(tp, 'nome', nome);
  let escolha = '';
  if (variante) {
    const og = tp && tp.opcoes && Object.hasOwn(tp.opcoes, variante.grupo) ? tp.opcoes[variante.grupo] : null;
    if (variante.grupo === 'Tamanho' || variante.grupo === 'Cor') {
      const valor = tp ? textoDe(variante.grupo === 'Tamanho' ? tp.tamanhos : tp.cores, variante.valor, variante.valor) : variante.valor;
      escolha = ` ${t('({grupo} {valor})', { grupo: t(variante.grupo.toLowerCase()), valor })}`;
    } else {
      escolha = ` ${t('({grupo}: {valor})', { grupo: textoDe(og, 'nome', variante.grupo), valor: textoDe(og && og.valores, variante.valor, variante.valor) })}`;
    }
  }
  const assunto = t('Voltou: {nome}', { nome });
  const frase = t('Pediste-nos um aviso: «{nome}»{escolha} já está outra vez à venda.', { nome, escolha });
  const fim = t('Este aviso só se manda uma vez: o teu pedido já foi apagado.');
  const k = contactos(env, t);
  const texto = [t('Olá,'), '', frase, '', t('Ver no site: {ligacao}', { ligacao: url }), '', fim, '', k.texto].join('\n');
  const corpo = [
    bloco(p(esc(t('Olá,'))) + p(esc(frase), true)),
    botao(url, t('Ver no site')),
    separador(),
    bloco(pequeno(esc(fim)) + pequeno(k.html, true), '14px 40px 0 40px'),
  ].join('');
  const rodape = t('Recebeste este email porque pediste, em {dominio}, um aviso quando este artigo voltasse.', { dominio: dominioDe(env) });
  const html = documento({ assunto, preheader: frase, titulo: t('Voltou!'), subtitulo: nome, corpo, logo: logoDe(env), marca: marcaDe(env), rodape, lang: HTML_LANG[c.lingua] });
  return { assunto, texto, html };
}

/* ---------------------------------------------------------------- o envio */

/* O REMETENTE: «Nome <endereço>» (MAIL_FROM) partido para o binding da Cloudflare, que quer
   { email, name }. Um MAIL_FROM só com o endereço também serve. */
export function remetenteDe(env) {
  const v = String(env.MAIL_FROM || '').trim();
  const m = /^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/.exec(v);
  return m ? { email: m[2], name: m[1].replace(/^"|"$/g, '').trim() || undefined } : { email: v };
}

/* POR ONDE SAI UM EMAIL: pela Cloudflare (Email Sending, o binding EMAIL do wrangler.toml; o domínio
   franjakids.com está nele desde 10 nov 2026, e o plano Workers Paid da conta deixa mandar a qualquer
   pessoa), e só sem ele pelo Resend (RESEND_API_KEY). Sem nenhum dos dois não se manda nada. */
export async function enviar(env, { para, assunto, texto, html, responderA }) {
  if (env.EMAIL && typeof env.EMAIL.send === 'function') {
    try {
      await env.EMAIL.send({ from: remetenteDe(env), to: para, subject: assunto, text: texto, html: html || undefined, replyTo: responderA || undefined });
      return 'enviado';
    } catch (e) {
      console.error('a Cloudflare recusou o email', e && e.code, assunto, e && e.message);
      return 'falhou';
    }
  }
  if (!env.RESEND_API_KEY) { console.log('email não enviado (sem o EMAIL da Cloudflare nem RESEND_API_KEY):', assunto); return 'sem chave'; }
  try {
    const r = await fetch(RESEND, {
      method: 'POST',
      headers: { Authorization: `Bearer ${String(env.RESEND_API_KEY).trim()}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [para], subject: assunto, text: texto, html: html || undefined, reply_to: responderA || undefined }),
    });
    if (!r.ok) { console.error('Resend recusou', r.status, assunto, await r.text().catch(() => '')); return 'falhou'; }
    return 'enviado';
  } catch (e) {
    console.error('Resend não respondeu', assunto, e.message);
    return 'falhou';
  }
}

/* Manda os emails de um momento e diz o que aconteceu a cada um:
   'enviado' | 'falhou' | 'sem chave' | 'sem email' (o cliente) | 'sem destinatário' (a loja, sem
   STORE_EMAIL) | 'não se aplica' (o momento não tem esse email). */
export async function avisar(env, aviso, enc, extras = {}) {
  const email = (enc.cliente || {}).email;
  // as linhas e a zona na língua do cliente: os textos dela vêm do site (só se o email ao cliente vai sair)
  const textos = extras.textos !== undefined || !email || extras.semCliente ? extras.textos : await lerTextosDaLingua(env, enc.lingua);
  const m = mensagens(env, aviso, enc, { ...extras, textos });
  const [cliente, loja] = await Promise.all([
    !m.cliente ? 'não se aplica' : !email ? 'sem email' : extras.semCliente ? String(extras.semCliente) : enviar(env, { para: email, ...m.cliente, responderA: env.STORE_EMAIL || undefined }),
    !m.loja ? 'não se aplica' : !env.STORE_EMAIL ? 'sem destinatário' : enviar(env, { para: env.STORE_EMAIL, ...m.loja, responderA: respondeAoCliente(env) ? email || undefined : undefined }),
  ]);
  return { em: new Date().toISOString(), cliente, loja };
}

export const falhou = (r) => Boolean(r) && (r.cliente === 'falhou' || r.loja === 'falhou');

/* O TRAVÃO DOS EMAILS DE ENCOMENDAS POR PAGAR (11 nov 2026, da revisão a fundo). Qualquer pessoa pode
   encomendar com o email de outra, e a «registada» (modo encomenda) e a «expirou» (modo online) levam
   a essa pessoa o nome, a morada e os textos que quem encomendou escreveu, a partir de franjakids.com.
   Por endereço, no máximo MAX_EMAILS_POR_PAGAR por dia; o da loja sai sempre, e o «paga» não tem
   travão (houve pagamento). Conta-se num objecto durável por endereço (o resumo SHA-256, nunca o
   email); se o contador falhar, o email segue (antes um a mais do que uma encomenda sem aviso). */
export const MAX_EMAILS_POR_PAGAR = 3;
async function resumoDe(texto) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(texto));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function podeAvisarCliente(env, email) {
  if (!email || !env.CONTADOR) return true;
  try {
    const { ok } = await pedirAoObjecto(env, 'CONTADOR', `email:${await resumoDe(String(email).trim().toLowerCase())}`, { max: MAX_EMAILS_POR_PAGAR });
    return ok !== false;
  } catch (e) {
    console.error('o contador dos emails falhou (o email segue):', e.message);
    return true;
  }
}
