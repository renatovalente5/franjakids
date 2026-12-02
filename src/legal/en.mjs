// As páginas legais em inglês (inglês britânico, «you»): os termos, a privacidade, as trocas e devoluções e as informações
// legais. São o texto português de src/textos.mjs e da legal-comum, traduzido, com os mesmos dados da loja e as mesmas
// condições (src/legal/dados.mjs). Prevalece o português: cada página abre com a nota.
//
// QUANDO O PORTUGUÊS MUDA (o textos.mjs, ou uma legal-comum nova), a guarda dos legais (scripts/testar.mjs) pára:
// rever esta página e a francesa (fr.mjs) e atualizar src/legal/origem.json com os hashes que o teste escreve.
// - O formulário de livre resolução é o modelo oficial em inglês da Diretiva 2011/83/UE (anexo I, B), que o DL 24/2014
//   transpõe.
// - Os nomes das leis e das entidades portuguesas ficam em português, com uma explicação curta onde ajuda.
import { ralHtml, destinatarios, tipoDeLinha, BOTAO_ENCOMENDA, LIVRO_URL, CNPD_URL } from '../../legal-comum/index.mjs';
import { esc, porConfirmar } from '../util.mjs';
import { texto, mensagemInstagram } from '../paginas.mjs';
import { dadosDaLoja, valor, moradaJunta, ligacaoEmail, meiosDePagamento } from './dados.mjs';

const NOTA = '<p class="aviso">In case of any discrepancy, the Portuguese version prevails.</p>';

/* O telefone com o custo da chamada (DL 59/2021): «rede nacional» é a portuguesa, e quem lê em inglês está muitas vezes
   fora de Portugal. */
const CHAMADA = { movel: 'call to a Portuguese mobile network', fixo: 'call to a Portuguese landline', gratuita: 'free call' };
const telefone = (t) => { const n = CHAMADA[tipoDeLinha(t)]; return `${esc(t)}${n ? ` <small>(${n})</small>` : ''}`; };
const identificacao = (e) => `<ul>
  <li>Name: ${valor(e.nome, 'nome ou firma')}</li>
  <li>Tax number (NIF): ${valor(e.nif, 'NIF')}</li>
  <li>Address: ${moradaJunta(valor(e.morada, 'morada'))}</li>
  <li>Email: ${ligacaoEmail(e)}</li>
  ${e.telefone ? `<li>Telephone: ${telefone(e.telefone)}</li>` : ''}
</ul>`;

// A livre resolução, a garantia e a falta dela nos personalizados (legal-comum: LIVRE_RESOLUCAO,
// SEM_LIVRE_RESOLUCAO_PERSONALIZADO e textoGarantia(), com os termos da Diretiva 2011/83/UE).
const LIVRE_RESOLUCAO = 'You have 14 days to withdraw from the purchase, counting from the day you receive the goods (or, for services, from the day of the contract). To withdraw, tell us by email or send the withdrawal form; return the goods within 14 days and we will refund everything, including the standard delivery costs, within 14 days and using the same means of payment (Decreto-Lei n.º 24/2014, Articles 10 to 13).';
const SEM_LIVRE_RESOLUCAO = 'There is no right of withdrawal for items made to your specifications or clearly personalised — with your name, a text, a photograph, a drawing or your own measurements (Decreto-Lei n.º 24/2014, Article 17(1)). Choosing a colour, a size or a model from the catalogue is not personalisation: in those cases you have the 14 days.';
const GARANTIA = 'Goods have a legal guarantee of 3 years from delivery (Decreto-Lei n.º 84/2021). During the first 2 years, a defect is presumed to have already existed at the time of delivery. Each repair adds 6 months to the guarantee of the repaired item.';

/* O formulário: o modelo oficial em inglês (Diretiva 2011/83/UE, anexo I, B), com o vendedor preenchido quando há os
   dados (como o formularioLivreResolucao da legal-comum). */
