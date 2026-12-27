// As páginas legais em francês («vous»): os termos, a privacidade, as trocas e devoluções e as informações legais. São o
// texto português de src/textos.mjs e da legal-comum, traduzido, com os mesmos dados da loja e as mesmas condições
// (src/legal/dados.mjs). Se as línguas divergirem, vale a mais favorável a quem compra (a nota no início
// de cada página; DL 446/85, art. 11.º, n.º 2).
//
// QUANDO O PORTUGUÊS MUDA (o textos.mjs, ou uma legal-comum nova), a guarda dos legais (scripts/testar.mjs) pára:
// rever esta página e a inglesa (en.mjs) e atualizar src/legal/origem.json com os hashes que o teste escreve.
// - O formulário de livre resolução é o modelo oficial em francês da Diretiva 2011/83/UE (anexo I, B), que o DL 24/2014
//   transpõe.
// - Os nomes das leis e das entidades portuguesas ficam em português, com uma explicação curta onde ajuda.
// - A tipografia francesa: aqui escreve-se o espaço normal antes de ! ? : ; » e depois de «, e o tipografiaFrancesa
//   (src/i18n/frases.mjs) passa-o a inseparável em cada página, com o conteúdo que entra nela.
// - O que se mostra da mesma maneira nas três línguas (o telefone, a identificação, as informações legais, o formulário,
//   os destinatários, as zonas numa frase) é de src/legal/dados.mjs; aqui ficam só as tabelas do francês.
import { ralHtml, BOTAO_ENCOMENDA, LIVRO_URL, CNPD_URL } from '../../legal-comum/index.mjs';
import { esc, porConfirmar } from '../util.mjs';
import { texto, mensagemInstagram } from '../paginas.mjs';
import { tipografiaFrancesa } from '../i18n/frases.mjs';
import { dadosDaLoja, ligacaoEmail, meiosDePagamento, telefoneNaLingua, identificacao, dadosLegais, formularioPreenchido, destinatariosNaLingua, metaNaUE } from './dados.mjs';

const NOTA = '<p class="aviso">Si les versions linguistiques diffèrent, la plus favorable pour vous s’applique.</p>';
/* Uma página legal em francês: a tipografia em tudo, e fora do Google como as portuguesas. */
const pagina = (caminho, titulo, frase, html, descricao) => texto(caminho, titulo, tipografiaFrancesa(frase), tipografiaFrancesa(html), tipografiaFrancesa(descricao), { indexar: false });

/* O telefone com o custo da chamada (DL 59/2021): «rede nacional» é a portuguesa, e quem lê em francês está muitas
   vezes fora de Portugal. */
export const CHAMADA = { movel: 'appel vers un réseau mobile portugais', fixo: 'appel vers un réseau fixe portugais', gratuita: 'appel gratuit' };
const telefone = (t) => telefoneNaLingua(t, CHAMADA);
const ROTULOS = { nome: 'Nom :', nif: 'Numéro fiscal (NIF) :', morada: 'Adresse :', email: 'Adresse email :', telefone: 'Téléphone :' };
const DADOS_LEGAIS = { nomeComercial: 'Nom commercial', titular: 'Titulaire de l’activité', nif: 'Numéro fiscal (NIF)', morada: 'Adresse', email: 'Adresse email', telefone: 'Téléphone' };
// a zona numa frase: «Pour les Açores et Madère, et pour les pays de l’Union européenne, …»
const ZONAS = { nomes: { ilhas: 'les Açores et Madère', ue: 'les pays de l’Union européenne', estrangeiro: 'les autres pays' }, e: ', et pour ' };

