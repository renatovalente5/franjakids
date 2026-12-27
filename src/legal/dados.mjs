// Os dados da loja que as páginas de ajuda e as legais mostram, os mesmos nas três línguas (src/textos.mjs e
// src/legal/<língua>.mjs): assim as condições — o modo de pagamento, o levantamento em mão, os portes grátis, as zonas
// com portes e as sob consulta, os destinatários dos dados — decidem-se num sítio só, e nenhuma língua diz outra coisa.
// O conteúdo da loja (os prazos, os nomes das zonas) entra pelo L.c, na língua da página (as chaves da loja: producao,
// preparacao, entrega.prazoContinente, entrega.<zona>.nome).
//
// E o que as páginas legais mostram da mesma maneira nas três línguas (o telefone, a identificação, as informações
// legais, o formulário, os destinatários, as zonas numa frase): uma função só, que recebe a tabela de cada língua. Assim
// as cópias das línguas não se afastam umas das outras, e a guarda dos legais (que vigia o português) chega para todas.
import { destinatarios, destinatariosHtml, tipoDeLinha } from '../../legal-comum/index.mjs';
import { esc, euroRedondo, porConfirmar } from '../util.mjs';
import { MEIOS_ONLINE, zonaSobConsulta } from '../lib/regras.mjs';

/** Um dado legal, ou o marcador «[por confirmar: …]» (só na pré-visualização: em produção as regras param antes). */
export const valor = (v, falta) => (typeof v === 'string' && v.trim() ? esc(v.trim()) : porConfirmar(falta));
/** A morada com «4100-083 Porto» junto: o código postal e a localidade não se partem em duas linhas. */
export const moradaJunta = (html) => html.replace(/(\d{4}-\d{3}) /, '$1&nbsp;');
/** O email da loja, como ligação. */
export const ligacaoEmail = (e) => (e.email ? `<a href="mailto:${esc(e.email)}">${esc(e.email)}</a>` : porConfirmar('email'));
/** Os meios de pagamento do modo online numa frase: «MB WAY, Multibanco, cartão, Apple Pay ou Google Pay» (e em
    inglês «… card, Apple Pay or Google Pay»; o «cartão» é o único que se traduz). */
export const meiosDePagamento = (L) => {
  const m = MEIOS_ONLINE.map((x) => (x === 'cartão' ? L.t('Cartão').toLowerCase() : x));
  return L.t('{a} ou {b}', { a: m.slice(0, -1).join(', '), b: m.at(-1) });
};

export function dadosDaLoja(loja, L) {
  const e = loja.empresa;
  const ent = loja.entrega;
  const zona = (id) => ent.zonas.find((z) => z.id === id);
  const mao = zona('mao') && !zonaSobConsulta(zona('mao')) ? zona('mao') : null;
  const online = loja.pagamentos?.modo === 'online';
  const email = String(e.email || '').trim();
  /* O nome de uma zona (conteúdo: o painel muda-o), na língua da página. */
  const nomeDaZona = (z) => esc(L.c(loja, `entrega.${z.id}.nome`, z.nome));
  return {
    e, ent, zona, mao, online, nomeDaZona,
    gratis: typeof ent.gratisAPartirDe === 'number' ? euroRedondo(ent.gratisAPartirDe) : null,
    producao: esc(L.c(loja, 'producao', loja.producao)),
    preparacao: typeof loja.preparacao === 'string' && loja.preparacao.trim() ? esc(L.c(loja, 'preparacao', loja.preparacao.trim())) : porConfirmar('preparação dos artigos sem personalização'),
    prazoContinente: esc(L.c(loja, 'entrega.prazoContinente', ent.prazoContinente)),
    // as zonas para onde se envia com portes (as ilhas e a UE), e as sob consulta, para os termos
    comPortes: ent.zonas.filter((z) => !zonaSobConsulta(z) && !['continente', 'mao'].includes(z.id)),
    sobConsulta: ent.zonas.filter((z) => zonaSobConsulta(z) && z.id !== 'continente'),
    /* As zonas numa frase dos termos, na língua da tabela { nomes: { ilhas, ue, estrangeiro }, e: ', e para ' }:
       «os Açores e a Madeira, e para os países da União Europeia» (o «e» de dentro de uma zona não se mistura). Uma zona
       sem nome na tabela fica com o seu (L.c). */
    zonasNumaFrase: (zonas, tabela) => {
      const l = zonas.map((z) => tabela.nomes[z.id] || nomeDaZona(z));
      return l.length > 1 ? `${l.slice(0, -1).join(', ')}${tabela.e}${l.at(-1)}` : l.join('');
    },
    /* Os fornecedores, para os destinatários da privacidade (a legal-comum: destinatarios). A caixa de correio é a do
       domínio do email (Gmail, ou o Hostinger Mail do geral@franjakids.com); a Stripe só com os pagamentos no site; o
       WhatsApp só com o levantamento em mão. Os CTT levam as encomendas, a Autoridade Tributária recebe as faturas, e a
       R-Digital mantém o site e o painel (27 dez 2026). */
    destinatarios: {
      alojamento: 'cloudflare', dns: 'cloudflare',
      ...(/@(gmail|googlemail)\.com$/i.test(email) ? { email: 'google' } : /@franjakids\.com$/i.test(email) ? { email: 'hostinger' } : {}),
      ...(online ? { pagamentos: 'stripe' } : {}), instagram: true, ...(mao ? { whatsapp: true } : {}),
      entregas: 'ctt', faturas: true, manutencao: { nome: 'R-Digital' },
    },
  };
}

/** O custo da chamada à frente de um número (DL 59/2021), na língua da tabela { movel, fixo, gratuita }:
    « <small>(chamada para…)</small>», ou nada quando o tipo de linha não se conhece. */
