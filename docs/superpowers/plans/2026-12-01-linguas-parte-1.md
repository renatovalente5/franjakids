# Inglês e francês na Franja Kids, parte 1 (o site e o Worker): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** o franjakids.com em português, inglês (`/en/`) e francês (`/fr/`).
- O conteúdo de hoje é traduzido no Claude.
- A frase estampada fica em português, com o significado ao lado e a escolha «Língua da frase».
- Os emails, a Stripe e a página «Obrigado» saem na língua do cliente.

**Arquitetura:**
- **As frases do código** ficam num dicionário por língua (`src/i18n/en.mjs`, `fr.mjs`), cuja chave é o próprio texto em português, com marcadores `{nome}`. O mesmo dicionário serve o gerador, o `site.js` (o gerador põe-lhe as frases no catálogo da língua) e o Worker.
- **O conteúdo da loja** leva as traduções dentro de cada ficheiro, num objeto `i18n`. Cada uma traz o hash do português de onde saiu: se o português mudou, o site mostra o português.
- **O gerador** constrói a lista de páginas uma vez por língua, com um contexto de língua `L`.

**Tecnologia:** Node (ESM) no gerador e nos testes; Cloudflare Workers no Worker das encomendas e no painel; JavaScript sem bibliotecas no `site.js`.

**Desenho:** `docs/superpowers/specs/2026-12-01-linguas-design.md`. Ler antes de começar: este plano parte dele.

**Fora deste plano:**
- a parte 2 (plano próprio): o painel com as traduções editáveis e a IA da Cloudflare para os textos novos;
- os preços por país (abril).

## Restrições globais

- **Endereços:**
  - o português fica onde está;
  - o inglês em `/en` e o francês em `/fr`, mais o mesmo caminho (`/en/produtos/body-com-nome/`);
  - os ids e os slugs não se traduzem.
- **Nunca se traduzem** (o glossário, `content/i18n/glossario.json`): Body, Babygrow, T-shirt, Sweatshirt, Box Franja, Franja Kids, Baby 2027, e as palavras estampadas como «Mini» e «Dad».
- **A frase estampada fica sempre em português:** no campo `frase` e dentro do nome do produto.
- **A voz:**
  - português: «tu» no site, «você» nos legais;
  - francês: «vous» em tudo;
  - inglês: «you», em inglês britânico (`en_GB`: «personalise», «colour»).
- **A tipografia francesa:** espaço inseparável (U+00A0) antes de `! ? : ;` e por dentro das « ».
- **Sem tradução válida, mostra-se o português:** sem entrada, vazia, ou com o `h` diferente do hash do português atual.
- **Nesta parte, nenhuma chamada à IA da Cloudflare:** as traduções são escritas no Claude.
- **As regras partilhadas:** `src/lib/regras.mjs` é copiado byte a byte para `../franjakids-painel/estatico/js/regras.js`.
- **O `legal-comum/` não muda.**
- **Uma frase estampada em francês ou inglês conta como personalização:** não tem livre resolução.
- **O email à loja sai sempre em português.**
- **Os dicionários do código são `.mjs`** (`export default {…}`), e não `.json` como dizia o desenho: o Worker e os testes dele, que correm no Node, importam-nos sem `with { type: 'json' }`.
- **Os comandos:**
  - o `wrangler` sempre com `--config ./wrangler.toml`, e o `--dry-run` antes;
  - nunca duas baterias de testes ao mesmo tempo no mesmo repositório;
  - `git status` antes de cada commit, e juntar ficheiro a ficheiro (nunca `git add -A`);
  - cada mensagem de commit acaba com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Os testes:**
  - o site: `PYTHON=/usr/bin/python3 node scripts/testar.mjs` (passa com «exit 0» e sem «✗»);
  - o Worker: `cd worker/encomendas && npm test` (`# fail 0`);
  - as regras do painel: `cd ../franjakids-painel && node scripts/test-regras.mjs` (`falhou=0`).

## O que rever com atenção

1. **Um carrinho guardado antes da mudança** (linhas sem «Língua da frase») continua a encomendar: o `site.js` e o Worker tomam «Português», o primeiro valor sem acréscimo (Tarefas 2 e 7).
2. **Um texto em português mudado depois de traduzido** mostra o português nas outras línguas, e nunca a tradução antiga (Tarefas 1 e 4).
3. **Um pedido sem `lingua`** (o `site.js` antigo, em cache) ou com uma inventada é tratado como português (Tarefa 8).
4. **Mudar de língua com o carrinho cheio:** as mesmas linhas, com os valores em português guardados, passam a mostrar-se na língua nova, com as ligações para os produtos nessa língua (Tarefa 7).
5. **A dona grava no painel**, que ainda não mostra as traduções: o `i18n`, a `frase` e o `estampado` ficam no ficheiro (Tarefa 9).

---

### Tarefa 1: As bases das línguas

**Ficheiros:**
- Criar: `src/i18n/frases.mjs`, `src/i18n/en.mjs`, `src/i18n/fr.mjs`, `src/i18n/conteudo.mjs`, `content/i18n/glossario.json`
- Testes: `scripts/testar.mjs` (secção nova «línguas», a seguir às regras)

**Interfaces:**
- **Produz, em `src/i18n/frases.mjs`** (sem dependências do Node: o Worker importa-o):
  - `LINGUAS = ['pt','en','fr']`;
  - `PREFIXO = { pt: '', en: '/en', fr: '/fr' }`;
  - `HTML_LANG = { pt: 'pt-PT', en: 'en', fr: 'fr' }`;
  - `OG_LOCALE = { pt: 'pt_PT', en: 'en_GB', fr: 'fr_FR' }`;
  - `NOMES_LINGUAS = { pt: 'Português', en: 'English', fr: 'Français' }`;
  - `linguaValida(x) → 'pt'|'en'|'fr'` (qualquer outra coisa → `'pt'`);
  - `frase(dicionario, pt, vars = {}) → string`: uma tradução em falta ou vazia dá o português; troca cada `{nome}` por `vars.nome`;
  - `criarFrases(lingua) → (pt, vars) => string`, com o `en.mjs` ou o `fr.mjs` (no `'pt'`, um dicionário vazio).
- **Produz `src/i18n/en.mjs` e `fr.mjs`:** `export default { '<português>': '<tradução>' }`. Começam com as chaves dos testes e crescem em cada tarefa.
- **Produz, em `src/i18n/conteudo.mjs`** (o gerador e os scripts; usa `node:crypto`):
  - `hashDoTexto(pt) → string`: o sha256 hex de `pt.trim()`, os 12 primeiros caracteres;
  - `traducaoDe(obj, chave, pt, lingua) → string|null`;
  - `emLingua(obj, chave, pt, lingua) → string`.
  - `obj.i18n[lingua][chave]` tem a forma `{ t, h, auto }`.