// A livre resolução, a garantia e a falta dela nos personalizados (legal-comum: LIVRE_RESOLUCAO,
// SEM_LIVRE_RESOLUCAO_PERSONALIZADO e textoGarantia(), com os termos da Diretiva 2011/83/UE).
const LIVRE_RESOLUCAO = 'Vous disposez de 14 jours pour vous rétracter de l’achat, à compter du jour où vous recevez le bien (ou, pour les services, du jour de la conclusion du contrat). Pour vous rétracter, informez-nous par email ou envoyez le formulaire de rétractation ; renvoyez le bien sous 14 jours et nous vous remboursons l’intégralité, y compris les frais de livraison standard, sous 14 jours et par le même moyen de paiement (Decreto-Lei n.º 24/2014, articles 10 à 13).';
const SEM_LIVRE_RESOLUCAO = 'Il n’y a pas de droit de rétractation pour les articles confectionnés selon vos spécifications ou nettement personnalisés — avec votre nom, un texte, une photo, un dessin ou vos propres mesures (Decreto-Lei n.º 24/2014, article 17, paragraphe 1). Choisir une couleur, une taille ou un modèle du catalogue n’est pas une personnalisation : dans ces cas, vous disposez des 14 jours.';
const GARANTIA = 'Les biens bénéficient d’une garantie légale de 3 ans à compter de la livraison (Decreto-Lei n.º 84/2021). Pendant les 2 premières années, le défaut est présumé avoir déjà existé au moment de la livraison. Chaque réparation ajoute 6 mois à la garantie du bien réparé.';

/* O formulário: o modelo oficial em francês (Diretiva 2011/83/UE, anexo I, B); o vendedor entra no lugar do MARCADOR. */
const FORMULARIO = `Formulaire de rétractation
(Veuillez compléter et renvoyer le présent formulaire uniquement si vous souhaitez vous rétracter du contrat)

— À l’attention de [le professionnel insère ici son nom, son adresse géographique et, lorsqu’ils sont disponibles, son numéro de télécopieur et son adresse électronique] :
— Je/Nous (*) vous notifie/notifions (*) par la présente ma/notre (*) rétractation du contrat portant sur la vente du bien (*)/pour la prestation de service (*) ci-dessous
— Commandé le (*)/reçu le (*)
— Nom du (des) consommateur(s)
— Adresse du (des) consommateur(s)
— Signature du (des) consommateur(s) (uniquement en cas de notification du présent formulaire sur papier)
— Date

(*) Biffez la mention inutile.`;
const MARCADOR = /\[le professionnel insère ici[^\]]*\]/;

/* A resolução alternativa de litígios (legal-comum: ralHtml, que traduz o enquadramento; os centros são nomes). */
const RAL = {
  enquadramento: 'En cas de litige de consommation, le consommateur peut recourir à une entité de règlement extrajudiciaire des litiges de consommation. Le centre compétent est celui du domicile du consommateur ou du lieu de conclusion du contrat ; pour les litiges d’une valeur jusqu’à 5 000 €, l’arbitrage ou la médiation est obligatoire pour le professionnel si le consommateur choisit cette voie (Lei n.º 24/96, article 14, paragraphe 2 ; Lei n.º 144/2015, article 18).',
  supletivoNacional: 'pour les personnes qui résident en dehors des zones des autres centres',
  supletivoLocal: 'pour les personnes qui résident en dehors de la zone du centre ci-dessus',
  lista: 'La liste à jour de ces entités se trouve sur le portail portugais des consommateurs,',
  portal: 'Portal do Consumidor',
};
// a legal-comum escreve «(área): sítio»; em francês, o espaço antes dos dois pontos
const ral = (concelho) => ralHtml({ ambito: 'local', concelhos: [concelho], lingua: 'fr', textos: RAL }).replace(/\): </g, ') : <');

/* Os destinatários, por chave da legal-comum, com o que a loja lhes acrescenta em português (a Cloudflare guarda as
   encomendas e manda os emails; as caixas do Hostinger ficam na UE): destinatariosNaLingua (dados.mjs) põe-nos pela
   ordem do português, e um sem tradução aqui sai em português (o testar.mjs não o deixa passar). */