const FORMULARIO = `Withdrawal form
(complete and return this form only if you wish to withdraw from the contract)

— To [here the trader’s name, geographical address and, where available, his fax number and e-mail address are to be inserted by the trader]:
— I/We (*) hereby give notice that I/We (*) withdraw from my/our (*) contract of sale of the following goods (*)/for the provision of the following service (*),
— Ordered on (*)/received on (*),
— Name of consumer(s),
— Address of consumer(s),
— Signature of consumer(s) (only if this form is notified on paper),
— Date

(*) Delete as appropriate.`;
const formulario = (e) => (e.nome && e.morada && e.email
  ? FORMULARIO.replace(/\[here the trader’s name[^\]]*\]/, () => `${e.nome.trim()}, ${e.morada.trim()}, ${e.email.trim()}`)
  : FORMULARIO);

/* A resolução alternativa de litígios (legal-comum: ralHtml, que traduz o enquadramento; os centros são nomes). */
const RAL = {
  enquadramento: 'In the event of a consumer dispute, the consumer may turn to an alternative dispute resolution (ADR) entity for consumer disputes. The competent centre is the one for the consumer’s place of residence or for the place where the contract was concluded; in disputes worth up to 5 000 €, arbitration or mediation is mandatory for the trader if the consumer chooses it (Lei n.º 24/96, Article 14(2); Lei n.º 144/2015, Article 18).',
  supletivoNacional: 'for those living outside the areas of the other centres',
  supletivoLocal: 'for those living outside the area of the centre above',
  lista: 'The up-to-date list of these entities is on the Portuguese consumer portal,',
  portal: 'Portal do Consumidor',
};

/* Os destinatários: os que a legal-comum dá ao português (destinatarios), pela mesma ordem, com o texto que o textos.mjs
   lhes acrescenta (a Cloudflare guarda as encomendas e manda os emails; as caixas do Hostinger ficam na UE). Um sem
   tradução aqui (só com código novo, e a guarda dos legais pára antes) sai como em português. */
const DPF = 'USA: listed on the Data Privacy Framework List (European Commission adequacy decision).';
const DESTINATARIOS = {
  cloudflare: () => `<strong>Cloudflare, Inc.</strong> (USA) — hosting and delivery of the site (Pages/Workers); technical access logs; DNS for the domain; storing the orders placed on the site and the stock alerts, and passing them on to us; sending the order and stock-alert emails. ${DPF}`,
  hostinger: () => '<strong>Hostinger International Ltd.</strong> (Cyprus, EU) — mailbox (Hostinger Email): the emails you send us, our replies and the order notifications. No transfer: the mailboxes are kept in data centres in France and Germany.',
  google: () => `<strong>Google LLC (EU contracting party: Google Ireland Ltd.)</strong> (USA / Ireland) — mailbox (Gmail/Google Workspace): the emails you send us and our replies. ${DPF}`,
  stripe: () => `<strong>Stripe Payments Europe, Ltd. (Ireland) and Stripe, LLC (USA)</strong> (Ireland / USA) — online payments (payment details go directly to Stripe). ${DPF}`,
  meta: (c) => `<strong>Meta Platforms, Inc. (EU contracting parties: Meta Platforms Ireland Ltd. and WhatsApp Ireland Ltd.)</strong> (USA / Ireland) — ${[
    c.whatsapp && 'WhatsApp conversations (your number and the messages)',
    c.instagram && 'Instagram profile and its statistics (joint controllership for ‘Page Insights’)',
  ].filter(Boolean).join('; ')}. ${DPF}`,
};
const destinatariosHtml = (config) => `<ul class="destinatarios">\n${destinatarios(config).map((d) => `<li>${DESTINATARIOS[d.chave]
  ? DESTINATARIOS[d.chave](config)
  : `<span lang="pt-PT"><strong>${esc(d.nome)}</strong> (${esc(d.pais)}) — ${esc(d.finalidade)}.</span>`}</li>`).join('\n')}\n</ul>`;

