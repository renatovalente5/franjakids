// Quem volta da página do pagamento sem pagar, num browser de verdade (Playwright, o do carimbo):
//   node scripts/testar-voltar.mjs          (CAPTURAS=<pasta>: guarda imagens do aviso;
//                                           SO=<palavras>: só os casos com essas palavras no nome)
// O site é o verdadeiro (construído em .cache/ensaio-voltar). O Worker das encomendas e a Stripe são a fingir: a encomenda a
// meio guarda o uso do cupão, e só o /encomenda/desistir o solta, ao fim de 600 ms (a Stripe demora). No Chromium e no
// WebKit (o do iPhone), cada caso com o seu Worker. As fotografias têm de estar feitas (python3 scripts/imagens.py, uma vez).
// O aviso tem de se ver ONDE A PESSOA ESTÁ: quem volta com a seta do browser volta ao pé do botão de pagar, e um aviso no topo
// da página não se vê. No iPhone, a página volta ao topo e só uns 100 ms depois desce para onde estava.
// O Playwright: PLAYWRIGHT=<pasta>, senão o do carimbo ($WEBSITES_DIR/carimbo/node_modules/playwright; sem a variável,
// ~/Websites).
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync, rmSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), '..');
const API_DO_BUILD = 'https://encomendas.ensaio.test'; // cada servidor troca-o pelo dele, ao servir a página

// ——— o que é desta loja ———
const SAIDA = join(RAIZ, '.cache/ensaio-voltar');
execFileSync(process.execPath, ['src/build.mjs', '--producao', '--site=https://loja.ensaio.test', `--api=${API_DO_BUILD}`, '--saida=.cache/ensaio-voltar'], { cwd: RAIZ, stdio: 'pipe' });
const { produtos } = JSON.parse(readFileSync(join(SAIDA, 'assets/catalogo.json'), 'utf8'));
const [slug, peca] = Object.entries(produtos).find(([, p]) => typeof p.preco === 'number' && !p.esgotado && !p.personalizacao && !p.opcoes.length && !(p.tamanhosEsgotados || []).length && !p.cores.some((c) => c.esgotado));
const LOJA = {
  cesto: ['franja:carrinho:v2', [{ slug, tamanho: peca.tamanhos[0] || '', cor: peca.cores[0]?.nome || '', opcoes: {}, texto: '', qtd: 1 }]],
  pagina: '/finalizar/', obrigado: '/obrigado/', id: 'FK-20261231-ABC234',
  linhas: '[data-itens-resumo] .item', botao: '[data-enviar]', aviso: '[data-aviso-pagamento]', erro: '[data-erro-envio]', separador: 'franja:pagamento',
  campos: { '#nome': 'Ana Ensaio', '#email': 'ana@exemplo.test', '#telemovel': '912345678', '#morada': 'Rua do Ensaio 1', '#codigo-postal': '1000-001', '#localidade': 'Lisboa' },
  naoSeCobrou: 'não se cobrou nada', porSaber: 'ver se o pagamento ficou feito',
  // o cupão, que fica neste separador, e os termos, que se aceitam outra vez; o que o /checkout diz quando uma encomenda a meio tem o cupão preso
  antesDePagar: async (page) => {
    if (await page.isHidden('[data-cupao-aplicado]')) {
      await page.click('[data-cupao-abrir] summary');
      await page.fill('#cupao', 'ENSAIO10');
      await page.click('[data-cupao-aplicar]');
      await page.waitForSelector('[data-cupao-aplicado]:not([hidden])');
    }
    await page.check('#termos');
  },
  codigoNoPedido: (corpo) => corpo.cupao,
  codigoPreso: [400, { campo: 'cupao', erro: 'O cupão ENSAIO10 já foi usado o número de vezes que podia.' }],
};

