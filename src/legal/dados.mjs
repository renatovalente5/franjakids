// Os dados da loja que as páginas de ajuda e as legais mostram, os mesmos nas três línguas (src/textos.mjs e
// src/legal/<língua>.mjs): assim as condições — o modo de pagamento, o levantamento em mão, os portes grátis, as zonas
// com portes e as sob consulta, os destinatários dos dados — decidem-se num sítio só, e nenhuma língua diz outra coisa.
// O conteúdo da loja (os prazos, os nomes das zonas) entra pelo L.c, na língua da página (as chaves da loja: producao,
// preparacao, entrega.prazoContinente, entrega.<zona>.nome).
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
  return {
    e, ent, zona, mao, online,
    gratis: typeof ent.gratisAPartirDe === 'number' ? euroRedondo(ent.gratisAPartirDe) : null,
    producao: esc(L.c(loja, 'producao', loja.producao)),
    preparacao: typeof loja.preparacao === 'string' && loja.preparacao.trim() ? esc(L.c(loja, 'preparacao', loja.preparacao.trim())) : porConfirmar('preparação dos artigos sem personalização'),
    prazoContinente: esc(L.c(loja, 'entrega.prazoContinente', ent.prazoContinente)),
    /** O nome de uma zona (conteúdo: o painel muda-o), na língua da página. */
    nomeDaZona: (z) => esc(L.c(loja, `entrega.${z.id}.nome`, z.nome)),
    // as zonas para onde se envia com portes (as ilhas e a UE), e as sob consulta, para os termos
    comPortes: ent.zonas.filter((z) => !zonaSobConsulta(z) && !['continente', 'mao'].includes(z.id)),
    sobConsulta: ent.zonas.filter((z) => zonaSobConsulta(z) && z.id !== 'continente'),
    /* Os fornecedores, para os destinatários da privacidade (a legal-comum: destinatarios). A caixa de correio é a do
       domínio do email (Gmail, ou o Hostinger Mail do geral@franjakids.com); a Stripe só com os pagamentos no site; o
       WhatsApp só com o levantamento em mão. */
    destinatarios: {
      alojamento: 'cloudflare', dns: 'cloudflare',
      ...(/@(gmail|googlemail)\.com$/i.test(email) ? { email: 'google' } : /@franjakids\.com$/i.test(email) ? { email: 'hostinger' } : {}),
      ...(online ? { pagamentos: 'stripe' } : {}), instagram: true, ...(mao ? { whatsapp: true } : {}),
    },
  };
}