- **Produz `content/i18n/glossario.json`:**
  - `{ "manter": ["Body", "Babygrow", "T-shirt", "Sweatshirt", "Box Franja", "Franja Kids", "Baby 2027", "Mini", "Dad"], "fixas": { "Babete": { "en": "Bib", "fr": "Bavoir" }, "Manta": { "en": "Blanket", "fr": "Couverture" } } }`;
  - as `fixas` crescem na Tarefa 10.

- [ ] **Passo 1: Escrever os testes que falham**

```js
const GLOSSARIO = JSON.parse(fs.readFileSync(path.join(RAIZ, 'content/i18n/glossario.json'), 'utf8'));
teste('línguas: frase() troca os marcadores, e sem tradução (ou vazia) fica o português', async () => {
  const { frase, criarFrases, linguaValida } = await import('../src/i18n/frases.mjs');
  assert.equal(frase({ 'Faltam {valor} para portes grátis.': '{valor} left for free shipping.' }, 'Faltam {valor} para portes grátis.', { valor: '40,10 €' }), '40,10 € left for free shipping.');
  assert.equal(frase({}, 'Olá {nome}', { nome: 'Ana' }), 'Olá Ana');
  assert.equal(frase({ 'Olá': '' }, 'Olá'), 'Olá');
  assert.equal(criarFrases('pt')('Carrinho'), 'Carrinho');
  assert.equal(linguaValida('fr'), 'fr'); assert.equal(linguaValida('de'), 'pt'); assert.equal(linguaValida(undefined), 'pt');
});
teste('línguas: a tradução do conteúdo só vale se o hash for o do português de hoje', async () => {
  const { hashDoTexto, traducaoDe, emLingua } = await import('../src/i18n/conteudo.mjs');
  const p = { nome: 'Manta de Malha', i18n: { en: { nome: { t: 'Knitted Blanket', h: hashDoTexto('Manta de Malha'), auto: true } } } };
  assert.equal(hashDoTexto(' Manta de Malha '), hashDoTexto('Manta de Malha'));
  assert.equal(hashDoTexto('x').length, 12);
  assert.equal(traducaoDe(p, 'nome', p.nome, 'en'), 'Knitted Blanket');
  assert.equal(emLingua(p, 'nome', 'Manta de Malha 90 cm', 'en'), 'Manta de Malha 90 cm', 'o português mudou: mostra o português');
  assert.equal(emLingua(p, 'nome', p.nome, 'fr'), 'Manta de Malha', 'sem francês: o português');
});
teste('línguas: os dicionários guardam os nomes do glossário, os marcadores e a tipografia francesa', async () => {
  const EN = (await import('../src/i18n/en.mjs')).default, FR = (await import('../src/i18n/fr.mjs')).default;
  for (const [l, d] of Object.entries({ en: EN, fr: FR })) for (const [pt, t] of Object.entries(d)) {
    for (const nome of GLOSSARIO.manter) if (new RegExp(`\\b${nome}\\b`).test(pt)) assert.match(t, new RegExp(`\\b${nome}\\b`), `${l}: ${pt}`);
    for (const m of pt.match(/\{\w+\}/g) || []) assert.ok(t.includes(m), `${l}: «${pt}» perdeu o ${m}`);
  }
  for (const t of Object.values(FR)) assert.doesNotMatch(t, / [!?:;»]|« /, `fr: «${t}» sem o espaço inseparável`);
});
```

- [ ] **Passo 2: Correr e ver falhar**
  - Correr: `PYTHON=/usr/bin/python3 node scripts/testar.mjs`.
  - Esperado: os três testes novos com «✗» (os módulos e o glossário não existem).
- [ ] **Passo 3: Escrever os quatro módulos e o glossário.**
- [ ] **Passo 4: Correr e ver passar:** os testes novos com «✓», nenhum «✗», «exit 0».
- [ ] **Passo 5: Commit**
  - `git add src/i18n content/i18n/glossario.json scripts/testar.mjs`.
  - Mensagem: «Línguas: as bases (frases por língua, traduções do conteúdo com hash, glossário)».

---

### Tarefa 2: A frase estampada e a «Língua da frase» nas regras

**Ficheiros:**
- Modificar `src/lib/regras.mjs`:
  - `CAMPOS_ARTIGO` (l. ~98), `NOMES_CAMPOS` e `TAMANHOS`;
  - `opcoesDe` (l. ~365) e `conferirEscolha` (l. ~510);
  - os textos de `problemasDoArtigo` (l. ~810, onde está o do `resumo`).
- Copiar para `../franjakids-painel/estatico/js/regras.js`.
- Testes:
  - `scripts/testar.mjs` (regras);
  - `worker/encomendas/test/contas.test.mjs` e `worker/encomendas/test/ajuda.mjs` (`PRODUTOS_DE_ENSAIO`).

**Interfaces:**
- **O produto:**
  - `frase`: texto opcional, até `TAMANHOS.frase = 160` caracteres e numa linha. É a frase estampada, em português, tal como vem impressa.
  - `frase` entra em `CAMPOS_ARTIGO` (a seguir a `'resumo'`) e em `NOMES_CAMPOS` (`'Frase estampada'`).
  - Os grupos de `opcoes` podem ter `estampado: true`.
- **Produz:**
  - `GRUPO_LINGUA_DA_FRASE = 'Língua da frase'`;
  - `LINGUAS_DA_FRASE = ['Português', 'Français', 'English']`: os valores canónicos são o nome de cada língua na própria língua. O desenho mostra-os assim («Português · Français · English»), e assim não precisam de tradução, nem no site nem nos emails à loja.
  - `temFraseEstampada(a) → bool`: `frase` com texto, ou algum grupo com `estampado: true`.
- **`opcoesDe(a)`:**
  - quando `temFraseEstampada(a)` e ainda não há um grupo com o nome `'Língua da frase'`, junta no fim `{ nome: 'Língua da frase', valores: LINGUAS_DA_FRASE.map((nome) => ({ nome, suplemento: 0 })) }`;
  - mantém o `estampado: true` dos grupos.
  - O catálogo publicado leva `R.opcoesDe(a)` (`src/build.mjs`, l. 73), e o Worker corre `opcoesDe` outra vez sobre ele: tem de dar o mesmo.