export const notaDaChamadaNaLingua = (t, chamada) => { const n = chamada[tipoDeLinha(t)]; return n ? ` <small>(${n})</small>` : ''; };
/** O telefone com o custo da chamada ao lado (DL 59/2021), na língua da tabela { movel, fixo, gratuita }. */
export const telefoneNaLingua = (t, chamada) => `${esc(t)}${notaDaChamadaNaLingua(t, chamada)}`;

/** Quem vende (os termos) e quem trata os dados (a privacidade): os rótulos da língua, já com os dois pontos
    ({ nome, nif, morada, email, telefone }), e o telefone dela. */
export const identificacao = (e, rotulos, telefone) => `<ul>
  <li>${rotulos.nome} ${valor(e.nome, 'nome ou firma')}</li>
  <li>${rotulos.nif} ${valor(e.nif, 'NIF')}</li>
  <li>${rotulos.morada} ${moradaJunta(valor(e.morada, 'morada'))}</li>
  <li>${rotulos.email} ${ligacaoEmail(e)}</li>
  ${e.telefone ? `<li>${rotulos.telefone} ${telefone(e.telefone)}</li>` : ''}
</ul>`;

/** As informações legais: os rótulos da língua ({ nomeComercial, titular, nif, morada, email, telefone }) e o telefone dela. */
export const dadosLegais = (loja, e, rotulos, telefone) => `<dl class="dados-legais">
  <dt>${rotulos.nomeComercial}</dt><dd>${esc(loja.nome)}</dd>
  <dt>${rotulos.titular}</dt><dd>${valor(e.nome, 'nome do titular')}</dd>
  <dt>${rotulos.nif}</dt><dd>${valor(e.nif, 'NIF')}</dd>
  <dt>${rotulos.morada}</dt><dd>${moradaJunta(valor(e.morada, 'morada'))}</dd>
  <dt>${rotulos.email}</dt><dd>${ligacaoEmail(e)}</dd>
  ${e.telefone ? `<dt>${rotulos.telefone}</dt><dd>${telefone(e.telefone)}</dd>` : ''}
</dl>`;

/** O modelo do formulário de livre resolução de uma língua, com o vendedor no lugar do `marcador` (o texto entre [ ] do
    modelo) quando há os dados: como o formularioLivreResolucao da legal-comum faz ao português. */
export const formularioPreenchido = (modelo, marcador, e) => (e.nome && e.morada && e.email
  ? modelo.replace(marcador, () => `${e.nome.trim()}, ${e.morada.trim()}, ${e.email.trim()}`)
  : modelo);

/** Os destinatários dos dados em português: os da legal-comum (destinatariosHtml, em lista), com o que a loja lhes
    acrescenta. */
export const destinatariosEmPortugues = (config) => destinatariosHtml(config, { formato: 'lista' })
  /* A Cloudflare aloja o site e o DNS desde 10 nov 2026 (antes, o GitHub Pages), guarda as encomendas e os avisos de
     stock (o Worker franjakids-encomendas) e manda os emails delas (Email Sending; a Resend não se usa): estas
     finalidades a legal-comum ainda não tem. O testar.mjs confere que entram, e que não fica o GitHub nem a Resend. */
  .replace('DNS do domínio.', 'DNS do domínio; guardar as encomendas feitas no site e os avisos de stock, e passá-los para nós; envio dos emails das encomendas e dos avisos.')
  /* A caixa geral@ (22 nov 2026) é do Hostinger Mail: as caixas ficam em centros de dados em França e na Alemanha
     (a página «Where are Hostinger servers located», 22 nov 2026), sem transferência para fora da UE. A legal-comum
     deixa «Por confirmar» porque o centro de dados do alojamento depende do plano; o do correio não. */
  .replace('(Chipre (UE); o centro de dados depende do plano) — caixa de correio (Hostinger Email): os emails que nos envia e as respostas. Por confirmar.', '(Chipre, UE) — caixa de correio (Hostinger Email): os emails que nos envia, as respostas e os avisos das encomendas. Sem transferência: as caixas ficam em centros de dados em França e na Alemanha.');

/** Os destinatários na língua da `tabela` ({ <chave da legal-comum>: (config) => html }): os mesmos do português, pela
    mesma ordem (a legal-comum: destinatarios). Um sem tradução na tabela sai com a linha portuguesa inteira — com a base
    da transferência (RGPD, art. 13.º, n.º 1, al. f) —, marcada lang="pt-PT"; o testar.mjs garante que nenhuma página
    sai assim. */
export function destinatariosNaLingua(config, tabela) {
  const emPortugues = destinatariosEmPortugues(config).split('\n').filter((l) => l.startsWith('<li>'));
  return `<ul class="destinatarios">\n${destinatarios(config).map((d, i) => (tabela[d.chave]
    ? `<li>${tabela[d.chave](config)}</li>`
    : emPortugues[i].replace('<li>', '<li lang="pt-PT">'))).join('\n')}\n</ul>`;
}

/** As contraentes da Meta na UE, para o nome dela noutra língua, escolhidas como a legal-comum (1.1.7) as escolhe em
    português: a Meta Platforms Ireland com as páginas (Instagram, Facebook), a WhatsApp Ireland com o WhatsApp.
    `rotulos` = [o rótulo para uma, para duas], já com os dois pontos da língua; `e` = a conjunção. */
export const metaNaUE = (config, rotulos, e) => {
  const empresas = [(config.instagram || config.facebookPage) && 'Meta Platforms Ireland Ltd.', config.whatsapp && 'WhatsApp Ireland Ltd.'].filter(Boolean);
  return `${rotulos[empresas.length > 1 ? 1 : 0]} ${empresas.join(e)}`;
};