const DPF = 'États-Unis : figure sur la liste du Data Privacy Framework (décision d’adéquation de la Commission européenne).';
const DESTINATARIOS = {
  cloudflare: () => `<strong>Cloudflare, Inc.</strong> (États-Unis) — hébergement et diffusion du site (Pages/Workers) ; journaux techniques d’accès ; DNS du domaine ; conservation des commandes passées sur le site et des alertes de stock, qui nous sont ensuite transmises ; envoi des emails des commandes et des alertes. ${DPF}`,
  hostinger: () => '<strong>Hostinger International Ltd.</strong> (Chypre, UE) — messagerie (Hostinger Email) : les emails que vous nous envoyez, nos réponses et les avis de commande. Aucun transfert : les boîtes de messagerie se trouvent dans des centres de données en France et en Allemagne.',
  google: () => `<strong>Google LLC (partie contractante dans l’UE : Google Ireland Ltd.)</strong> (États-Unis / Irlande) — messagerie (Gmail/Google Workspace) : les emails que vous nous envoyez et nos réponses. ${DPF}`,
  stripe: () => `<strong>Stripe Payments Europe, Ltd. (Irlande) et Stripe, LLC (États-Unis)</strong> (Irlande / États-Unis) — paiements en ligne (les données de paiement sont transmises directement à Stripe). ${DPF}`,
  /* como no português (legal-comum 1.1.7): a WhatsApp Ireland só com o WhatsApp, a Meta Platforms Ireland só com as páginas */
  meta: (c) => `<strong>Meta Platforms, Inc. (${metaNaUE(c, ['partie contractante dans l’UE :', 'parties contractantes dans l’UE :'], ' et ')})</strong> (États-Unis / Irlande) — ${[
    c.whatsapp && 'conversations sur WhatsApp (votre numéro et les messages)',
    c.instagram && 'profil Instagram et ses statistiques (responsabilité conjointe « Page Insights »)',
  ].filter(Boolean).join(' ; ')}. ${DPF}`,
  ctt: () => '<strong>CTT – Correios de Portugal, S.A.</strong> (Portugal) — livraison des commandes (nom, adresse et coordonnées). Aucun transfert hors de l’UE.',
  at: () => '<strong>Autoridade Tributária e Aduaneira</strong> (Portugal) — données des factures, comme la loi l’exige (c’est l’administration fiscale portugaise). Aucun transfert hors de l’UE.',
  manutencao: (c) => `<strong>${esc(c.manutencao.nome)}</strong> (Portugal) — maintenance du site et de son panneau de gestion, en tant que sous-traitant (RGPD, article 28). Aucun transfert hors de l’UE.`,
};

/* Os direitos (legal-comum: direitosHtml; RGPD, arts. 12.º a 22.º e 77.º). */
const direitosHtml = (email) => `<div class="direitos">
<p>Vous pouvez exercer vos droits par email à l’adresse <a href="mailto:${esc(email)}">${esc(email)}</a>. Nous répondons dans un délai d’un mois (RGPD, article 12, paragraphe 3).</p>
<ul>
<li><strong>accès</strong> : savoir quelles données vous concernant nous détenons et en recevoir une copie</li>
<li><strong>rectification</strong> : corriger des données inexactes ou incomplètes</li>
<li><strong>effacement</strong> : demander que nous supprimions les données lorsqu’elles ne sont plus nécessaires</li>
<li><strong>limitation</strong> : demander que nous cessions de les utiliser pendant l’examen d’une demande</li>
<li><strong>portabilité</strong> : recevoir les données que vous nous avez fournies dans un format couramment utilisé</li>
<li><strong>opposition</strong> : vous opposer à un traitement fondé sur notre intérêt légitime</li>
<li><strong>retrait du consentement</strong> : à tout moment, sans affecter ce qui a été fait auparavant</li>
</ul>
<p>Si vous estimez que le traitement n’est pas conforme à la loi, vous pouvez introduire une réclamation auprès de la Comissão Nacional de Proteção de Dados, l’autorité portugaise de protection des données : <a href="${CNPD_URL}" target="_blank" rel="noopener">cnpd.pt</a>.</p>
</div>`;