- **`conferirEscolha`:**
  - a escolha que falte vale o primeiro valor sem acréscimo, o contrato de hoje: é o «Português»;
  - um valor diferente de `'Português'` no grupo `'Língua da frase'` marca `personalizada: true`. O grupo reconhece-se pelo nome, porque o produto publicado não leva a `frase`.
  - a linha leva `'Língua da frase: Français'` (ou `English`) nas `escolhas`, menos quando é o português, que não se escreve.

- [ ] **Passo 1: Escrever os testes que falham** (em `scripts/testar.mjs`)

```js
teste('frase estampada: um produto com frase ganha «Língua da frase» (sem acréscimo), e uma vez só', () => {
  const a = { ...produto('box-franja'), frase: 'Vais ser avó' };
  const g = R.opcoesDe(a).at(-1);
  assert.equal(g.nome, 'Língua da frase');
  assert.deepEqual(g.valores.map((v) => [v.nome, v.suplemento]), [['Português', 0], ['Français', 0], ['English', 0]]);
  assert.deepEqual(R.opcoesDe({ ...a, opcoes: R.opcoesDe(a) }), R.opcoesDe(a), 'o catálogo publicado passa duas vezes por opcoesDe');
  assert.equal(R.opcoesDe({ ...produto('box-franja'), frase: '' }).some((x) => x.nome === 'Língua da frase'), false);
  const marcado = R.opcoesDe({ ...produto('box-franja'), opcoes: [{ nome: 'Texto', estampado: true, valores: [{ nome: 'A' }, { nome: 'B' }] }] });
  assert.equal(marcado.find((x) => x.nome === 'Texto').estampado, true);
  assert.equal(marcado.at(-1).nome, 'Língua da frase');
});
teste('frase estampada: em francês ou inglês é personalizada; sem escolha (carrinho antigo) é o português, que não se escreve', () => {
  const a = { ...produto('manta-remalhada'), frase: 'O meu primeiro Natal' };
  const pt = R.conferirEscolha(a, { cor: 'Areia' }, cat);
  assert.deepEqual([pt.ok, pt.personalizada], [true, false]);
  assert.ok(!pt.escolhas.some((e) => e.startsWith('Língua da frase')));
  const fr = R.conferirEscolha(a, { cor: 'Areia', opcoes: { 'Língua da frase': 'Français' } }, cat);
  assert.deepEqual([fr.ok, fr.personalizada, fr.unidade_cents], [true, true, pt.unidade_cents]);
  assert.ok(fr.escolhas.includes('Língua da frase: Français'));
  const publicado = { ...produto('manta-remalhada'), opcoes: R.opcoesDe(a) };
  assert.equal(R.conferirEscolha(publicado, { cor: 'Areia', opcoes: { 'Língua da frase': 'English' } }, cat).personalizada, true, 'sem a frase (o catálogo publicado): pelo nome do grupo');
  assert.equal(R.conferirEscolha(a, { cor: 'Areia', opcoes: { 'Língua da frase': 'Deutsch' } }, cat).ok, false);
});
teste('frase estampada: com mais de 160 caracteres, ou em duas linhas, avisa', () => {
  for (const frase of ['x'.repeat(161), 'uma\nduas']) {
    const p = R.problemasDoArtigo({ ...produto('manta-remalhada'), frase }, { nome: 'manta-remalhada.json', catalogo: cat });
    assert.ok(p.some((x) => x.campo === 'frase' && x.classe === 'avisa'), JSON.stringify(frase));
  }
});
```

  - No Worker:
    - num produto de `PRODUTOS_DE_ENSAIO` (`test/ajuda.mjs`), juntar o grupo «Língua da frase» às `opcoes`, tal como o catálogo publicado o leva;
    - em `test/contas.test.mjs`, nas linhas que o `fazerContas` devolve:
      - uma linha com `opcoes: { 'Língua da frase': 'English' }` sai com `personalizada: true`;
      - uma sem essa escolha sai com `personalizada: false`, e sem «Língua da frase» nas `escolhas`.

- [ ] **Passo 2: Correr e ver falhar**
  - O site: os testes novos com «✗».
  - O Worker: `npm test`, com `# fail` acima de 0.
- [ ] **Passo 3: Implementar nas regras**
  - A validação da `frase` é como a do `resumo` (`texto('frase', TAMANHOS.frase)`), mas numa linha.
- [ ] **Passo 4: Copiar as regras e correr os três**
  - `cp src/lib/regras.mjs ../franjakids-painel/estatico/js/regras.js`
  - O site com «exit 0», o Worker com `# fail 0`.
  - No painel, a bateria inteira (`PYTHON=/usr/bin/python3 node scripts/testar-tudo.mjs`, todas as linhas com «✓»), e não só as regras: o `CAMPOS_ARTIGO` mexe no formulário do produto.
- [ ] **Passo 5: Commits**
  - No site: `src/lib/regras.mjs`, `scripts/testar.mjs`, `worker/encomendas/test/contas.test.mjs` e `worker/encomendas/test/ajuda.mjs`.
  - No painel: `estatico/js/regras.js`.
  - Mensagem: «Frase estampada e «Língua da frase» (em francês ou inglês é personalizada)».

---

### Tarefa 3: O gerador nas três línguas (o esqueleto: endereços, `<head>`, topo, menu e rodapé)

**Ficheiros:**
- Criar: `src/i18n/contexto.mjs`
- Modificar:
  - `src/build.mjs`: a lista de páginas (l. ~86–113) passa a um ciclo `for (const lingua of LINGUAS)`;
  - `src/layout.mjs`: a função `pagina`, o topo, o menu e o rodapé;
  - `src/paginas.mjs` e `src/textos.mjs`: só as ligações para páginas, que passam a `L.url` (e `paginasDeTexto` passa a receber `L`, com a assinatura `paginasDeTexto(loja, L)` da Tarefa 5). Os textos ficam para as Tarefas 4 e 5, mas o terceiro teste só passa com todas as ligações já na língua.
- Testes: `scripts/testar.mjs`

**Interfaces:**
- **Consome** a Tarefa 1: `LINGUAS`, `PREFIXO`, `HTML_LANG`, `OG_LOCALE`, `criarFrases` e `emLingua`.
- **Produz o contexto de língua** `L = { lingua, t, c, url, prefixo }`, criado por `criarContextoDeLingua(lingua)` em `src/i18n/contexto.mjs`:
  - `t(pt, vars)` são as frases do código;
  - `c(obj, chave, pt)` é o conteúdo, com `emLingua`;
  - `url(caminho)` dá `BASE + PREFIXO[lingua] + caminho`, só para páginas. Para `/assets/`, `/media/` e os outros ficheiros, fica o `url()` de `src/util.mjs`, sem língua.
