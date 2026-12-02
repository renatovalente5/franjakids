// Páginas de ajuda e legais. Os dados da empresa, os prazos e os portes vêm de content/loja.json (o painel
// edita-os; o que ainda não foi dito aparece «[por confirmar: …]» na pré-visualização, e em produção
// as regras param a publicação antes de chegar aqui); os textos da lei vêm da legal-comum. Os textos das
// páginas «Como funciona» e «Envios e prazos» são os da loja (o pedido de 20 nov 2026).
//
// AS TRÊS LÍNGUAS: as páginas de ajuda têm o inglês (britânico, «you») e o francês («vous») ao lado do português, no
// T(pt, en, fr); o conteúdo da loja entra pelo L.c (src/legal/dados.mjs, com as mesmas condições em todas as línguas).
// As páginas legais em inglês e francês são as de src/legal/<língua>.mjs (prevalece o português): quando o texto legal
// português daqui muda, a guarda dos legais (scripts/testar.mjs) pára até as traduções serem revistas.
import {
  COMO_SE_FAZ_A_ENCOMENDA, LIVRE_RESOLUCAO, SEM_LIVRE_RESOLUCAO_PERSONALIZADO, FORMULARIO_LIVRE_RESOLUCAO, formularioLivreResolucao,
  textoGarantia, ralHtml, destinatariosHtml, direitosHtml, notaChamada, BOTAO_ENCOMENDA,
} from '../legal-comum/index.mjs';
import { esc, euro, icone, porConfirmar } from './util.mjs';
import { MEIOS_ONLINE, zonaSobConsulta } from './lib/regras.mjs';
import { texto, coracao, mensagemInstagram } from './paginas.mjs';
import { tipografiaFrancesa } from './i18n/frases.mjs';
import { dadosDaLoja, valor, moradaJunta, ligacaoEmail, meiosDePagamento } from './legal/dados.mjs';
import { paginasLegais as legaisEmIngles } from './legal/en.mjs';
import { paginasLegais as legaisEmFrances } from './legal/fr.mjs';

const LEGAIS = { en: legaisEmIngles, fr: legaisEmFrances };
/* O telefone com o custo da chamada ao lado (DL 59/2021; a forma «Chamada para a rede…» que o Renato usa nos sites). */
const telefone = (t) => { const n = notaChamada(t, { frase: 'com-a' }); return `${esc(t)}${n ? ` <small>(${n.charAt(0).toLowerCase() + n.slice(1)})</small>` : ''}`; };
/* A conversa no WhatsApp com o telemóvel da loja (só um número móvel português tem WhatsApp por certo). */
const ligacaoWhatsapp = (t) => { const d = String(t || '').replace(/\D/g, ''); const n = /^9\d{8}$/.test(d) ? `351${d}` : d; return /^3519\d{8}$/.test(n) ? `https://wa.me/${n}` : null; };
const identificacao = (e) => `<ul>
  <li>Nome: ${valor(e.nome, 'nome ou firma')}</li>
  <li>NIF: ${valor(e.nif, 'NIF')}</li>
  <li>Morada: ${moradaJunta(valor(e.morada, 'morada'))}</li>
  <li>Email: ${ligacaoEmail(e)}</li>
  ${e.telefone ? `<li>Telefone: ${telefone(e.telefone)}</li>` : ''}
</ul>`;

const cartoes = (itens, classe = '') => `<ul class="cartoes-ajuda${classe ? ` ${classe}` : ''}">${itens.map(([i, t, d]) => `<li><span class="passos__icone">${icone(i)}</span><div><h2>${t}</h2><p>${d}</p></div></li>`).join('')}</ul>`;