// ——— o resto é igual nas lojas que têm esta prova ———
let pw = null;
for (const c of [process.env.PLAYWRIGHT, join(process.env.WEBSITES_DIR || join(homedir(), 'Websites'), 'carimbo', 'node_modules', 'playwright')].filter(Boolean)) {
  try { pw = createRequire(import.meta.url)(c); break; } catch { /* o seguinte */ }
}
if (!pw) { console.error('FALHA: o Playwright não abre (PLAYWRIGHT=…, ou o do carimbo em $WEBSITES_DIR)'); process.exit(1); }
const CHAVE = 'abcdefghjkmnpqrstuvw';
const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let falhou = 0;
const certo = (sim, texto, achado) => { if (!sim) falhou += 1; console.log(`${sim ? 'ok    ' : 'FALHA '} ${texto}${sim ? '' : `\n         ${JSON.stringify(achado)}`}`); };

/** Um servidor com o site e o Worker a fingir (em localhost: outra origem, como o verdadeiro). */
async function ensaio() {
  const w = { preso: false, pedidos: [], fechar: null, demora: 600, imagens: 0, pecas: 0, checkout: null };
  const servidor = createServer(async (req, res) => {
    const { port } = servidor.address();
    const u = new URL(req.url, 'http://x');
    if ((req.headers.host || '').startsWith('localhost')) {
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' };
      let b = '';
      for await (const c of req) b += c;
      if (req.method === 'OPTIONS') { res.writeHead(204, cors).end(); return; }
      if (u.pathname === '/stripe') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end('<!doctype html><title>Stripe</title><p>a página do pagamento, a fingir</p>'); return; }
      if (u.pathname === '/fica') { res.writeHead(204).end(); return; } // o browser não sai da página: ela fica como a memória dele a guarda
      const p = { rota: `${req.method} ${u.pathname}`, corpo: b ? JSON.parse(b) : null, chegou: Date.now(), respondido: 0 };
      w.pedidos.push(p);
      let r = [404, {}];
      if (p.rota === 'POST /checkout') {
        const codigo = LOJA.codigoNoPedido(p.corpo);
        if (codigo && w.preso) r = LOJA.codigoPreso;
        else { w.preso = Boolean(codigo); r = [200, { encomenda: LOJA.id, chave: CHAVE, url: w.checkout || `http://localhost:${port}/stripe`, total_cents: p.corpo.total_cents }]; }
      } else if (p.rota === 'POST /encomenda/desistir') {
        await new Promise((ok) => { setTimeout(ok, w.demora); });
        r = w.fechar || [200, { estado: 'expirou' }];
        if (r[0] === 200 && r[1].estado === 'expirou') w.preso = false;
      } else if (p.rota === 'GET /encomenda') r = [200, { encomenda: LOJA.id, estado: 'paga', linhas: [], total_cents: 1 }];
      else if (p.rota === 'POST /cupao') r = [200, { cupao: { codigo: p.corpo.codigo, tipo: 'percentagem', valor: 10, categorias: [], descricao: '10% de desconto' }, desconto_cents: 0 }];
      p.respondido = Date.now();
      res.writeHead(r[0], { ...cors, 'Content-Type': 'application/json' }).end(JSON.stringify(r[1]));
      return;
    }
    let f = join(SAIDA, normalize(decodeURIComponent(u.pathname)));
    if ((await stat(f).catch(() => null))?.isDirectory()) f = join(f, 'index.html');
    const corpo = await readFile(f).catch(() => null);
    if (!corpo) { res.writeHead(404).end(); return; }
    const imagem = /\.(svg|webp|avif|png|jpg)$/.test(f); // sem ficar guardada: ao voltar atrás, o browser pede-a outra vez
    const lento = imagem ? w.imagens : f.endsWith('.json') ? w.pecas : 0;
    if (lento) await new Promise((ok) => { setTimeout(ok, lento); });
    res.writeHead(200, { 'Content-Type': TIPOS[extname(f)] || 'application/octet-stream', 'Cache-Control': imagem ? 'no-store' : 'no-cache' })
      .end(f.endsWith('.html') ? corpo.toString().replaceAll(API_DO_BUILD, `http://localhost:${port}`) : corpo);
  });
  await new Promise((ok) => { servidor.listen(0, ok); });
  return { w, servidor, site: `http://127.0.0.1:${servidor.address().port}` };
}

