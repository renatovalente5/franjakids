/* O RESUMO PARA O PAINEL DA R-DIGITAL (r-digital-painel): quanto entrou em cada dia, e nada de quem comprou.
 * Só outro Worker da mesma conta lhe chega, por uma ligação de serviço com `entrypoint = "Resumo"`: da internet não se vê.
 * O que é igual em todas as lojas está no resumo-comum.js; aqui só o que é desta. */
import { chavesDe, daStripe, deTeste, totaisDasEncomendas } from './resumo-comum.js';
import { lerEncomenda } from './encomenda.js';

export const Resumo = {
  // Os três argumentos têm de cá estar, mesmo sem uso: é pelo número deles que o Worker sabe que há de dar o env.
  async totais(janela, env, ctx) {
    return totaisDasEncomendas(janela, {
      listar: () => chavesDe(env.ORDERS),
      ler: (id) => lerEncomenda(env, id),
      reduzir: (enc) => (deTeste(enc.encomenda, enc, env) ? null : daStripe(enc)),
    });
  },
};