export function paginasDeTexto(loja, L) {
  const { e, ent, zona, mao, online, gratis, producao, preparacao, prazoContinente, nomeDaZona, comPortes, sobConsulta, destinatarios } = dadosDaLoja(loja, L);
  /* O texto na língua da página: o português, o inglês e o francês lado a lado (no francês, o espaço antes de ! ? : ;
     e por dentro das « » escreve-se normal: o tipografiaFrancesa passa-o a inseparável). */
  const T = (pt, en, fr) => (L.lingua === 'en' ? en : L.lingua === 'fr' ? tipografiaFrancesa(fr) : pt);
  /* As páginas legais em inglês e francês vêm de src/legal/<língua>.mjs, com o mesmo endereço; em português, as daqui. */
  const traduzidas = LEGAIS[L.lingua] ? new Map(LEGAIS[L.lingua](loja, L).map((p) => [p.caminho, p])) : null;
  const legal = (caminho, emPortugues) => (traduzidas ? traduzidas.get(caminho) : emPortugues());
  const pagamentos = online ? [...MEIOS_ONLINE] : [];
  // «MB WAY, Multibanco, cartão, Apple Pay ou Google Pay»
  const meios = meiosDePagamento(L);
  const botao = online ? BOTAO_ENCOMENDA : 'Enviar encomenda';
  const falarNoInstagram = `<div class="heroi__botoes"><a class="botao botao--cheio" href="${mensagemInstagram(loja)}">${coracao(L.t('Fala connosco no Instagram ♡'))}</a></div>`;
  // os portes de uma zona, por extenso: «5,50 €», «gratuito», «sob consulta» (o continente sem portes é a falta que a lei não deixa)
  const portesDe = (z) => (zonaSobConsulta(z) ? (z.id === 'continente' ? porConfirmar('portes para Portugal continental') : T('sob consulta', 'on request', 'sur demande')) : z.portes === 0 ? T('gratuito', 'free', 'gratuit') : euro(z.portes));
  const levantamento = T(`Levantamento em mão em ${esc(ent.concelho)}`, `Collection in person in ${esc(ent.concelho)}`, `Retrait en main propre à ${esc(ent.concelho)}`);
  // «Portugal continental: 3,50 €.» (em francês, o espaço antes dos dois pontos)
  const linhaDePortes = (nome, resto) => T(`${nome}: ${resto}.`, `${nome}: ${resto}.`, `${nome} : ${resto}.`);
  // pela ordem da lista da loja: o levantamento em mão antes dos restantes países
  const ordemDaLista = ['continente', 'ilhas', 'ue', 'mao', 'estrangeiro'];
  const listaDePortes = `<ul>${[...ent.zonas].sort((a, b) => ordemDaLista.indexOf(a.id) - ordemDaLista.indexOf(b.id)).flatMap((z) => [
    `<li>${linhaDePortes(z.id === 'mao' ? levantamento : nomeDaZona(z), portesDe(z))}</li>`,
    ...(z.id === 'continente' && gratis ? [`<li>${linhaDePortes(nomeDaZona(z), T(`portes grátis em compras iguais ou superiores a ${gratis}`, `free shipping on purchases of ${gratis} or more`, `livraison gratuite pour tout achat égal ou supérieur à ${gratis}`))}</li>`] : []),
  ]).join('')}</ul>`;
  /* A lista das perguntas frequentes (o texto da loja de 21 nov 2026): o continente numa linha, com os portes
     grátis, e os restantes países antes do levantamento em mão. */
  const ordemDasPerguntas = ['continente', 'ilhas', 'ue', 'estrangeiro', 'mao'];
  const listaDasPerguntas = `<ul>${[...ent.zonas].sort((a, b) => ordemDasPerguntas.indexOf(a.id) - ordemDasPerguntas.indexOf(b.id)).map((z) => {
    const gratisAqui = z.id === 'continente' && gratis && !zonaSobConsulta(z);
    return `<li>${linhaDePortes(z.id === 'mao' ? levantamento : nomeDaZona(z), `${portesDe(z)}${gratisAqui ? T(` — grátis em compras a partir de ${gratis}`, ` — free on purchases of ${gratis} or more`, ` — gratuit dès ${gratis} d’achat`) : ''}`)}</li>`;
  }).join('')}</ul>`;
  // «Para os Açores e a Madeira, e para os países da União Europeia, …» (o «e» de dentro de uma zona não se mistura)
  const juntar = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')}, e para ${l.at(-1)}` : l.join(''));
  // a zona numa frase: «para os Açores e a Madeira», «para os países da União Europeia», «para os restantes países»
  const comArtigo = (z) => ({ ilhas: 'os Açores e a Madeira', ue: 'os países da União Europeia', estrangeiro: 'os restantes países' })[z.id] || nomeDaZona(z);
  // «Como se faz a encomenda»: em modo «encomenda» o botão é outro e o pagamento combina-se depois
  /* (a revisão de 20 nov 2026) os meios com «ou» no fim; e o pagamento combinado tratado por «você», como o resto dos
     termos. (22 nov 2026) Os emails, tal como o Worker os manda (o texto comum prometia um aviso de recepção logo e, à
     parte, a confirmação com anexos): no modo online sai um só quando o pagamento entra, com o resumo, a desistência e
     a ligação para os termos (no Multibanco vem antes o da referência); no modo «encomenda», o resumo logo e outro
     quando o pagamento entrar. Se o texto comum mudar, a construção pára em vez de deixar a promessa antiga. */
  const AVISO_COMUM = 'Recebe logo um aviso de receção por email e, até ao fim do próprio dia e sempre antes da entrega, a confirmação da encomenda com as condições inteiras em anexo.';
  const EMAILS = online
    ? 'Assim que o pagamento entra, recebe por email a confirmação da encomenda, com o resumo, as condições de desistência e a ligação para os termos e condições.'
    : 'Recebe logo por email o resumo da encomenda, com as condições de desistência e a ligação para os termos e condições, e outro email quando o pagamento entrar.';
  const comoSeFaz = () => {
    const comum = COMO_SE_FAZ_A_ENCOMENDA({ canal: 'site', pagamentos, linguas: ['português'], urlTermos: L.url('/termos/'), prazoConfirmacao: 'ao fim do próprio dia', arquivo: '10 anos' });
    if (!comum.includes(AVISO_COMUM)) throw new Error('legal-comum: a frase dos emails em «Como se faz a encomenda» mudou; rever src/textos.mjs');
    const h = comum
      .replace(`Pode pagar por ${MEIOS_ONLINE.join(', ')}.`, `Pode pagar por ${meios}.`)
      .replace(AVISO_COMUM, EMAILS);
    return online ? h : h.replace(`«${BOTAO_ENCOMENDA}».`, `«${botao}». O pagamento é combinado consigo depois de confirmarmos a encomenda, por MB WAY ou transferência.`);
  };
  const pagamentoHtml = online
    ? `<p>${T('Podes realizar o pagamento diretamente no nosso site, através dos métodos disponíveis no momento da compra.',
      'You can pay directly on our site, using the payment methods available at checkout.',
      'Vous pouvez payer directement sur notre site, avec les moyens de paiement disponibles au moment de l’achat.')}</p>\n<p>${T('Após a confirmação do pagamento, receberás um email com os detalhes da tua encomenda.',
      'Once your payment is confirmed, you’ll receive an email with your order details.',
      'Une fois le paiement confirmé, vous recevrez un email avec le détail de votre commande.')}</p>`
    : `<p>${T(`A encomenda fica feita quando carregas em «${botao}». Depois confirmamos tudo contigo e combinamos o pagamento, por MB WAY ou transferência.`,
      `Your order is placed when you click ‘${L.t(botao)}’. We then confirm everything with you and arrange payment, by MB WAY or bank transfer.`,
      `La commande est passée lorsque vous cliquez sur « ${L.t(botao)} ». Nous confirmons ensuite tout avec vous et convenons du paiement, par MB WAY ou par virement.`)}</p>`;
  return [
    texto('/como-funciona/', L.t('Como funciona'), T('Do pedido à tua porta, em quatro passos.', 'From your order to your door, in four steps.', 'De la commande à votre porte, en quatre étapes.'), `
${cartoes([
  ['saco', T('1. Escolhe o teu favorito', '1. Choose your favourite', '1. Choisissez votre article préféré'),
    T('Explora a nossa coleção de roupa, acessórios e presentes para bebés, crianças e toda a família. Encontra o artigo perfeito para ti ou para ofereceres a alguém especial.',
      'Browse our collection of clothes, accessories and gifts for babies, children and the whole family. Find the perfect piece for yourself or to give to someone special.',
      'Parcourez notre collection de vêtements, d’accessoires et de cadeaux pour les bébés, les enfants et toute la famille. Trouvez l’article parfait pour vous ou à offrir à quelqu’un de spécial.')],
  ['lapis', T('2. Personaliza ao teu gosto', '2. Personalise it your way', '2. Personnalisez à votre goût'),
    T('Nos artigos personalizáveis, escolhe os detalhes disponíveis e acrescenta o nome ou a frase que torna a tua peça única.',
      'On personalisable items, choose the available details and add the name or phrase that makes your piece unique.',
      'Sur les articles personnalisables, choisissez les détails disponibles et ajoutez le prénom ou la phrase qui rend votre pièce unique.')],
  ['cartao', T('3. Finaliza a tua encomenda', '3. Place your order', '3. Finalisez votre commande'), online
    ? T('Adiciona os teus artigos ao carrinho, confirma os dados e realiza o pagamento diretamente no nosso site, de forma simples e segura.',
      'Add your items to the cart, confirm your details and pay directly on our site, simply and securely.',
      'Ajoutez vos articles au panier, confirmez vos coordonnées et payez directement sur notre site, simplement et en toute sécurité.')
    : T(`Adiciona os teus artigos ao carrinho, confirma os dados e carrega em «${botao}». Depois combinamos contigo o pagamento.`,
      `Add your items to the cart, confirm your details and click ‘${L.t(botao)}’. We’ll then arrange payment with you.`,
      `Ajoutez vos articles au panier, confirmez vos coordonnées et cliquez sur « ${L.t(botao)} ». Nous convenons ensuite du paiement avec vous.`)],
  ['carrinha', T('4. Recebe com carinho', '4. Receive it with love', '4. Recevez-la avec amour'),
    T('Preparamos cada encomenda com todo o cuidado e carinho. Assim que estiver pronta, segue viagem até ti!',
      'We prepare every order with great care and love. As soon as it’s ready, it’s on its way to you!',
      'Nous préparons chaque commande avec le plus grand soin et beaucoup d’amour. Dès qu’elle est prête, elle part vers vous !')],
])}
<h2>${T('Pagamento', 'Payment', 'Paiement')}</h2>
${pagamentoHtml}
<h2>${coracao(T('Precisas da tua encomenda para uma data especial? ♡', 'Need your order for a special date? ♡', 'Vous avez besoin de votre commande pour une date spéciale ? ♡'))}</h2>
<p>${T('Um nascimento, batizado, aniversário ou outra ocasião especial?', 'A birth, a christening, a birthday or another special occasion?', 'Une naissance, un baptême, un anniversaire ou une autre occasion spéciale ?')}</p>
<p>${T(`Os nossos artigos personalizados são preparados especialmente para ti, com todo o cuidado e carinho. Por isso, o prazo habitual de produção é de ${producao}, mais o tempo do envio.`,
    `Our personalised items are made especially for you, with great care and love. That’s why the usual production time is ${producao}, plus delivery time.`,
    `Nos articles personnalisés sont préparés spécialement pour vous, avec le plus grand soin et beaucoup d’amour. C’est pourquoi le délai de fabrication habituel est de ${producao}, plus le temps de livraison.`)}</p>
<p>${T('Recomendamos que faças a tua encomenda com a maior antecedência possível, especialmente se tiveres uma data importante a cumprir.',
    'We recommend placing your order as early as possible, especially if you have an important date to meet.',
    'Nous vous conseillons de passer commande le plus tôt possible, surtout si vous avez une date importante à respecter.')}</p>
<h2>${coracao(T('Não encontraste o que procuravas? ♡', 'Didn’t find what you were looking for? ♡', 'Vous n’avez pas trouvé ce que vous cherchiez ? ♡'))}</h2>
<p>${T('Na Franja Kids, adoramos dar vida às tuas ideias!', 'At Franja Kids, we love bringing your ideas to life!', 'Chez Franja Kids, nous adorons donner vie à vos idées !')}</p>
<p>${T('Se procuras uma personalização diferente das que encontras no nosso site, tens uma ideia especial em mente ou precisas de confirmar se conseguimos entregar a tua encomenda a tempo de uma ocasião importante, estamos aqui para ajudar!',
    'If you’re looking for a different personalisation from the ones on our site, have a special idea in mind or need to check whether we can deliver your order in time for an important occasion, we’re here to help!',
    'Si vous cherchez une personnalisation différente de celles de notre site, si vous avez une idée particulière en tête ou si vous voulez vérifier que nous pouvons livrer votre commande à temps pour une occasion importante, nous sommes là pour vous aider !')}</p>
<p>${coracao(T('Fala connosco através do Instagram. Teremos todo o gosto em conhecer a tua ideia, esclarecer as tuas dúvidas e ajudar-te a criar algo verdadeiramente especial. ♡',
    'Talk to us on Instagram. We’ll be delighted to hear your idea, answer your questions and help you create something truly special. ♡',
    'Écrivez-nous sur Instagram. Nous serons ravis de découvrir votre idée, de répondre à vos questions et de vous aider à créer quelque chose de vraiment spécial. ♡'))}</p>
${falarNoInstagram}`,
    T('Como se encomenda na Franja Kids: escolher o artigo, personalizar com o nome ou a frase, finalizar a encomenda e receber em casa.',
      'How to order from Franja Kids: choose the item, personalise it with a name or phrase, place your order and receive it at home.',
      'Comment commander chez Franja Kids : choisir l’article, le personnaliser avec un prénom ou une phrase, finaliser la commande et la recevoir chez vous.')),

    texto('/como-personalizar/', L.t('Como personalizar'), T('O nome, a frase e os detalhes que tornam a tua peça única.', 'The name, the phrase and the details that make your piece unique.', 'Le prénom, la phrase et les détails qui rendent votre pièce unique.'), `
${cartoes([
  ['saco', T('1. Escolhe o artigo', '1. Choose the item', '1. Choisissez l’article'),
    T('Na página de cada artigo personalizável, escolhe o tamanho, a cor e as opções disponíveis.',
      'On the page of each personalisable item, choose the size, the colour and the available options.',
      'Sur la page de chaque article personnalisable, choisissez la taille, la couleur et les options disponibles.')],
  ['lapis', T('2. Escreve o nome ou a frase', '2. Write the name or phrase', '2. Écrivez le prénom ou la phrase'),
    T('Escreve exatamente como queres que fique, com as maiúsculas e os acentos. Por baixo do campo vês quantos caracteres ainda podes usar.',
      'Write it exactly as you want it to appear, with capital letters and accents. Below the field you can see how many characters you have left.',
      'Écrivez-le exactement comme vous voulez qu’il apparaisse, avec les majuscules et les accents. Sous le champ, vous voyez combien de caractères il vous reste.')],
  ['olho', T('3. Confere', '3. Check', '3. Vérifiez'),
    T('Fazemos a peça exatamente como escreves. Vê bem o nome, a frase, o tamanho e a cor antes de encomendar.',
      'We make the piece exactly as you write it. Check the name, the phrase, the size and the colour carefully before ordering.',
      'Nous réalisons la pièce exactement comme vous l’écrivez. Vérifiez bien le prénom, la phrase, la taille et la couleur avant de commander.')],
  ['coracao', T('4. Feito para ti', '4. Made for you', '4. Fait pour vous'),
    T(`Cada peça personalizada leva ${producao} a ficar pronta.`, `Each personalised piece takes ${producao} to be ready.`, `Chaque pièce personnalisée demande ${producao} pour être prête.`)],
])}
<h2>${T('Personalização opcional', 'Optional personalisation', 'Personnalisation facultative')}</h2>
<p>${T('Em alguns artigos, o nome é opcional: marca a caixa para o acrescentar, e o acréscimo aparece logo no preço.',
    'On some items, the name is optional: tick the box to add it, and the extra cost shows straight away in the price.',
    'Sur certains articles, le prénom est facultatif : cochez la case pour l’ajouter, et le supplément apparaît aussitôt dans le prix.')}</p>
<h2>${L.t('Trocas e devoluções')}</h2>
<p>${T('Os artigos personalizados são feitos só para ti, por isso não têm troca nem devolução por desistência.',
    'Personalised items are made just for you, so they cannot be exchanged or returned if you change your mind.',
    'Les articles personnalisés sont faits rien que pour vous : ils ne peuvent donc être ni échangés ni retournés en cas de rétractation.')} <a href="${L.url('/trocas-e-devolucoes/')}">${L.t('Trocas e devoluções')}</a></p>
<h2>${coracao(T('Tens outra ideia? ♡', 'Have another idea? ♡', 'Vous avez une autre idée ? ♡'))}</h2>
<p>${T('Se procuras uma personalização diferente das que encontras no site, fala connosco no Instagram: combinamos contigo e mandamos-te a pré-visualização antes de produzir.',
    'If you’re looking for a different personalisation from the ones on the site, talk to us on Instagram: we’ll agree the details with you and send you a preview before production.',
    'Si vous cherchez une personnalisation différente de celles du site, écrivez-nous sur Instagram : nous en convenons avec vous et vous envoyons un aperçu avant la fabrication.')}</p>
${falarNoInstagram}`,
    T('Como personalizar na Franja Kids: escolher o artigo, escrever o nome ou a frase e conferir tudo antes de encomendar.',
      'How to personalise at Franja Kids: choose the item, write the name or phrase and check everything before ordering.',
      'Comment personnaliser chez Franja Kids : choisir l’article, écrire le prénom ou la phrase et tout vérifier avant de commander.')),

    texto('/envios/', L.t('Envios e prazos'), T('Na Franja Kids, cada encomenda é preparada com todo o cuidado e carinho, para que chegue até ti da melhor forma possível. ♡',
      'At Franja Kids, every order is prepared with great care and love, so that it reaches you in the best possible way. ♡',
      'Chez Franja Kids, chaque commande est préparée avec le plus grand soin et beaucoup d’amour, pour qu’elle vous parvienne dans les meilleures conditions. ♡'), `
${cartoes([
  ['relogio', T('Produção e preparação', 'Production and preparation', 'Fabrication et préparation'),
    T(`Os artigos personalizados têm um prazo habitual de produção de ${producao}. Os artigos não personalizados são preparados para envio em ${preparacao}.`,
      `Personalised items usually take ${producao} to make. Items without personalisation are prepared for dispatch in ${preparacao}.`,
      `Les articles personnalisés ont un délai de fabrication habituel de ${producao}. Les articles non personnalisés sont préparés pour l’expédition sous ${preparacao}.`)],
  ['carrinha', T('Portugal Continental', 'Mainland Portugal', 'Portugal continental'),
    T(`Enviamos através dos CTT, em correio registado. Após a expedição, a entrega demora habitualmente até ${prazoContinente}.`,
      `We ship with CTT, by registered post. After dispatch, delivery usually takes up to ${prazoContinente}.`,
      `Nous expédions avec CTT, en courrier recommandé. Après l’expédition, la livraison prend habituellement jusqu’à ${prazoContinente}.`)],
  ...(mao ? [['local', levantamento,
    T('Seleciona esta opção ao finalizar a compra e não pagues portes! Quando a tua encomenda estiver pronta, contactamos-te pelo WhatsApp para combinar o levantamento.',
      'Select this option at checkout and pay no delivery costs! When your order is ready, we’ll contact you on WhatsApp to arrange collection.',
      'Choisissez cette option en finalisant votre achat et ne payez pas de frais de port ! Quand votre commande sera prête, nous vous contacterons par WhatsApp pour convenir du retrait.')]] : []),
  ['presente', T('Açores, Madeira e estrangeiro', 'Azores, Madeira and abroad', 'Açores, Madère et étranger'),
    T('Enviamos para as ilhas e para vários destinos internacionais. Os prazos de entrega variam consoante o destino.',
      'We ship to the islands and to various international destinations. Delivery times vary by destination.',
      'Nous expédions vers les îles et vers diverses destinations internationales. Les délais de livraison varient selon la destination.')],
])}
<p>${T('Os prazos de transporte acrescem aos prazos de produção ou preparação. A página de cada artigo diz o prazo dele.',
    'Transport times are added to production or preparation times. Each item’s page shows its lead time.',
    'Les délais de transport s’ajoutent aux délais de fabrication ou de préparation. La page de chaque article indique son délai.')}</p>
<h2>${T('Portes de envio', 'Shipping costs', 'Frais de port')}</h2>
${listaDePortes}
<p>${T('Os portes de envio são apresentados antes de finalizares a tua encomenda.', 'Shipping costs are shown before you complete your order.', 'Les frais de port sont indiqués avant que vous finalisiez votre commande.')}</p>
<h2>${coracao(T('Envios para o resto do mundo ♡', 'Shipping to the rest of the world ♡', 'Livraison dans le reste du monde ♡'))}</h2>
<p>${T('Gostavas de receber uma encomenda da Franja Kids fora da União Europeia?', 'Would you like to receive a Franja Kids order outside the European Union?', 'Vous aimeriez recevoir une commande Franja Kids en dehors de l’Union européenne ?')}</p>
<p>${T('Fala connosco através do Instagram! Teremos todo o gosto em verificar as possibilidades de envio, os portes e os prazos de entrega para o teu país.',
    'Talk to us on Instagram! We’ll be happy to check the shipping options, costs and delivery times for your country.',
    'Écrivez-nous sur Instagram ! Nous vérifierons avec plaisir les possibilités d’envoi, les frais de port et les délais de livraison pour votre pays.')}</p>
<p>${T('Tem em atenção que os envios internacionais podem estar sujeitos a taxas alfandegárias ou impostos adicionais, conforme as regras do país de destino.',
    'Please note that international shipments may be subject to customs duties or additional taxes, depending on the rules of the destination country.',
    'Notez que les envois internationaux peuvent être soumis à des droits de douane ou à des taxes supplémentaires, selon les règles du pays de destination.')}</p>
${falarNoInstagram}`,
    T(`Prazos de produção e de envio, portes por CTT para Portugal, ilhas e União Europeia${mao ? `, e levantamento em mão em ${ent.concelho}` : ''}.`,
      `Production and shipping times, and CTT shipping costs to Portugal, the islands and the European Union${mao ? `, plus collection in person in ${ent.concelho}` : ''}.`,
      `Délais de fabrication et d’expédition, frais de port CTT vers le Portugal, les îles et l’Union européenne${mao ? `, et retrait en main propre à ${ent.concelho}` : ''}.`), { indexar: false }),

    legal('/trocas-e-devolucoes/', () => texto('/trocas-e-devolucoes/', 'Trocas e devoluções', 'O que pode devolver, como, e o que fazer se alguma coisa chegar mal.', `
<h2>Artigos sem personalização</h2>
<p>${LIVRE_RESOLUCAO}</p>
<h2>Artigos personalizados</h2>
<p>${SEM_LIVRE_RESOLUCAO_PERSONALIZADO}</p>
<p>Por isso, confirme bem o nome, a frase, o tamanho e a cor antes de encomendar: fazemos a peça exatamente como a escreve.</p>
<h2>Se chegar com defeito ou diferente do que pediu</h2>
<p>Diga-nos logo, com uma fotografia, e resolvemos. ${textoGarantia()}</p>
<h2>Como pedir</h2>
<p>Por email para ${ligacaoEmail(e)} ou por <a href="${mensagemInstagram(loja)}">mensagem no Instagram</a>. Também pode usar este formulário:</p>
<pre>${esc(e.nome && e.morada && e.email ? formularioLivreResolucao({ nome: e.nome.trim(), morada: e.morada.trim(), email: e.email.trim() }) : FORMULARIO_LIVRE_RESOLUCAO)}</pre>`,
    'Trocas e devoluções na Franja Kids: 14 dias nos artigos sem personalização; os personalizados não têm livre resolução.', { indexar: false })),

    /* O texto da loja (o Samuel, 21 nov 2026), com os prazos, os portes e o nome do levantamento lidos dos dados:
       o painel muda-os num sítio só. O pagamento só fala das opções do checkout quando o site recebe pagamentos. */
    texto('/perguntas-frequentes/', L.t('Perguntas frequentes'), T('Encontra aqui as respostas às dúvidas mais comuns sobre encomendas, personalizações, pagamentos e envios. Se precisares de ajuda, estamos sempre por perto! ♡',
      'Here you’ll find answers to the most common questions about orders, personalisation, payments and shipping. If you need help, we’re always close by! ♡',
      'Vous trouverez ici les réponses aux questions les plus fréquentes sur les commandes, les personnalisations, les paiements et les livraisons. Si vous avez besoin d’aide, nous sommes toujours là ! ♡'), `
<h2>${T('Quanto tempo demora a minha encomenda?', 'How long will my order take?', 'Combien de temps prend ma commande ?')}</h2>
<p>${T('Cada peça é preparada com todo o carinho e atenção aos detalhes.', 'Each piece is prepared with love and attention to detail.', 'Chaque pièce est préparée avec beaucoup d’amour et d’attention aux détails.')}</p>
<ul>
  <li>${T(`Artigos personalizados: o prazo de preparação é, geralmente, de ${producao}.`, `Personalised items: the preparation time is usually ${producao}.`, `Articles personnalisés : le délai de préparation est généralement de ${producao}.`)}</li>
  <li>${T(`Artigos sem personalização: o prazo de preparação é de ${preparacao}.`, `Items without personalisation: the preparation time is ${preparacao}.`, `Articles sans personnalisation : le délai de préparation est de ${preparacao}.`)}</li>
</ul>
<p>${T(`Após o envio, a entrega em Portugal continental demora habitualmente até ${prazoContinente}.`, `After dispatch, delivery in mainland Portugal usually takes up to ${prazoContinente}.`, `Après l’expédition, la livraison au Portugal continental prend habituellement jusqu’à ${prazoContinente}.`)}</p>
<p>${T('Os prazos de preparação e transporte são distintos e podem variar. A página de cada artigo diz o prazo dele.',
    'Preparation and transport times are separate and may vary. Each item’s page shows its lead time.',
    'Les délais de préparation et de transport sont distincts et peuvent varier. La page de chaque article indique son délai.')}</p>
<h2>${T('Quanto custam os portes de envio?', 'How much does shipping cost?', 'Combien coûtent les frais de port ?')}</h2>
${listaDasPerguntas}
<p>${T('Podes consultar todas as informações em', 'You can find all the details in', 'Vous trouverez toutes les informations dans')} <a href="${L.url('/envios/')}">${L.t('Envios e prazos')}</a>.</p>
${mao ? `<h2>${T('Posso levantar a minha encomenda em mão?', 'Can I collect my order in person?', 'Puis-je retirer ma commande en main propre ?')}</h2>
<p>${coracao(T('Claro que sim! ♡', 'Of course! ♡', 'Bien sûr ! ♡'))}</p>
<p>${T(`Podes levantar a tua encomenda gratuitamente em ${esc(ent.concelho)}. Basta selecionares a opção «${nomeDaZona(mao)}» ao finalizar a compra.`,
    `You can collect your order free of charge in ${esc(ent.concelho)}. Just select the ‘${nomeDaZona(mao)}’ option at checkout.`,
    `Vous pouvez retirer votre commande gratuitement à ${esc(ent.concelho)}. Il suffit de choisir l’option « ${nomeDaZona(mao)} » en finalisant votre achat.`)}</p>
<p>${T('Assim que estiver pronta, entraremos em contacto contigo para combinar a entrega.', 'As soon as it’s ready, we’ll get in touch with you to arrange the handover.', 'Dès qu’elle sera prête, nous vous contacterons pour convenir de la remise.')}</p>` : ''}
<h2>${T('Fazem envios internacionais?', 'Do you ship internationally?', 'Livrez-vous à l’international ?')}</h2>
${comPortes.some((z) => z.id === 'ue') ? `<p>${coracao(T('Sim! A Franja Kids também chega além-fronteiras. ♡', 'Yes! Franja Kids also reaches beyond borders. ♡', 'Oui ! Franja Kids franchit aussi les frontières. ♡'))}</p>
<p>${zona('ue').portes === 0
    ? T('Enviamos para países da União Europeia, sem portes.', 'We ship to European Union countries, with free shipping.', 'Nous livrons les pays de l’Union européenne, sans frais de port.')
    : T(`Enviamos para países da União Europeia, com portes de ${euro(zona('ue').portes)}.`, `We ship to European Union countries, with a shipping cost of ${euro(zona('ue').portes)}.`, `Nous livrons les pays de l’Union européenne, avec des frais de port de ${euro(zona('ue').portes)}.`)}</p>
<p>${T('Para outros destinos, fala connosco antes de encomendares para confirmarmos a disponibilidade, os custos e os prazos de envio.',
    'For other destinations, talk to us before ordering so we can confirm availability, costs and delivery times.',
    'Pour les autres destinations, écrivez-nous avant de commander afin que nous confirmions la disponibilité, les frais et les délais de livraison.')}</p>` : `<p>${T('Fala connosco antes de encomendares para confirmarmos a disponibilidade, os custos e os prazos de envio.',
    'Talk to us before ordering so we can confirm availability, costs and delivery times.',
    'Écrivez-nous avant de commander afin que nous confirmions la disponibilité, les frais et les délais de livraison.')}</p>`}
<h2>${T('Como posso pagar a minha encomenda?', 'How can I pay for my order?', 'Comment puis-je payer ma commande ?')}</h2>
${online ? `<p>${T(`Podes pagar por ${meios}, no fim da encomenda. O pagamento é feito pela Stripe, de forma simples e segura.`,
    `You can pay by ${meios}, at the end of your order. Payment is handled by Stripe, simply and securely.`,
    `Vous pouvez payer par ${meios}, à la fin de votre commande. Le paiement est assuré par Stripe, simplement et en toute sécurité.`)}</p>` : `<p>${T('Depois de confirmarmos a encomenda, combinamos contigo o pagamento, por MB WAY ou transferência.',
    'Once we’ve confirmed your order, we’ll arrange payment with you, by MB WAY or bank transfer.',
    'Une fois votre commande confirmée, nous convenons du paiement avec vous, par MB WAY ou par virement.')}</p>`}
<h2>${T('Posso trocar ou devolver um artigo?', 'Can I exchange or return an item?', 'Puis-je échanger ou retourner un article ?')}</h2>
<p>${T('Queremos que fiques feliz com a tua encomenda!', 'We want you to be happy with your order!', 'Nous voulons que votre commande vous fasse plaisir !')}</p>
<p>${T('Nos artigos não personalizados, podes exercer o direito de livre resolução no prazo legal de 14 dias após a receção, nas condições previstas na nossa política de devoluções.',
    'For items without personalisation, you can exercise the right of withdrawal within the legal period of 14 days after delivery, under the conditions set out in our returns policy.',
    'Pour les articles non personnalisés, vous pouvez exercer votre droit de rétractation dans le délai légal de 14 jours après réception, dans les conditions prévues par notre politique de retours.')}</p>
<p>${T('Os artigos feitos de acordo com as tuas especificações ou claramente personalizados estão, em regra, excluídos desse direito.',
    'Items made to your specifications or clearly personalised are, as a rule, excluded from this right.',
    'Les articles confectionnés selon vos spécifications ou nettement personnalisés sont, en règle générale, exclus de ce droit.')}</p>
<p>${T('Se receberes um artigo com defeito ou diferente do encomendado, entra em contacto connosco para resolvermos a situação, respeitando os teus direitos legais.',
    'If you receive an item that is faulty or different from what you ordered, get in touch with us so we can put it right, respecting your legal rights.',
    'Si vous recevez un article défectueux ou différent de celui commandé, contactez-nous pour que nous réglions la situation, dans le respect de vos droits légaux.')}</p>
<p>${T('Consulta a página', 'See the', 'Consultez la page')} <a href="${L.url('/trocas-e-devolucoes/')}">${L.t('Trocas e devoluções')}</a> ${T('para mais informações.', 'page for more information.', 'pour en savoir plus.')}</p>
<h2>${T('Como indico o nome ou a personalização que pretendo?', 'How do I tell you the name or personalisation I want?', 'Comment indiquer le prénom ou la personnalisation souhaités ?')}</h2>
<p>${T('Nos artigos personalizáveis, encontrarás um campo para indicares o nome, a frase ou os detalhes pretendidos.',
    'On personalisable items, you’ll find a field to enter the name, phrase or details you want.',
    'Sur les articles personnalisables, vous trouverez un champ pour indiquer le prénom, la phrase ou les détails souhaités.')}</p>
<p>${T('Confirma sempre a escrita antes de finalizares a encomenda, pois cada peça será preparada de acordo com as informações fornecidas.',
    'Always check the spelling before placing your order, as each piece will be made according to the information you provide.',
    'Vérifiez toujours l’orthographe avant de finaliser la commande, car chaque pièce sera préparée selon les informations fournies.')}</p>
<h2>${T('Posso alterar a minha encomenda depois de a realizar?', 'Can I change my order after placing it?', 'Puis-je modifier ma commande après l’avoir passée ?')}</h2>
<p>${T('Se precisares de alterar algum detalhe, entra em contacto connosco o mais rapidamente possível.', 'If you need to change a detail, get in touch with us as soon as possible.', 'Si vous devez modifier un détail, contactez-nous le plus rapidement possible.')}</p>
<p>${T('Se a personalização ainda não tiver sido iniciada, faremos o possível para ajudar.', 'If the personalisation hasn’t been started yet, we’ll do our best to help.', 'Si la personnalisation n’a pas encore commencé, nous ferons notre possible pour vous aider.')}</p>
<h2>${T('Como sei qual o tamanho mais indicado?', 'How do I know which size is best?', 'Comment savoir quelle taille choisir ?')}</h2>
<p>${T('Sempre que disponível, consulta as informações de tamanho na página do artigo.', 'Whenever available, check the size information on the item’s page.', 'Lorsqu’elles sont disponibles, consultez les informations de taille sur la page de l’article.')}</p>
<p>${T('Se tiveres dúvidas, fala connosco! Teremos todo o gosto em ajudar-te a escolher o tamanho mais adequado.',
    'If you’re unsure, talk to us! We’ll be happy to help you choose the most suitable size.',
    'En cas de doute, écrivez-nous ! Nous serons ravis de vous aider à choisir la taille la plus adaptée.')}</p>
<h2>${T('Preciso da encomenda para uma data especial. Chega a tempo?', 'I need my order for a special date. Will it arrive in time?', 'J’ai besoin de ma commande pour une date spéciale. Arrivera-t-elle à temps ?')}</h2>
<p>${T('Se tens uma data especial em mente, recomendamos que faças a encomenda com antecedência.', 'If you have a special date in mind, we recommend ordering in advance.', 'Si vous avez une date spéciale en tête, nous vous conseillons de commander à l’avance.')}</p>
<p>${T('Podes indicar a data pretendida nas notas da encomenda ou falar connosco antes de comprar.', 'You can give the date you need in the order notes or talk to us before buying.', 'Vous pouvez indiquer la date souhaitée dans les remarques de la commande ou nous écrire avant d’acheter.')}</p>
<p>${T('Faremos o possível para ajudar, mas a entrega numa data específica só fica garantida quando expressamente confirmada.',
    'We’ll do our best to help, but delivery on a specific date is only guaranteed when expressly confirmed.',
    'Nous ferons notre possible pour vous aider, mais la livraison à une date précise n’est garantie que si elle est expressément confirmée.')}</p>
<h2>${T('Fazem personalizações que não estão no site?', 'Do you make personalisations that aren’t on the site?', 'Faites-vous des personnalisations qui ne sont pas sur le site ?')}</h2>
<p>${coracao(T('Adoramos dar vida a ideias especiais! ♡', 'We love bringing special ideas to life! ♡', 'Nous adorons donner vie à des idées spéciales ! ♡'))}</p>
<p>${T('Se tens uma frase, um nome ou uma ideia diferente daquilo que encontras na nossa loja, fala connosco.', 'If you have a phrase, a name or an idea that’s different from what you find in our shop, talk to us.', 'Si vous avez une phrase, un prénom ou une idée différente de ce que vous trouvez dans notre boutique, écrivez-nous.')}</p>
<p>${T('Vamos adorar conhecer a tua ideia e verificar se conseguimos torná-la realidade!', 'We’ll love hearing your idea and seeing whether we can make it happen!', 'Nous serons ravis de découvrir votre idée et de voir si nous pouvons la concrétiser !')}</p>
<h2>${T('Não encontraste a resposta que procuravas?', 'Didn’t find the answer you were looking for?', 'Vous n’avez pas trouvé la réponse que vous cherchiez ?')}</h2>
<p>${coracao(T(`Estamos à distância de uma mensagem. Entra em contacto connosco através do Instagram ou dos nossos <a href="${L.url('/contactos/')}">canais de atendimento</a>. ♡`,
    `We’re just a message away. Get in touch with us on Instagram or through our <a href="${L.url('/contactos/')}">contact channels</a>. ♡`,
    `Nous sommes à un message de vous. Contactez-nous sur Instagram ou par nos <a href="${L.url('/contactos/')}">moyens de contact</a>. ♡`))}</p>
${falarNoInstagram}`,
    T('Perguntas frequentes da Franja Kids: prazos, portes, levantamento em mão, envios para o estrangeiro, pagamento, trocas e personalização.',
      'Franja Kids FAQ: lead times, shipping costs, collection in person, shipping abroad, payment, exchanges and personalisation.',
      'Questions fréquentes de Franja Kids : délais, frais de port, retrait en main propre, envois à l’étranger, paiement, échanges et personnalisation.')),

    /* O texto da loja (o Samuel, 21 nov 2026), por «tu» como o resto do site. O email e o WhatsApp vêm dos dados
       da loja (o painel muda-os); o nome, o NIF e a morada ficam nas Informações legais, ligadas no rodapé. */
    texto('/contactos/', L.t('Contactos'), T('Estamos aqui para ajudar! ♡', 'We’re here to help! ♡', 'Nous sommes là pour vous aider ! ♡'), `
<p>${T('Tens alguma dúvida sobre os nossos artigos, personalizações ou encomendas? Entra em contacto connosco. Teremos todo o gosto em ajudar!',
    'Do you have a question about our items, personalisation or orders? Get in touch with us. We’ll be happy to help!',
    'Vous avez une question sur nos articles, nos personnalisations ou vos commandes ? Contactez-nous. Nous serons ravis de vous aider !')}</p>
${cartoes([
  ['email', 'Email', ligacaoEmail(e)],
  ...(ligacaoWhatsapp(e.telefone) ? [['whatsapp', 'WhatsApp', `<a href="${ligacaoWhatsapp(e.telefone)}">${esc(e.telefone)}</a>`]] : []),
  ['instagram', 'Instagram', `<a href="${mensagemInstagram(loja)}">@${esc(loja.instagram)}</a>`],
], 'cartoes-ajuda--lista')}
<p>${T('Respondemos a todas as mensagens com a maior brevidade possível.', 'We reply to every message as quickly as we can.', 'Nous répondons à tous les messages dans les meilleurs délais.')}</p>
<p class="contactos__fecho">${coracao(T('Franja Kids — Feito com amor, pensado para os mais pequenos. ♡', 'Franja Kids — Made with love, designed for little ones. ♡', 'Franja Kids — Fait avec amour, pensé pour les plus petits. ♡'))}</p>`,
    T('Os contactos da Franja Kids: email, WhatsApp e Instagram, para dúvidas sobre os artigos, as personalizações e as encomendas.',
      'How to contact Franja Kids: email, WhatsApp and Instagram, for questions about our items, personalisation and orders.',
      'Les coordonnées de Franja Kids : email, WhatsApp et Instagram, pour vos questions sur nos articles, les personnalisations et les commandes.')),

    legal('/informacoes-legais/', () => texto('/informacoes-legais/', 'Informações legais', 'Quem é a Franja Kids, para efeitos legais.', `
<dl class="dados-legais">
  <dt>Nome comercial</dt><dd>${esc(loja.nome)}</dd>
  <dt>Titular da atividade</dt><dd>${valor(e.nome, 'nome do titular')}</dd>
  <dt>NIF</dt><dd>${valor(e.nif, 'NIF')}</dd>
  <dt>Morada</dt><dd>${moradaJunta(valor(e.morada, 'morada'))}</dd>
  <dt>Email</dt><dd>${ligacaoEmail(e)}</dd>
  ${e.telefone ? `<dt>Telefone</dt><dd>${telefone(e.telefone)}</dd>` : ''}
</dl>`,
    'As informações legais da Franja Kids: o titular da atividade, o NIF, a morada e os contactos.', { indexar: false })),

    /* §4 (1 dez 2026): a frase da pré-visualização quando se escolhe a frase em francês ou em inglês (o desenho das
       línguas, §4) — essa peça é feita segundo as especificações do cliente, como um nome escrito. */
    legal('/termos/', () => texto('/termos/', 'Termos e condições', 'As condições das compras na loja online da Franja Kids.', `
<h2>1. Quem vende</h2>
${identificacao(e)}
<h2>2. Como se faz a encomenda</h2>
${comoSeFaz()}
<h2>3. Preços e pagamento</h2>
<p>Os preços incluem IVA. Os portes aparecem antes da encomenda${gratis ? ` e são grátis em Portugal continental a partir de ${gratis} em artigos` : ''}. ${online ? `Paga-se por ${meios}, através da Stripe, no fim da encomenda. Com Multibanco, a encomenda só avança depois de a referência ser paga, e fica sem efeito se não for paga dentro do prazo indicado.` : 'Depois de confirmarmos a encomenda, combinamos o pagamento por MB WAY ou transferência; só produzimos depois de recebido.'}</p>
<h2>4. Personalização</h2>
<p>O texto é usado exatamente como foi escrito na encomenda, com as opções escolhidas. Quando escolhe a frase em francês ou em inglês, fazemos a versão traduzida e enviamos-lhe a pré-visualização, pelo WhatsApp ou pelo Instagram, antes de produzir. Nos pedidos à medida, combinados por mensagem, enviamos a pré-visualização antes de produzir e só produzimos depois da sua aprovação.</p>
<h2>5. Prazos e entrega</h2>
<p>As peças personalizadas, e as estampadas ou bordadas por encomenda, levam cerca de ${producao} a fazer; os outros artigos são preparados para envio em ${preparacao}. A página de cada artigo diz o prazo dele, e os prazos de transporte acrescem a estes. Em Portugal continental, o envio por correio registado CTT chega habitualmente em até ${prazoContinente} depois de enviado.${comPortes.length ? ` Para ${juntar(comPortes.map(comArtigo))}, o prazo varia consoante o destino.` : ''}${sobConsulta.length ? ` Para ${juntar(sobConsulta.map(comArtigo))}, os portes e o prazo são sob consulta, e a encomenda não se faz no site.` : ''}${mao ? ` ${nomeDaZona(mao)}: sem custo; quando a encomenda estiver pronta, combinamos o levantamento pelo WhatsApp.` : ''}</p>
<h2>6. Direito de livre resolução</h2>
<p>${LIVRE_RESOLUCAO}</p>
<p>${SEM_LIVRE_RESOLUCAO_PERSONALIZADO}</p>
<h2>7. Garantia</h2>
<p>${textoGarantia()}</p>
<h2>8. Litígios e reclamações</h2>
${ralHtml({ ambito: 'local', concelhos: [ent.concelho] })}
<p>Pode também usar o <a href="https://www.livroreclamacoes.pt/inicio" rel="noopener">Livro de Reclamações Eletrónico</a>.</p>`,
    'Termos e condições da loja online da Franja Kids.', { indexar: false })),

    legal('/privacidade/', () => texto('/privacidade/', 'Política de privacidade', 'Que dados pedimos, para quê, e os seus direitos.', `
<h2>Quem trata os dados</h2>
${identificacao(e)}
<h2>Que dados e para quê</h2>
<ul>
  <li><strong>Encomendas:</strong> nome, email, telemóvel, NIF (se o der), morada e o texto da personalização, para fazer, enviar e faturar a encomenda (execução do contrato e obrigações fiscais).${mao ? ' No levantamento em mão, o telemóvel serve também para combinarmos o levantamento pelo WhatsApp.' : ''} Guardamos as encomendas 10 anos, como a lei fiscal obriga; o texto da personalização apaga-se no fim da garantia.</li>
  <li><strong>Avisos de stock:</strong> o email que deixa na página de um artigo esgotado, para o avisarmos uma vez quando voltar (a seu pedido). Apagamo-lo depois do aviso, ou ao fim de 6 meses.</li>
  <li><strong>Mensagens:</strong> o que nos escreve por mensagem ou email, para responder (12 meses).</li>
  <li><strong>Carrinho:</strong> fica guardado só no seu browser (armazenamento local), para não o perder entre páginas.${online ? ' Enquanto paga na página da Stripe, os dados do finalizar ficam também só neste separador do browser, para voltarem aos campos se voltar atrás; saem quando a encomenda fica feita ou o separador se fecha.' : ''} Não usamos cookies nem estatísticas.</li>
</ul>
<h2>A quem os damos</h2>
${destinatariosHtml(destinatarios, { formato: 'lista' })
  /* A Cloudflare aloja o site e o DNS desde 10 nov 2026 (antes, o GitHub Pages), guarda as encomendas e os avisos de
     stock (o Worker franjakids-encomendas) e manda os emails delas (Email Sending; a Resend não se usa): estas
     finalidades a legal-comum ainda não tem. O testar.mjs confere que entram, e que não fica o GitHub nem a Resend. */
  .replace('DNS do domínio.', 'DNS do domínio; guardar as encomendas feitas no site e os avisos de stock, e passá-los para nós; envio dos emails das encomendas e dos avisos.')
  /* A caixa geral@ (22 nov 2026) é do Hostinger Mail: as caixas ficam em centros de dados em França e na Alemanha
     (a página «Where are Hostinger servers located», 22 nov 2026), sem transferência para fora da UE. A legal-comum
     deixa «Por confirmar» porque o centro de dados do alojamento depende do plano; o do correio não. */
  .replace('(Chipre (UE); o centro de dados depende do plano) — caixa de correio (Hostinger Email): os emails que nos envia e as respostas. Por confirmar.', '(Chipre, UE) — caixa de correio (Hostinger Email): os emails que nos envia, as respostas e os avisos das encomendas. Sem transferência: as caixas ficam em centros de dados em França e na Alemanha.')}
<h2>Os seus direitos</h2>
${direitosHtml({ email: e.email || porConfirmar('email') })}`,
    'Política de privacidade da Franja Kids.', { indexar: false })),
  ];
}