/* Os direitos (legal-comum: direitosHtml; RGPD, arts. 12.º a 22.º e 77.º). */
const direitosHtml = (email) => `<div class="direitos">
<p>You can exercise your rights by email to <a href="mailto:${esc(email)}">${esc(email)}</a>. We reply within one month (GDPR, Article 12(3)).</p>
<ul>
<li><strong>access</strong>: to know what data we hold about you and to receive a copy</li>
<li><strong>rectification</strong>: to correct inaccurate or incomplete data</li>
<li><strong>erasure</strong>: to ask us to delete the data when it is no longer needed</li>
<li><strong>restriction</strong>: to ask us to stop using it while a request is being clarified</li>
<li><strong>portability</strong>: to receive the data you gave us in a commonly used format</li>
<li><strong>objection</strong>: to object to processing based on our legitimate interest</li>
<li><strong>withdrawal of consent</strong>: at any time, without affecting what was done before</li>
</ul>
<p>If you believe the processing does not comply with the law, you can lodge a complaint with the Comissão Nacional de Proteção de Dados, the Portuguese data protection authority: <a href="${CNPD_URL}" target="_blank" rel="noopener">cnpd.pt</a>.</p>
</div>`;

export function paginasLegais(loja, L) {
  const { e, ent, mao, online, gratis, producao, preparacao, prazoContinente, nomeDaZona, comPortes, sobConsulta, destinatarios: config } = dadosDaLoja(loja, L);
  const meios = meiosDePagamento(L);
  // a zona numa frase: «the Azores and Madeira», «European Union countries», «all other countries»
  const comArtigo = (z) => ({ ilhas: 'the Azores and Madeira', ue: 'European Union countries', estrangeiro: 'all other countries' })[z.id] || nomeDaZona(z);
  // «For the Azores and Madeira, and for European Union countries, …»
  const juntar = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')}, and for ${l.at(-1)}` : l.join(''));
  return [
    texto('/trocas-e-devolucoes/', L.t('Trocas e devoluções'), 'What you can return, how, and what to do if something arrives damaged or wrong.', `
${NOTA}
<h2>Items without personalisation</h2>
<p>${LIVRE_RESOLUCAO}</p>
<h2>Personalised items</h2>
<p>${SEM_LIVRE_RESOLUCAO}</p>
<p>So please check the name, the phrase, the size and the colour carefully before ordering: we make the piece exactly as you write it.</p>
<h2>If it arrives faulty or different from what you ordered</h2>
<p>Let us know straight away, with a photo, and we will sort it out. ${GARANTIA}</p>
<h2>How to make a request</h2>
<p>By email to ${ligacaoEmail(e)} or by <a href="${mensagemInstagram(loja)}">message on Instagram</a>. You can also use this form:</p>
<pre>${esc(formulario(e))}</pre>`,
    'Exchanges and returns at Franja Kids: 14 days for items without personalisation; personalised items have no right of withdrawal.', { indexar: false }),

    texto('/informacoes-legais/', L.t('Informações legais'), 'Who Franja Kids is, for legal purposes.', `
${NOTA}
<dl class="dados-legais">
  <dt>Trading name</dt><dd>${esc(loja.nome)}</dd>
  <dt>Business owner</dt><dd>${valor(e.nome, 'nome do titular')}</dd>
  <dt>Tax number (NIF)</dt><dd>${valor(e.nif, 'NIF')}</dd>
  <dt>Address</dt><dd>${moradaJunta(valor(e.morada, 'morada'))}</dd>
  <dt>Email</dt><dd>${ligacaoEmail(e)}</dd>
  ${e.telefone ? `<dt>Telephone</dt><dd>${telefone(e.telefone)}</dd>` : ''}
</dl>`,
    'Franja Kids legal information: the business owner, the tax number (NIF), the address and the contact details.', { indexar: false }),

    texto('/termos/', L.t('Termos e condições'), 'The conditions for purchases from the Franja Kids online shop.', `
${NOTA}
<h2>1. Who is selling</h2>
${identificacao(e)}
<h2>2. How to place an order</h2>
<ol class="como-encomendar">
<li>You choose the items and add them to the cart.</li>
<li>Before confirming, you see a summary with the items, the quantities, the total price including VAT and the delivery costs, and you can correct any error.</li>
<li>${online
    ? `The order is placed when you click ‘${esc(L.t(BOTAO_ENCOMENDA))}’. You can pay by ${meios}.`
    : `The order is placed when you click ‘${esc(L.t('Enviar encomenda'))}’. Payment is arranged with you after we confirm the order, by MB WAY or bank transfer.`}</li>
<li>${online
    ? 'As soon as the payment is received, you receive the order confirmation by email, with the summary, the withdrawal conditions and the link to the terms and conditions.'
    : 'You immediately receive the order summary by email, with the withdrawal conditions and the link to the terms and conditions, and another email when the payment is received.'}</li>
<li>The contract is concluded in Portuguese. We keep the order and the confirmation for 10 years, and you can ask us for a copy at any time.</li>
<li>The general terms and conditions can be saved and printed: <a href="${L.url('/termos/')}">general terms and conditions</a>.</li>
</ol>
<h2>3. Prices and payment</h2>
<p>Prices include VAT. Delivery costs are shown before you order${gratis ? `, and delivery to mainland Portugal is free when your items total ${gratis} or more` : ''}. ${online
    ? `Payment is by ${meios}, through Stripe, at the end of the order. With Multibanco, the order only goes ahead once the reference has been paid, and it becomes void if the reference is not paid within the stated time.`
    : 'Once we have confirmed the order, we arrange payment by MB WAY or bank transfer; we only start production once payment has been received.'}</p>
<h2>4. Personalisation</h2>
<p>The text is used exactly as written in the order, with the options chosen. When you choose the phrase in French or English, we make the translated version and send you the preview, via WhatsApp or Instagram, before production. For custom requests, arranged by message, we send the preview before production and only produce once you have approved it.</p>
<h2>5. Lead times and delivery</h2>
<p>Personalised pieces, and pieces printed or embroidered to order, take about ${producao} to make; other items are prepared for dispatch in ${preparacao}. Each item’s page states its lead time, and transport times are added to these. In mainland Portugal, CTT registered post usually arrives within ${prazoContinente} of dispatch.${comPortes.length ? ` For ${juntar(comPortes.map(comArtigo))}, the delivery time varies by destination.` : ''}${sobConsulta.length ? ` For ${juntar(sobConsulta.map(comArtigo))}, delivery costs and times are on request, and the order cannot be placed on the site.` : ''}${mao ? ` ${nomeDaZona(mao)}: free of charge; when the order is ready, we arrange collection via WhatsApp.` : ''}</p>
<h2>6. Right of withdrawal</h2>
<p>${LIVRE_RESOLUCAO}</p>
<p>${SEM_LIVRE_RESOLUCAO}</p>
<h2>7. Guarantee</h2>
<p>${GARANTIA}</p>
<h2>8. Disputes and complaints</h2>
${ralHtml({ ambito: 'local', concelhos: [ent.concelho], lingua: 'en', textos: RAL })}
<p>You can also use the <a href="${LIVRO_URL}" rel="noopener" lang="pt-PT">Livro de Reclamações Eletrónico</a> (the Portuguese electronic complaints book).</p>`,
    'Terms and conditions of the Franja Kids online shop.', { indexar: false }),

    texto('/privacidade/', L.t('Política de privacidade'), 'What data we ask for, what for, and your rights.', `
${NOTA}
<h2>Who processes the data</h2>
${identificacao(e)}
<h2>What data and what for</h2>
<ul>
  <li><strong>Orders:</strong> name, email, mobile number, tax number (NIF, if you give it), address and the personalisation text, to make, send and invoice the order (performance of the contract and tax obligations).${mao ? ' For collection in person, the mobile number is also used to arrange collection via WhatsApp.' : ''} We keep orders for 10 years, as tax law requires; the personalisation text is deleted at the end of the guarantee.</li>
  <li><strong>Stock alerts:</strong> the email you leave on the page of a sold-out item, so that we can let you know once when it is back (at your request). We delete it after the alert, or after 6 months.</li>
  <li><strong>Messages:</strong> what you write to us by message or email, so that we can reply (12 months).</li>
  <li><strong>Cart:</strong> kept only in your browser (local storage), so that you don’t lose it between pages.${online ? ' While you pay on the Stripe page, the checkout details are also kept only in this browser tab, so that they come back into the fields if you go back; they are removed when the order is placed or the tab is closed.' : ''} We don’t use cookies or analytics.</li>
</ul>
<h2>Who we share it with</h2>
${destinatariosHtml(config)}
<h2>Your rights</h2>
${direitosHtml(e.email || porConfirmar('email'))}`,
    'Franja Kids privacy policy.', { indexar: false }),
  ];
}