- **As páginas:**
  - cada função de página recebe `ctx.L` e devolve o `caminho` sem prefixo;
  - o gerador escreve em `PREFIXO[lingua] + caminho`.
- **`pagina({ ..., L, caminho })`:**
  - escreve `<html lang="${HTML_LANG[L.lingua]}">`, o canónico da própria língua e `<meta property="og:locale">`;
  - escreve três `<link rel="alternate" hreflang>` (pt-PT, en, fr) e um `x-default`, que aponta para o português;
  - escreve `<body … data-lingua="${L.lingua}">`, que o `site.js` lê na Tarefa 7;
  - escreve, no topo, `<nav class="linguas" aria-label="${L.t('Língua')}">` com «PT · EN · FR». Cada ligação leva ao mesmo `caminho` na outra língua, e a da página leva `aria-current="true"`.
- **Os textos do menu e do rodapé** passam por `L.t`. As traduções juntam-se ao `en.mjs` e ao `fr.mjs` nesta tarefa.

- [ ] **Passo 1: Escrever os testes que falham** (na construção de pré-visualização que já existe)

```js
teste('línguas: cada página existe em /en/ e /fr/, com o lang, o canónico e os hreflang recíprocos', () => {
  for (const [rel, lang, pref] of [['index.html', 'pt-PT', ''], ['en/index.html', 'en', '/en'], ['fr/index.html', 'fr', '/fr']]) {
    const h = pagina(rel);
    assert.match(h, new RegExp(`<html lang="${lang}">`));
    assert.match(h, new RegExp(`<body[^>]* data-lingua="${pref ? pref.slice(1) : 'pt'}"`));
    assert.match(h, new RegExp(`<link rel="canonical" href="https://renatovalente5.github.io/franjakids${pref}/">`));
    for (const [hl, p] of [['pt-PT', ''], ['en', '/en'], ['fr', '/fr'], ['x-default', '']]) assert.match(h, new RegExp(`<link rel="alternate" hreflang="${hl}" href="https://renatovalente5.github.io/franjakids${p}/">`));
  }
  assert.ok(fs.existsSync(path.join(SAIDA, 'en/produtos/babygrow-com-nome/index.html')));
  assert.ok(fs.existsSync(path.join(SAIDA, 'fr/carrinho/index.html')));
});
teste('línguas: o «PT · EN · FR» do topo leva à mesma página na outra língua', () => {
  const nav = pagina('en/produtos/babygrow-com-nome/index.html').match(/<nav class="linguas"[\s\S]*?<\/nav>/)[0];
  assert.match(nav, /href="\/franjakids\/produtos\/babygrow-com-nome\/"[^>]*>PT</);
  assert.match(nav, /href="\/franjakids\/en\/produtos\/babygrow-com-nome\/" aria-current="true"[^>]*>EN</);
  assert.match(nav, /href="\/franjakids\/fr\/produtos\/babygrow-com-nome\/"[^>]*>FR</);
});
teste('línguas: numa página em inglês, as ligações para as páginas do site ficam em inglês (menos o «PT · EN · FR»)', () => {
  for (const [f, h] of paginas().filter(([f]) => f.startsWith('en/'))) {
    const corpo = h.slice(h.indexOf('<body')).replace(/<nav class="linguas"[\s\S]*?<\/nav>/, '');
    const fora = [...corpo.matchAll(/href="(\/franjakids\/[^"#?]*)"/g)].map((m) => m[1])
      .filter((u) => !/^\/franjakids\/(assets|media)\//.test(u) && !u.startsWith('/franjakids/en/'));
    assert.deepEqual(fora, [], f);
  }
});
```

  - Os testes do menu e do rodapé que já existem continuam a passar em `index.html`.
  - Junta-se um igual para `en/index.html`, com os mesmos nomes em inglês (por exemplo «Our story», «How it works», «Shipping and delivery times»).

- [ ] **Passo 2: Correr e ver falhar.**
- [ ] **Passo 3: Implementar o ciclo, o `L`, a `pagina` e o seletor**, com as frases do menu e do rodapé no `en.mjs` e no `fr.mjs`.
- [ ] **Passo 4: Correr e ver passar** (os testes antigos também).
- [ ] **Passo 5: Commit**: «Línguas: o site em /en/ e /fr/ (o esqueleto, o topo e o rodapé)».

---

### Tarefa 4: As páginas nas três línguas

**Ficheiros:**
- Modificar `src/paginas.mjs`:
  - todas as frases passam por `ctx.L.t`, e o conteúdo da loja por `ctx.L.c`;
  - as funções são `inicio`, `listas`, `produto`, `carrinho`, `finalizar`, `obrigado`, `procurar`, `sobre` e `naoEncontrada`;
  - o produto ganha a frase com o significado e as notas da «Língua da frase».
- Modificar `worker/www.js` (l. 65): a regra da página de erro pedida pelo nome passa a valer também para `/en/404`, `/en/404.html`, `/fr/404` e `/fr/404.html`.
  - O alojamento (`wrangler.jsonc`, `not_found_handling: "404-page"`) já serve o `404.html` mais perto do endereço, por isso um endereço que falte em `/en/` mostra o `/en/404.html`.
- Testes: `scripts/testar.mjs`

**Interfaces:**
- **Consome** a Tarefa 3 (`ctx.L`) e a Tarefa 2 (`temFraseEstampada`, `GRUPO_LINGUA_DA_FRASE`).
- **As chaves do conteúdo** (as mesmas nas Tarefas 7 e 10):
  - **produto:**
    - `nome`, `resumo`, `frase` (o significado), `detalhes.<n>`;
    - `personalizacao.rotulo`, `personalizacao.pista`, `personalizacao.opcional`;
    - `opcoes.<grupo>` e `opcoes.<grupo>.<valor>`;
  - **catálogo:**
    - `seccoes.<id>.nome`, `seccoes.<id>.frase`;
    - `seccoes.<id>.<item>.nome`, `seccoes.<id>.<item>.frase`;
    - `tamanhos.<id>.nome`, `tamanhos.<id>.<valor>`, `cores.<nome>`;
  - **loja:** `slogan`, `descricao`, `producao`, `preparacao`, `entrega.<zona>.nome`;
  - **fotografia** (dentro de cada uma, em `fotos.json`): `alt`.