async function provar(motor) {
  const browser = await pw[motor].launch();
  const casos = [];
  const caso = (nome, fn, opcoes) => { if (nome.includes(process.env.SO || '')) casos.push(() => correr(nome, fn, opcoes)); };
  const correr = async (nome, fn, { previa = true, largura = 390, altura = 844 } = {}) => {
    const { w, servidor, site } = await ensaio();
    const pedidosDe = (rota) => w.pedidos.filter((p) => p.rota === rota);
    const ctx = await browser.newContext({ viewport: { width: largura, height: altura }, locale: 'pt-PT', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    const erros = [];
    page.on('pageerror', (e) => erros.push(e.message));
    const abrir = async () => {
      await page.goto(`${site}${LOJA.pagina}`);
      await page.waitForFunction((s) => document.querySelector(s), LOJA.linhas);
      for (const [k, v] of Object.entries(LOJA.campos)) await page.fill(k, v);
      await LOJA.antesDePagar(page);
    };
    const pagar = async () => {
      await page.click(LOJA.botao);
      await page.waitForURL(/\/stripe$/);
    };
    /* A seta do Safari do iPhone: a página volta da memória tal como ficou, ao topo, e só 100 ms depois desce para onde estava. */
    const setaDoIphone = async ({ botaoNoFundo = false, outraVez = false } = {}) => {
      w.checkout = `${site.replace('127.0.0.1', 'localhost')}/fica`;
      if (outraVez) await LOJA.antesDePagar(page); else await abrir();
      if (botaoNoFundo) await page.evaluate((s) => scrollBy({ top: document.querySelector(s).getBoundingClientRect().bottom + 4 - innerHeight, behavior: 'instant' }), LOJA.botao);
      await page.click(LOJA.botao);
      await page.waitForFunction((k) => sessionStorage.getItem(k), LOJA.separador);
      await page.waitForTimeout(200);
      await page.evaluate(() => {
        const y = scrollY;
        scrollTo(0, 0);
        dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        setTimeout(() => scrollTo(0, y), 100);
      });
    };
    try {
      await page.goto(`${site}/404.html`);
      await page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), LOJA.cesto);
      if (previa) { await abrir(); await pagar(); }
      await fn({ page, abrir, pagar, setaDoIphone, w, site, pedidosDe, nome });
      certo(!erros.length, `${motor}: ${nome}: sem erros na página`, erros);
    } catch (e) { certo(false, `${motor}: ${nome}`, e.message.split('\n')[0]); }
    await ctx.close();
    servidor.closeAllConnections();
    servidor.close();
  };

  /** O aviso diz a frase e vê-se onde a pessoa está, os dados ficam e o botão está pronto. `junto`: ela voltou ao pé do botão
   *  de pagar, e o aviso está por cima dele ('talvez': o WebKit às vezes volta ao topo da página, e aí é lá que se vê). */
  const vesse = async (page, nome, frase, { junto }) => {
    const disse = await page.waitForFunction(([s, f]) => { const a = document.querySelector(s); return a && !a.hidden && a.textContent.includes(f); }, [LOJA.aviso, frase]).then(() => true, () => false);
    await page.waitForLoadState('load');
    await page.waitForFunction((s) => document.querySelector(s), LOJA.linhas).catch(() => {});
    await page.waitForTimeout(500);
    const e = await page.evaluate((L) => {
      const cima = Math.max(0, ...[...document.querySelectorAll('body *')].filter((x) => /sticky|fixed/.test(getComputedStyle(x).position) && x.getBoundingClientRect().top <= 0 && x.getBoundingClientRect().width > innerWidth / 2 && x.getBoundingClientRect().height < 200).map((x) => x.getBoundingClientRect().bottom));
      const ve = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { altura: Math.round(r.height), topo: Math.round(r.top), fundo: Math.round(r.bottom), inteiro: r.height > 0 && r.top >= cima - 1 && r.bottom <= innerHeight + 1 }; };
      return { cima, janela: innerHeight, aviso: ve(L.aviso), botao: ve(L.botao), parado: document.querySelector(L.botao).disabled, texto: document.querySelector(L.aviso).textContent, linhas: document.querySelectorAll(L.linhas).length, nome: document.querySelector(L.nome).value };
    }, { aviso: LOJA.aviso, botao: LOJA.botao, linhas: LOJA.linhas, nome: Object.keys(LOJA.campos)[0] });
    if (process.env.CAPTURAS) { mkdirSync(process.env.CAPTURAS, { recursive: true }); await page.screenshot({ path: join(process.env.CAPTURAS, `voltar-${motor}-${nome.replace(/[^\p{L}\d]+/gu, '-')}.png`), caret: 'initial' }); }
    certo(disse, `${motor}: ${nome}: o aviso diz «${frase}»`, e.texto);
    certo(e.aviso.inteiro, `${motor}: ${nome}: o aviso vê-se onde a pessoa está`, e);
    if (junto === true || (junto === 'talvez' && e.botao.inteiro)) certo(e.botao.inteiro && Math.abs(e.botao.topo - e.aviso.fundo) < 60, `${motor}: ${nome}: a pessoa continua ao pé do botão de pagar, com o aviso por cima dele`, e);
    certo(!e.parado && e.linhas === LOJA.cesto[1].length && e.nome === Object.values(LOJA.campos)[0], `${motor}: ${nome}: o cesto e os dados ficam, e o botão está pronto`, e);
    return e.texto;
  };

  caso('o «Voltar» da Stripe', async ({ page, site, nome }) => {
    await page.goto(`${site}${LOJA.pagina}?cancelado=${LOJA.id}&c=${CHAVE}`);
    await vesse(page, nome, LOJA.naoSeCobrou, { junto: false });
    certo(page.url() === `${site}${LOJA.pagina}`, `${motor}: a chave não fica na barra`, page.url());
  });
  caso('a seta do browser', async ({ page, nome }) => { await page.goBack(); await vesse(page, nome, LOJA.naoSeCobrou, { junto: 'talvez' }); });
  caso('a seta do browser, num computador', async ({ page, nome }) => { await page.goBack(); await vesse(page, nome, LOJA.naoSeCobrou, { junto: false }); }, { largura: 1280, altura: 640 });
  /* Uma página que se abre de novo só volta ao sítio onde a pessoa estava quando acaba de carregar (no WebKit), e o cesto só se
     desenha com as peças: o aviso espera por isso, seja qual for a ordem em que chegam. */
  for (const [pecas, imagens, demora, tamanho] of [[0, 700, 600], [500, 0, 0], [500, 1500, 0], [1500, 600, 600], [500, 700, 0, { largura: 1280, altura: 640 }]]) {
    caso(`a seta do browser, ${tamanho ? 'num computador, ' : ''}com a página lenta (as peças ${pecas}, as imagens ${imagens}, o Worker ${demora})`, async ({ page, w, nome }) => {
      Object.assign(w, { pecas, imagens, demora });
      await page.goBack({ waitUntil: 'commit' });
      await vesse(page, nome, LOJA.naoSeCobrou, { junto: tamanho ? false : 'talvez' });
    }, tamanho);
  }
  caso('a seta do iPhone', async ({ page, setaDoIphone, nome }) => { await setaDoIphone(); await vesse(page, nome, LOJA.naoSeCobrou, { junto: true }); }, { previa: false });
  caso('a seta do iPhone, com o botão mesmo no fundo do ecrã', async ({ page, setaDoIphone, nome }) => { await setaDoIphone({ botaoNoFundo: true }); await vesse(page, nome, LOJA.naoSeCobrou, { junto: true }); }, { previa: false });
  for (const [onde, tamanho, junto] of [['no telemóvel', {}, true], ['num computador', { largura: 1280, altura: 640 }, false]]) {
    caso(`voltar duas vezes, ${onde}`, async ({ page, setaDoIphone, nome }) => {
      await setaDoIphone();
      await vesse(page, nome, LOJA.naoSeCobrou, { junto });
      await setaDoIphone({ outraVez: true });
      await vesse(page, `${nome}, a segunda`, LOJA.naoSeCobrou, { junto });
    }, { previa: false, ...tamanho });
  }
  caso('a seta do iPhone, com a resposta logo', async ({ page, setaDoIphone, w, nome }) => { w.demora = 0; await setaDoIphone(); await vesse(page, nome, LOJA.naoSeCobrou, { junto: true }); }, { previa: false });
  caso('carregar logo outra vez em pagar', async ({ page, pagar, pedidosDe }) => {
    await page.goBack();
    await page.waitForFunction((L) => document.querySelector(L.linhas) && !document.querySelector(L.botao).disabled, { linhas: LOJA.linhas, botao: LOJA.botao });
    await LOJA.antesDePagar(page);
    await pagar();
    const [d] = pedidosDe('POST /encomenda/desistir'), c = pedidosDe('POST /checkout');
    certo(c.length === 2 && d && c[1].chegou >= d.respondido, `${motor}: a encomenda nova espera que a outra se feche`, { checkouts: c.length });
    certo(c.every((p) => LOJA.codigoNoPedido(p.corpo) === LOJA.codigoNoPedido(c[0].corpo)), `${motor}: e leva o mesmo desconto`, c.map((p) => LOJA.codigoNoPedido(p.corpo)));
  });
  caso('ao pagar outra vez, o aviso sai', async ({ page, w, site, nome }) => {
    await page.goBack();
    await vesse(page, nome, LOJA.naoSeCobrou, { junto: 'talvez' });
    w.checkout = `${site.replace('127.0.0.1', 'localhost')}/fica`;
    await LOJA.antesDePagar(page);
    await page.click(LOJA.botao);
    await page.waitForFunction((s) => document.querySelector(s).disabled, LOJA.botao);
    certo(await page.isHidden(LOJA.aviso), `${motor}: ${nome}`, await page.textContent(LOJA.aviso));
  });
  for (const [nome, resposta] of [['sem resposta do Worker', [500, {}]], ['a página da Stripe que não se fechou', [200, { estado: 'pendente' }]]]) {
    caso(nome, async ({ page, pagar, w, pedidosDe }) => {
      w.fechar = resposta;
      await page.goBack();
      const t = await vesse(page, nome, LOJA.porSaber, { junto: 'talvez' });
      certo(!t.includes('não se cobrou') && !t.includes('não se concluiu'), `${motor}: ${nome}: não se diz que não se cobrou nada`, t);
      w.fechar = null;
      await LOJA.antesDePagar(page);
      await pagar();
      certo(pedidosDe('POST /encomenda/desistir').length === 2, `${motor}: ${nome}: ao pagar outra vez, tenta-se fechá-la de novo`, w.pedidos.map((p) => p.rota));
    });
  }
  caso('afinal ficou paga', async ({ page, w }) => {
    w.fechar = [200, { estado: 'paga', feita: true, s: 'cs_test_1234567890' }];
    await page.goBack();
    const foi = await page.waitForURL((u) => u.pathname === LOJA.obrigado && u.searchParams.get('e') === LOJA.id && u.searchParams.get('s') === 'cs_test_1234567890').then(() => true, () => false);
    certo(foi, `${motor}: se afinal ficou paga, vai para o obrigado`, page.url());
  });
  caso('sem nada a meio', async ({ page, abrir, w, pedidosDe }) => {
    await abrir();
    await page.waitForTimeout(500);
    certo(!pedidosDe('POST /encomenda/desistir').length && await page.isHidden(LOJA.aviso), `${motor}: sem nada a meio, não há nada a fechar nem a dizer`, w.pedidos.map((p) => p.rota));
  }, { previa: false });
  // quatro casos de cada vez
  await Promise.all([0, 1, 2, 3].map(async () => { while (casos.length) await casos.shift()(); }));
  await browser.close();
}
await Promise.all((process.env.NAVEGADOR || 'chromium,webkit').split(',').map(provar));
rmSync(SAIDA, { recursive: true, force: true });
console.log(falhou ? `\n${falhou} falharam` : '\ntudo certo');
process.exit(falhou ? 1 : 0);