export function paginasLegais(loja, L) {
  const { e, ent, mao, online, gratis, producao, preparacao, prazoContinente, nomeDaZona, comPortes, sobConsulta, zonasNumaFrase, destinatarios: config } = dadosDaLoja(loja, L);
  const meios = meiosDePagamento(L);
  return [
    pagina('/trocas-e-devolucoes/', L.t('Trocas e devoluções'), 'Ce que vous pouvez retourner, comment, et que faire si un article arrive abîmé ou non conforme.', `
${NOTA}
<h2>Articles sans personnalisation</h2>
<p>${LIVRE_RESOLUCAO}</p>
<h2>Articles personnalisés</h2>
<p>${SEM_LIVRE_RESOLUCAO}</p>
<p>Vérifiez donc bien le prénom, la phrase, la taille et la couleur avant de commander : nous réalisons la pièce exactement comme vous l’écrivez.</p>
<h2>Si un article arrive défectueux ou différent de ce que vous avez commandé</h2>
<p>Signalez-le-nous tout de suite, avec une photo, et nous réglerons le problème. ${GARANTIA}</p>
<h2>Comment faire la demande</h2>
<p>Par email à ${ligacaoEmail(e)} ou par <a href="${mensagemInstagram(loja)}">message sur Instagram</a>. Vous pouvez aussi utiliser ce formulaire :</p>
<pre>${esc(formularioPreenchido(FORMULARIO, MARCADOR, e))}</pre>`,
    'Échanges et retours chez Franja Kids : 14 jours pour les articles sans personnalisation ; les articles personnalisés n’ont pas de droit de rétractation.'),

    pagina('/informacoes-legais/', L.t('Informações legais'), 'Qui est Franja Kids, sur le plan légal.', `
${NOTA}
${dadosLegais(loja, e, DADOS_LEGAIS, telefone)}`,
    'Les mentions légales de Franja Kids : le titulaire de l’activité, le numéro fiscal (NIF), l’adresse et les coordonnées.'),

    pagina('/termos/', L.t('Termos e condições'), 'Les conditions des achats sur la boutique en ligne Franja Kids.', `
${NOTA}
<h2>1. Qui vend</h2>
${identificacao(e, ROTULOS, telefone)}
<h2>2. Comment passer commande</h2>
<ol class="como-encomendar">
<li>Vous choisissez les articles et vous les ajoutez au panier.</li>
<li>Avant de confirmer, vous voyez le récapitulatif avec les articles, les quantités, le prix total TVA comprise et les frais de livraison, et vous pouvez corriger toute erreur.</li>
<li>${online
    ? `La commande est passée lorsque vous cliquez sur « ${esc(L.t(BOTAO_ENCOMENDA))} ». Vous pouvez payer par ${meios}.`
    : `La commande est passée lorsque vous cliquez sur « ${esc(L.t('Enviar encomenda'))} ». Le paiement est convenu avec vous une fois que nous avons confirmé la commande, par MB WAY ou par virement.`}</li>
<li>${online
    ? 'Dès que le paiement est reçu, vous recevez par email la confirmation de la commande, avec le récapitulatif, les conditions de rétractation et le lien vers les conditions générales.'
    : 'Vous recevez aussitôt par email le récapitulatif de la commande, avec les conditions de rétractation et le lien vers les conditions générales, puis un autre email lorsque le paiement est reçu.'}</li>
<li>Le contrat est conclu en portugais, en anglais ou en français. Nous conservons la commande et la confirmation aussi longtemps que la loi l’exige, et vous pouvez nous en demander une copie à tout moment.</li>
<li>Les conditions générales peuvent être enregistrées et imprimées : <a href="${L.url('/termos/')}">conditions générales</a>.</li>
</ol>
<h2>3. Prix et paiement</h2>
<p>Les prix incluent la TVA. Les frais de livraison sont affichés avant la commande${gratis ? ` et sont gratuits au Portugal continental à partir de ${gratis} d’articles` : ''}. ${online
    ? `Le paiement se fait par ${meios}, via Stripe, à la fin de la commande. Avec Multibanco, la commande n’est traitée qu’une fois la référence payée, et elle devient caduque si la référence n’est pas payée dans le délai indiqué.`
    : 'Une fois la commande confirmée, nous convenons du paiement par MB WAY ou par virement ; nous ne lançons la fabrication qu’après l’avoir reçu.'}</p>
<h2>4. Personnalisation</h2>
<p>Le texte est utilisé exactement tel qu’il a été écrit dans la commande, avec les options choisies. Lorsque vous choisissez la phrase en français ou en anglais, nous réalisons la version traduite et nous vous envoyons l’aperçu, par WhatsApp ou par Instagram, avant la fabrication. Comme elle est réalisée selon vos indications, la phrase dans une autre langue compte comme une personnalisation et ne bénéficie pas du droit de rétractation. Pour les demandes sur mesure, convenues par message, nous envoyons l’aperçu avant la fabrication et nous ne fabriquons qu’après votre accord.</p>
<h2>5. Délais et livraison</h2>
<p>Les pièces personnalisées, ainsi que celles imprimées ou brodées sur commande, demandent environ ${producao} de fabrication ; les autres articles sont préparés pour l’expédition sous ${preparacao}. La page de chaque article indique son délai, et les délais de transport s’y ajoutent. Au Portugal continental, l’envoi en courrier recommandé CTT arrive habituellement sous ${prazoContinente} après l’expédition.${comPortes.length ? ` Pour ${zonasNumaFrase(comPortes, ZONAS)}, le délai varie selon la destination. Sauf autre date convenue, nous livrons au plus tard sous 30 jours.` : ''}${sobConsulta.length ? ` Pour ${zonasNumaFrase(sobConsulta, ZONAS)}, les frais et le délai de livraison sont sur demande, et la commande ne se fait pas sur le site.` : ''}${mao ? ` ${nomeDaZona(mao)} : sans frais ; lorsque la commande est prête, nous convenons du retrait par WhatsApp.` : ''}</p>
<h2>6. Droit de rétractation</h2>
<p>${LIVRE_RESOLUCAO}</p>
<p>${SEM_LIVRE_RESOLUCAO}</p>
<h2>7. Garantie</h2>
<p>${GARANTIA}</p>
<h2>8. Litiges et réclamations</h2>
${ral(ent.concelho)}
<p>Vous pouvez aussi utiliser le <a href="${LIVRO_URL}" rel="noopener" lang="pt-PT">Livro de Reclamações Eletrónico</a> (le livre de réclamations électronique portugais).</p>`,
    'Conditions générales de la boutique en ligne Franja Kids.'),

    pagina('/privacidade/', L.t('Política de privacidade'), 'Quelles données nous demandons, pourquoi, et vos droits.', `
${NOTA}
<h2>Qui traite les données</h2>
${identificacao(e, ROTULOS, telefone)}
<h2>Quelles données et pourquoi</h2>
<ul>
  <li><strong>Commandes :</strong> nom, adresse email, numéro de portable, numéro fiscal (NIF, si vous le donnez), adresse et texte de la personnalisation, pour fabriquer, expédier et facturer la commande (exécution du contrat et obligations fiscales).${mao ? ' Pour le retrait en main propre, le numéro de portable sert aussi à convenir du retrait par WhatsApp.' : ''} Nous conservons les commandes aussi longtemps que la loi l’exige et les factures 10 ans ; le texte de la personnalisation est effacé à la fin de la garantie.</li>
  <li><strong>Alertes de stock :</strong> l’adresse email que vous laissez sur la page d’un article épuisé, pour vous prévenir une fois de son retour (à votre demande). Nous la supprimons après l’alerte, ou au bout de 6 mois.</li>
  <li><strong>Messages :</strong> ce que vous nous écrivez par message ou par email, pour vous répondre. Nous conservons ces messages tant qu’ils sont nécessaires à cette fin.</li>
  <li><strong>Panier :</strong> il est conservé uniquement dans votre navigateur (stockage local), pour que vous ne le perdiez pas d’une page à l’autre.${online ? ' Pendant que vous payez sur la page de Stripe, les données saisies pour finaliser la commande sont aussi conservées uniquement dans cet onglet du navigateur, afin que les champs soient de nouveau remplis si vous revenez en arrière ; elles sont effacées lorsque la commande est passée ou que l’onglet est fermé.' : ''} Nous n’utilisons pas de cookies.</li>
  <li><strong>Visites :</strong> pour savoir combien il y en a, nous comptons les pages vues sur le site lui-même, sans rien conserver dans votre navigateur et sans garder votre adresse IP : seulement la page, la provenance de la visite (par exemple, Google) et le pays (intérêt légitime).</li>
</ul>
<h2>À qui nous les communiquons</h2>
${destinatariosNaLingua(config, DESTINATARIOS)}
<h2>Vos droits</h2>
${direitosHtml(e.email || porConfirmar('email'))}`,
    'Politique de confidentialité de Franja Kids.'),
  ];
}