- **A página de um produto com frase:**
  - em inglês e francês, debaixo do título: `<p class="ficha__frase"><span lang="pt-PT">«<frase>»</span> (<significado>)</p>`;
  - o grupo «Língua da frase»: o nome passa por `L.t` («Phrase language», «Langue de la phrase»), e os valores não se traduzem;
  - debaixo do grupo, nas três línguas, a nota (a chave do dicionário): «Em francês ou inglês, fazemos a frase traduzida e mandamos-te a pré-visualização pelo WhatsApp ou Instagram antes de produzir. Assim, a peça não tem troca nem devolução por desistência.»
  - em inglês e francês, se o produto tiver personalização, debaixo do campo (o desenho, §4, «as pistas»): «O texto entra numa frase em português. Para a teres em francês ou inglês, escolhe a língua em «Língua da frase».»

- [ ] **Passo 1: Escrever os testes que falham**

```js
teste('línguas: a página de um produto em inglês, com o conteúdo traduzido, e o português quando falta ou mudou', async () => {
  const { hashDoTexto } = await import('../src/i18n/conteudo.mjs');
  repor();
  mexer('produtos/manta-remalhada.json', (o) => {
    o.frase = 'O meu primeiro Natal';
    o.i18n = { en: {
      nome: { t: 'Knitted blanket', h: hashDoTexto(o.nome), auto: true },
      frase: { t: 'My first Christmas', h: hashDoTexto(o.frase), auto: true },
      resumo: { t: 'Old summary', h: hashDoTexto('um resumo de antes'), auto: true } } };
  });
  assert.equal(construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']).status, 0);
  const en = pagina('en/produtos/manta-remalhada/index.html');
  assert.match(en, /<h1[^>]*>Knitted blanket<\/h1>/);
  assert.match(en, /<span lang="pt-PT">«O meu primeiro Natal»<\/span> \(My first Christmas\)/);
  assert.doesNotMatch(en, /Old summary/, 'resumo traduzido de um português antigo: fica o português');
  assert.match(en, />Phrase language</); assert.match(en, />Français</); assert.match(en, />English</);
  assert.match(pagina('produtos/manta-remalhada/index.html'), /<h1[^>]*>Manta remalhada<\/h1>/, 'o português não muda');
  assert.match(pagina('fr/produtos/manta-remalhada/index.html'), /<h1[^>]*>Manta remalhada<\/h1>/, 'sem francês: o português');
});
teste('línguas: os botões e os títulos de cada página, em inglês e em francês', () => {
  repor();
  assert.equal(construir(['--base=/franjakids', '--site=https://renatovalente5.github.io']).status, 0);
  const casos = [['produtos/babygrow-com-nome', 'Add to cart', 'Ajouter au panier'], ['carrinho', 'Go to checkout', 'Finaliser la commande'],
    ['obrigado', 'Thank you!', 'Merci !'], ['procurar', 'Search the shop', 'Rechercher dans la boutique']];
  for (const [p, en, fr] of casos) { assert.ok(pagina(`en/${p}/index.html`).includes(en), `en/${p}`); assert.ok(pagina(`fr/${p}/index.html`).includes(fr), `fr/${p}`); }
  assert.ok(pagina('en/404.html').includes('Page not found'));
});
```

  - Um teste novo ao `fetch` do `worker/www.js`, com um `ASSETS` falso que responde 200: `/en/404.html` e `/fr/404` respondem 404, como a `/404` de hoje (o teste da l. ~727 importa o mesmo módulo).
  - `en/sobre/index.html` tem «A nossa história» em inglês: o título «Our story» e o texto da loja traduzido (esta tarefa é dona da função `sobre` inteira).
  - Os testes de hoje da página inicial, do produto, do carrinho e do finalizar continuam a passar em português.

- [ ] **Passo 2: Correr e ver falhar.**
- [ ] **Passo 3: Implementar.** Os preços e os ids não mudam.
- [ ] **Passo 4: Correr e ver passar.**
- [ ] **Passo 5: Commit**: «Línguas: as páginas e a frase estampada com o significado».

---

### Tarefa 5: Os textos da loja e as páginas legais

**Ficheiros:**
- Modificar `src/textos.mjs`:
  - «Como funciona», «Como personalizar», «Envios e prazos», «Perguntas frequentes» e «Contactos», com o inglês e o francês ao lado do português;
  - o §4 dos termos em português ganha uma frase.
- «A nossa história» (`sobre`, em `src/paginas.mjs`) é da Tarefa 4.
- Criar:
  - `src/legal/en.mjs` e `src/legal/fr.mjs`: os termos, a privacidade, as trocas e devoluções e as informações legais, com os mesmos dados da loja;
  - `src/legal/origem.json`: o hash do texto português de cada página legal.
- Testes: `scripts/testar.mjs`

**Interfaces:**
- **`paginasDeTexto(loja, L)`:**
  - com `L.lingua === 'pt'`, devolve o que devolve hoje, mais a frase nova do §4;
  - com `en` ou `fr`, devolve as mesmas páginas com os textos traduzidos;
  - as páginas legais em `en` e `fr` vêm de `paginasLegais(loja, L)` em `src/legal/<l>.mjs`, com o mesmo `caminho` e `indexar: false`;
  - cada página legal em `en` e `fr` abre com «In case of any discrepancy, the Portuguese version prevails.» / «En cas de divergence, la version portugaise prévaut.»
- **A frase nova do §4 dos termos** (desenho, §4), depois da primeira frase: «Quando escolhe a frase em francês ou em inglês, fazemos a versão traduzida e enviamos-lhe a pré-visualização, pelo WhatsApp ou pelo Instagram, antes de produzir.»
- **A guarda dos legais é um teste em `scripts/testar.mjs`, e não uma verificação da construção:**
  - corre sobre o conteúdo de ensaio, com o `legal()`: o hash do texto (sem as etiquetas) de `/termos/`, `/privacidade/`, `/trocas-e-devolucoes/` e `/informacoes-legais/` em português tem de ser o de `src/legal/origem.json`;
  - quando falha, diz «O texto legal português mudou (<página>): rever src/legal/en.mjs e fr.mjs e atualizar src/legal/origem.json» e escreve os hashes novos.
  - Assim, o que muda o texto é o código (o `textos.mjs`, ou um `legal-comum` novo), e eu estou lá para rever as traduções.
  - Os dados que a dona muda no painel (a morada, os prazos, as zonas) nunca param o site: entram nas páginas em inglês e francês pelos mesmos campos.

- [ ] **Passo 1: Escrever os testes que falham**
  - Na produção de ensaio (com o `legal()`):
    - `en/termos/index.html` tem a nota de que prevalece o português, o NIF `123456789` e «14 days»;
    - `fr/termos/index.html` tem a nota, «14 jours» e «Vous disposez de 14 jours»;
    - `termos/index.html` tem a frase nova do §4.
  - Em modo online (mexer em `loja.json`: `pagamentos.modo = 'online'`), `en/perguntas-frequentes/index.html` tem «You can pay by MB WAY, Multibanco, card, Apple Pay or Google Pay».
  - A guarda dos legais, como acima.
- [ ] **Passo 2: Correr e ver falhar.**
- [ ] **Passo 3: Implementar e escrever as traduções**
  - No fim, escrever `src/legal/origem.json` com os hashes que o teste diz.
- [ ] **Passo 4: Correr e ver passar**
  - Mudar à mão uma palavra dos termos no `textos.mjs`: a guarda tem de falhar.
  - Desfazer a mudança.
- [ ] **Passo 5: Commit**: «Línguas: os textos da loja e as páginas legais em inglês e francês (prevalece o português)».

---

### Tarefa 6: O Google nas três línguas

**Ficheiros:**
- Modificar:
  - `src/seo.mjs`:
    - `SECCOES`, `TITULOS` e `TITULO_INICIO` ganham `en` e `fr`;
    - `ldSite`, `ldLoja`, `ldProduto` e `ldMigalhas` recebem `L`: `inLanguage` e os nomes traduzidos;
  - `src/build.mjs`: o sitemap.
- Testes: `scripts/testar.mjs`

**Interfaces:**
- **O `sitemap.xml`:**
  - cada página indexável aparece uma vez por língua;
  - cada `<url>` tem três `<xhtml:link rel="alternate" hreflang>` e um `x-default`.
- **O `robots.txt`** fica igual.
- **O `noindex`** vale nas três línguas para as páginas que já o têm.

- [ ] **Passo 1: Escrever os testes que falham**
  - Na produção (`--producao --site=https://franjakids.com`):
    - o sitemap tem `https://franjakids.com/en/produtos/…` e `/fr/…`, com os `xhtml:link` recíprocos;
    - o número de `<url>` é 3 × o dos endereços sem `/en/` nem `/fr/`.
  - O teste de SEO que já existe (títulos até 65 caracteres com « · Franja Kids», descrições de 50 a 160) passa também para `en` e `fr`.
  - O JSON-LD de `en/produtos/babygrow-com-nome/` tem `"inLanguage":"en"`.
- [ ] **Passo 2: Correr e ver falhar.**
- [ ] **Passo 3: Implementar.**
- [ ] **Passo 4: Correr e ver passar.**
- [ ] **Passo 5: Commit**: «Línguas: o sitemap, os títulos e os dados estruturados nas três línguas».

---

### Tarefa 7: O carrinho, o finalizar e a página «Obrigado» na língua da página

**Ficheiros:**
- Modificar:
  - `src/build.mjs`: escreve `assets/catalogo.en.json` e `assets/catalogo.fr.json`, a seguir ao `catalogo.json` (l. ~173);
  - `assets/js/site.js`.
- Testes: `scripts/testar.mjs` (a construção, e as funções do `site.js` tiradas com `pedaco()`, como o teste do `unidade` na l. ~830)

**Interfaces:**
- **`assets/catalogo.<l>.json`:**
  - `{ v: 1, lingua, frases: { '<pt>': '<tradução>' }, produtos: { <slug>: { nome, url, opcoes: { '<grupo pt>': { nome, valores: { '<valor pt>': '<tradução>' } } }, personalizacao: { rotulo, pista, opcional }, cores: { '<nome pt>': '<tradução>' }, tamanhos: { '<valor pt>': '<tradução>' } } }, zonas: { <id>: '<nome>' } }`;
  - o `url` de cada produto já leva o prefixo da língua;
  - no grupo «Língua da frase», só o `nome` se traduz;
  - `frases` leva só as do `site.js`. Para o gerador as encontrar, o `site.js` chama sempre `T('…')` com o texto entre plicas, e o gerador lê-as com `/\bT\('((?:[^'\\]|\\.)*)'/g`.
- **No `site.js`:**
  - `LINGUA = document.body.dataset.lingua || 'pt'`, e `PREFIXO_LINGUA` com o prefixo dela;
  - `T(pt, vars)`: o mesmo algoritmo de `frase()`, sobre `textos.frases`;
  - `textos` vem de `catalogo.<l>.json`, carregado com o `catalogo.json` quando `LINGUA !== 'pt'`;
  - as páginas a que o `site.js` leva (o `/obrigado/` das l. 663 e 815, e as outras) passam a `BASE + PREFIXO_LINGUA + …`; o `catalogo.json` e os outros ficheiros, não.
- **O carrinho:**
  - a mesma chave do armazenamento local, em todas as línguas;
  - guarda os valores em português e mostra-os pelas traduções: o nome, os grupos, os valores e a ligação para o produto;
  - em português, a linha não mostra «Língua da frase: Português»; em inglês e francês mostra-a sempre.
- **O finalizar:**
  - o aviso dos personalizados (l. 624) passa por uma função com nome, `semDesistencia(itens)`: verdadeira com um texto, ou com «Língua da frase» diferente de «Português»;
  - o `pedido` mandado para `/checkout` leva `lingua: LINGUA`.
- **A barra da primeira visita:**
  - só nas páginas em português;
  - aparece quando a primeira língua de `navigator.languages` que seja pt, en ou fr é en ou fr, e não há `franja:lingua` guardado;
  - diz «This site is also in English — English / Português» ou «Ce site existe aussi en français — Français / Português»;
  - não muda de página sozinha. Carregar numa das duas opções, ou no «PT · EN · FR», guarda `franja:lingua`;
  - o armazenamento local vai dentro de `try`.

- [ ] **Passo 1: Escrever os testes que falham**
  - **A construção:**
    - em `assets/catalogo.en.json`, `produtos['babygrow-com-nome'].url` é `/franjakids/en/produtos/babygrow-com-nome/`;
    - com a `frase` num produto (`mexer`), `opcoes['Língua da frase'].nome` é «Phrase language»;
    - `frases['Juntámos ao carrinho: {nome}.']` é «Added to cart: {nome}.».
  - **As funções do `site.js`:**
    - o `T` com o dicionário inglês dá «Cart, 2 items» para `T('Carrinho, {n} artigos', { n: 2 })`;
    - o `unidade` dá um preço, e não `null`, a uma linha guardada sem «Língua da frase» num produto cujos grupos publicados a têm;
    - `semDesistencia` é verdadeira com `[{ texto: 'Ana' }]` e com `[{ opcoes: { 'Língua da frase': 'English' } }]`, e falsa com `[{ opcoes: { 'Língua da frase': 'Português' } }]`;
    - o `pedido` leva `lingua: LINGUA`.
  - **Ligações sem língua:** `assert.doesNotMatch(SITE_JS, /\$\{BASE\}\/(obrigado|carrinho|finalizar|produtos)\//)`.
- [ ] **Passo 2: Correr e ver falhar.**
- [ ] **Passo 3: Implementar.**
- [ ] **Passo 4: Correr e ver passar.**
- [ ] **Passo 5: Commit**: «Línguas: o carrinho e o finalizar na língua da página».

---

### Tarefa 8: O Worker na língua do cliente

**Ficheiros:**
- Modificar, em `worker/encomendas/`:
  - `index.js`: o `checkout` lê `corpo.lingua` e devolve os erros nessa língua; a rota `/encomenda` traduz as linhas;
  - `encomenda.js`: grava `lingua`;
  - `stripe.js`: `criarSessao` (l. ~127) com o `locale`, os nomes traduzidos e os endereços de volta na língua;
  - `catalogo.js`: `lerTextosDaLingua`;
  - `email.js`: as frases do cliente por `frase()`, e as ligações dele na língua (`ligacaoDaEncomenda`, l. 100, e os termos e as trocas da `desistencia`, l. ~107).
- Testes: `worker/encomendas/test/checkout.test.mjs`, `email.test.mjs` e `encomenda-e-painel.test.mjs`

**Interfaces:**
- **Consome:**
  - `linguaValida`, `frase` e `PREFIXO` de `../../src/i18n/frases.mjs`;
  - os dicionários `../../src/i18n/en.mjs` e `fr.mjs`;
  - `assets/catalogo.<l>.json` (Tarefa 7).
- **Produz:**
  - `enc.lingua ∈ {'pt','en','fr'}`, por omissão `'pt'`;
  - `lerTextosDaLingua(env, lingua) → objeto|null`, com o mesmo `CACHE` de `lerCatalogo`. Com `'pt'` devolve `null` sem pedir nada, e um erro também dá `null`;
  - `traduzirLinhas(textos, linhas) → linhas`, com o `nome` e as `escolhas` traduzidos (`'Tamanho: 1 mês'` → `'Size: 1 month'`); o que não tiver tradução fica igual;
  - `siteDaLingua(env, lingua) = siteUrl(env) + PREFIXO[lingua]`.
- **A sessão da Stripe:**
  - `locale: enc.lingua`;
  - as linhas com os nomes traduzidos, e «Portes de envio» também;
  - `success_url: ${siteDaLingua}/obrigado/?…` e `cancel_url: ${siteDaLingua}/finalizar/?…`.
- **Os emails:**
  - os do cliente usam o dicionário de `enc.lingua`, as linhas traduzidas e as ligações na língua dele;
  - os da loja ficam como estão.
- **Os erros que o Worker devolve ao finalizar** saem pela `lingua` do corpo, quando é válida.

- [ ] **Passo 1: Escrever os testes que falham**
  - **Em `checkout.test.mjs`:**
    - um pedido com `lingua: 'en'` grava `enc.lingua === 'en'`;
    - a sessão da Stripe pedida leva `locale=en` e `success_url=https://renatovalente5.github.io/franjakids/en/obrigado/?…`;
    - um pedido sem `lingua` grava `'pt'`, com o `success_url` sem `/en`; um com `lingua: 'xx'` grava `'pt'`;
    - um erro (o total que não bate) com `lingua: 'fr'` vem em francês.
  - **Em `email.test.mjs`:**
    - com `enc.lingua: 'fr'`, o assunto do email ao cliente é o do dicionário francês para «Recebemos a tua encomenda {n}»;
    - o email à loja continua com «Nova encomenda»;
    - com o `catalogo.fr.json` simulado, as escolhas da linha saem traduzidas;
    - numa encomenda `en` com a linha «Língua da frase: English» (personalizada), o email ao cliente traz a frase da desistência em inglês e a ligação para `/en/trocas-e-devolucoes/`.
  - **Em `encomenda-e-painel.test.mjs`:** o `GET /encomenda` de uma encomenda `en` tem as linhas traduzidas.
- [ ] **Passo 2: Correr e ver falhar** (`npm test`).
- [ ] **Passo 3: Implementar**
  - Juntar ao `en.mjs` e ao `fr.mjs` as frases dos emails ao cliente e as dos erros, em «vous» no francês.
- [ ] **Passo 4: Correr e ver passar:** `# fail 0`, e os testes do site também, porque os dicionários cresceram.
- [ ] **Passo 5: Commit**: «Línguas: o Worker na língua do cliente (emails, Stripe, Obrigado)».

---

### Tarefa 9: O painel guarda as traduções e a frase

**Ficheiros:**
- Testes: `../franjakids-painel/scripts/test-painel-ecra.mjs` (um cenário novo, sobre os dados de onde o teste parte)
- Modificar o código do painel só se o cenário falhar.

**Interfaces:**
- Nada de novo: o painel mantém, ao gravar, as chaves que não edita.
- O ecrã do produto já parte de `structuredClone(x.a)` (`estatico/js/ecras/artigo.js`, l. 110). O risco está nas listas que o ecrã volta a montar, como a das escolhas (l. ~317).

- [ ] **Passo 1: Escrever o cenário que pode falhar**
  - Os dados de ensaio do teste ganham:
    - um produto com `frase`, `i18n` e um grupo de escolhas com `estampado: true`;
    - um `i18n` no catálogo, na loja e numa fotografia.
  - No painel:
    - mudar só o preço desse produto e gravar;
    - mudar o nome de uma categoria e gravar;
    - mudar um prazo nos dados da loja e gravar;
    - mudar a descrição dessa fotografia e gravar.
  - Cada JSON gravado mantém o `i18n` que tinha. O produto mantém também a `frase` e o `estampado: true`.
- [ ] **Passo 2: Correr:** `node scripts/test-painel-ecra.mjs`.
- [ ] **Passo 3: Corrigir o que se perder**, se se perder: o sítio que monta o objeto de novo passa a partir do que lá estava.
- [ ] **Passo 4: Correr outra vez:** `falhou=0`.
- [ ] **Passo 5: Commit no painel**: «Painel: grava sem perder as traduções, a frase estampada e a marca «estampado»».

---

### Tarefa 10: O conteúdo de hoje traduzido (no Claude) e as frases estampadas marcadas

**Ficheiros:**
- Criar: `scripts/i18n.mjs`
- Modificar:
  - `content/produtos/*.json`, `content/catalogo.json`, `content/loja.json` e `content/fotos.json`: o `i18n`, a `frase` e o `estampado`;
  - `content/i18n/glossario.json`: as `fixas` que forem aparecendo.
- Testes: `scripts/testar.mjs`

**Interfaces:**
- **Produz, em `src/i18n/conteudo.mjs`:** `textosTraduziveis(tipo, obj) → [{ chave, pt }]`, para `'produto'|'catalogo'|'loja'|'foto'`, com as chaves da Tarefa 4. Não entram os textos que são só nomes do `manter`.
- **`node scripts/i18n.mjs extrair <lingua> > falta.json`** lista o que falta ou mudou: `[{ ficheiro, chave, pt }]`.
- **`node scripts/i18n.mjs aplicar <lingua> traducoes.json`** escreve `{ t, h: hashDoTexto(pt), auto: true }` em cada ficheiro, e nunca toca numa tradução com `auto: false`.
- **`node scripts/i18n.mjs conferir`** constrói a produção numa pasta temporária e lista quatro coisas:
  1. o que falta traduzir;
  2. os textos com 12 ou mais caracteres que ficam em português numa página em inglês ou francês, tendo tradução válida;
  3. os nomes de produto traduzidos que perderam a frase estampada: a parte entre «», ou a `frase` quando o nome a tem;
  4. as traduções que mudaram um nome do `manter`.
  - Sai com 1 se houver alguma das três últimas; o que falta é só uma lista, porque um produto novo fica em português até à parte 2.
- **As regras das minhas traduções:**
  - o glossário (`manter` e `fixas`);
  - o francês em «vous», com a tipografia francesa;
  - na `frase`, o significado, e nunca a frase reescrita;
  - nas pistas da personalização que são pedaços da frase portuguesa, a pista traduz-se e o exemplo fica em português.

- [ ] **Passo 1: Escrever os testes que falham**
  - `textosTraduziveis('produto', produto('babygrow-com-nome'))` tem `nome`, `resumo`, `personalizacao.rotulo` e `personalizacao.opcional`.
  - `extrair` sobre o conteúdo de ensaio dá a lista completa.
  - `aplicar` escreve os hashes certos e respeita um `auto: false`.
  - Depois de `aplicar` uma tradução de ensaio, `/en/produtos/manta-remalhada/` mostra-a.
  - `conferir`, sobre o conteúdo de ensaio com três traduções estragadas de propósito (`mexer`), dá um caso de cada um dos últimos três tipos e sai com 1.
- [ ] **Passo 2: Correr e ver falhar.**
- [ ] **Passo 3: Escrever o script.**
- [ ] **Passo 4: Correr e ver passar; commit** do script, do `conteudo.mjs` e dos testes.
- [ ] **Passo 5: Marcar as frases estampadas**
  - Trazer primeiro o conteúdo de hoje, que é da loja e muda pelo painel: `git fetch origin && git merge origin/main` no ramo `linguas`.
  - Preencher a `frase` nos 38 produtos que a tenham, olhando para a primeira fotografia de cada um (`media/fotos/<id>.jpg`).
  - Marcar `estampado: true` nos grupos da lista do desenho, §4.
  - Commit: «Conteúdo: as frases estampadas marcadas».
- [ ] **Passo 6: Traduzir**
  - `extrair en` e `extrair fr`.
  - Traduzir tudo no Claude, com as regras acima.
  - `aplicar en` e `aplicar fr`.
  - `node scripts/i18n.mjs conferir`: «0» nas quatro listas.
  - Correr os testes do site: «exit 0».
  - `git fetch origin && git merge origin/main` outra vez, e commit dos ficheiros de `content/`, um a um, com a mensagem «Conteúdo: traduções em inglês e francês (feitas no Claude)».

---

### Tarefa 11: Provar e publicar

**Ficheiros:**
- Modificar `../_ferramentas/franjakids/pagar-ensaio.mjs`: aceita `LINGUA=en|fr`, que abre as páginas em `/en/` ou `/fr/` e espera a Stripe e a «Obrigado» nessa língua.

- [ ] **Passo 1: Todos os testes**
  - O site com «exit 0», o Worker com `# fail 0` e `node scripts/i18n.mjs conferir` com «0» nas quatro listas.
  - A bateria inteira do painel: `cd ../franjakids-painel && PYTHON=/usr/bin/python3 node scripts/testar-tudo.mjs`, com todas as linhas com «✓». Só uma bateria de cada vez.
- [ ] **Passo 2: Ver com os olhos**
  - Capturas (Playwright) de `/en/` e `/fr/`: a página inicial, um produto com frase, o carrinho e o finalizar, a 390 e a 1280 px.
  - Mandá-las ao Renato.
- [ ] **Passo 3: Uma compra de ponta a ponta no ensaio** (a Stripe de teste)
  - Primeiro, o Worker novo no ensaio: `npx wrangler deploy --config ./wrangler.toml --env ensaio --dry-run`, e depois sem `--dry-run`.
  - O `pagar-ensaio.mjs` usa o Worker de ensaio; o site de ensaio tem de ser construído a partir deste worktree (ver de que pasta o script o constrói).
  - `LINGUA=fr node pagar-ensaio.mjs cartao chromium`.
  - A Stripe abre em francês, a «Obrigado» abre em `/fr/` e em francês, e o email do cliente chega em francês.
- [ ] **Passo 4: Publicar, só depois do «sim» do Renato às capturas e ao ensaio, por esta ordem**
  - O painel: `npm run publicar` em `../franjakids-painel` (corre a bateria e publica).
  - O Worker: `npx wrangler deploy --config ./wrangler.toml --dry-run`, e depois sem `--dry-run`.
  - O site e o painel: juntar o ramo `linguas` ao `main` de cada repositório (antes, `git fetch origin && git merge origin/main`) e `git push`.
  - A ordem conta: o Worker novo aceita os pedidos do site antigo (sem `lingua`: português), e o site novo só chega quando o Worker já fala as três línguas.
- [ ] **Passo 5: Ver no ar**
  - `/en/`, `/fr/`, o sitemap, um produto com frase e o `catalogo.en.json`.
  - `NO_AR=1 LINGUA=en node pagar-ensaio.mjs explorar`: a Stripe a sério abre em inglês, e desiste-se sem pagar.
  - IndexNow com as páginas novas.
- [ ] **Passo 6: Anotar na memória** (`franja-kids-website.md`) o que ficou no ar e o que falta (a parte 2).
