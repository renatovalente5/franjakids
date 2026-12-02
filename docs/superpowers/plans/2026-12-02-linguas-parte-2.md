# Inglês e francês na Franja Kids, parte 2 (o painel): plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Objetivo:** no painel, a dona vê e muda as traduções de cada texto, e o que ela escrever ou mudar em português é traduzido pela IA da Cloudflare ao gravar.

**Arquitetura:**
- **As regras das traduções ficam nas regras partilhadas** (`src/lib/regras.mjs`, copiado byte a byte para o painel): que textos se traduzem, o hash (agora em JavaScript puro, igual no browser, no Worker e no Node), o limite de cada tradução e o «plano» do que vai à IA.
- **A IA corre no Worker do painel**, numa rota própria (`/admin/traducoes/traduzir`), que só traduz: recebe textos e devolve traduções validadas. O glossário lê-se do repositório do site.
- **O painel pede as traduções no «Gravar», antes do commit.** Ficam no mesmo commit que o português, e a publicação é uma só. Se a IA não responder, grava-se na mesma: o texto fica vazio e o site mostra o português.
- **O `i18n` de cada ficheiro é do modelo do painel** (`dados.js`). Os ecrãs copiam-no do rascunho, como já fazem com as fotografias, e só o mudam pela gaveta «EN · FR».

**Tecnologia:** Cloudflare Workers e Workers AI (binding `AI`) no painel; JavaScript sem bibliotecas no browser; Node (ESM) nas baterias, com o Playwright do Carimbo nos ecrãs.

**Desenho:** `docs/superpowers/specs/2026-12-01-linguas-design.md`, §2 «A regra ao gravar no painel», §4 «O que é estampado», §6 «O painel» e §7 «Nos testes do painel». A parte 1 está em `docs/superpowers/plans/2026-12-01-linguas-parte-1.md`.

**Onde se trabalha:** os worktrees `~/Websites/_worktrees/linguas-2/franjakids` e `~/Websites/_worktrees/linguas-2/franjakids-painel`, os dois no ramo `linguas-2`, com os `main` de 2 dez já juntos (o site 51867ad, o painel 256de29). Antes de cada tarefa, `git fetch` e, se o `main` avançou, juntá-lo no ramo. Nunca nas pastas principais.

## Restrições globais

- **A IA verdadeira nunca corre nos testes nem no ensaio:** o binding `AI` é sempre o de faz-de-conta (`scripts/lib/ia-de-ensaio.mjs`).
- **O modelo:**
  - `@cf/google/gemma-4-26b-a4b-it`, com `chat_template_kwargs: { enable_thinking: false }` e `temperature: 0.2`;
  - de reserva, `@cf/mistralai/mistral-small-3.1-24b-instruct`;
  - instruções em inglês (com instruções em português o modelo escreve em português: memória `ia-escreve-na-lingua-das-instrucoes`).
- **O tecto do dia:** `TRADUCOES_NEURONS = "2000"` no `wrangler.toml`. Os 10 000 neurons gratuitos são da conta toda.
- **Quando se pede à IA** (§2 do desenho):
  - um texto em inglês ou francês vazio;
  - um texto automático cujo português mudou;
  - uma tradução «editada» (`auto: false`) nunca vai à IA, nem as ferramentas lhe tocam.
- **Nunca se traduzem** os nomes de `manter` do glossário (`content/i18n/glossario.json`): ficam com as maiúsculas do original, e não se acrescentam (a lição da Picnic Club).
- **As formas:**
  - os valores dos grupos estampados ficam «português (significado)», por exemplo «Mamã (Mum)»;
  - a frase estampada (`frase`) traduz-se pelo significado;
  - num texto da loja, o que está entre «» fica em português, entre “ ” no inglês e « » no francês.
- **A voz:** o francês com «vous» e a tipografia francesa (U+00A0 antes de `! ? : ;` e por dentro das « »); o inglês britânico, com “ ” e ’.
- **O limite de uma tradução** é `2 × o limite do campo português + 20` (`limiteDaTraducao`). Cabem as de hoje: as três escolhas «Entre o … eu nasci» (73 caracteres; o valor tem 60), o nome de categoria em francês (57; o campo tem 50) e as pistas (156; o campo tem 100).
- **Uma tradução nunca pára a publicação nem esconde um produto:** os problemas das traduções são sempre `avisa`. Os lembretes (`lembrete: true`) não impedem de gravar.
- **Sem tradução que valha, o site mostra o português** (já é assim desde a parte 1). Uma editada cujo português mudou também: até a dona a confirmar.
- **As regras partilhadas:** `src/lib/regras.mjs` é copiado byte a byte para `estatico/js/regras.js` do painel, no mesmo passo em que muda.
- **Os textos para a dona:**
  - curtos, por «você», como o resto do painel;
  - na grafia nova («exatamente», «atual»);
  - sem nomes técnicos (nada de «hash», «i18n», «IA da Cloudflare»).
- **Os comandos:**
  - o `wrangler` sempre com `--config ./wrangler.toml`;
  - nunca duas baterias ao mesmo tempo no mesmo repositório;
  - antes da bateria do painel, as portas 9030 a 9059 livres (`lsof -nP -iTCP:9030-9059 -sTCP:LISTEN` sem nada): há outra sessão com um worktree do painel («acertos»);
  - nunca escrever o email da conta num comando: o `test-config` corre por `npm test config`, e não por `node scripts/test-config.mjs`;
  - `git status` antes de cada commit, e juntar ficheiro a ficheiro (nunca `git add -A`);
  - cada mensagem de commit acaba com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- **Os testes:**
  - o site: `PYTHON=/usr/bin/python3 node scripts/testar.mjs` (hoje 105, e «exit 0»);
  - o Worker das encomendas: `cd worker/encomendas && npm test` (importa as regras; hoje `# pass 141`, `# fail 0`);
  - uma bateria do painel: `SITE_PASTA=~/Websites/_worktrees/linguas-2/franjakids node scripts/test-<nome>.mjs` (`falhou=0`);
  - os ecrãs: `PLAYWRIGHT=~/Websites/carimbo/node_modules/playwright PYTHON=/usr/bin/python3 SITE_PASTA=… SO='<expressão>' node scripts/test-painel-ecra.mjs`;
  - todas as do painel: `PLAYWRIGHT=… PYTHON=/usr/bin/python3 SITE_PASTA=… npm test` (cerca de 40 minutos, em fundo).

## O que rever com atenção

1. **A dona escreve enquanto o painel traduz** («A traduzir…» demora uns segundos): a tradução de um português que já mudou não pode ficar gravada como válida (Tarefa 4).
2. **Gravar só o preço de um produto já traduzido** não pode chamar a IA, nem mudar o `i18n` do ficheiro (Tarefa 4).
3. **Mudar o nome de um valor com tradução escrita pela dona** não a perde: fica «a rever» (Tarefas 1 e 5).
4. **A IA em baixo, lenta ou sem tecto:** grava-se na mesma, o texto fica sem tradução e o site mostra o português (Tarefas 3, 4 e 5).
5. **«Copiar de outro produto»** traz escolhas que já têm tradução noutro produto: reaproveita-se, sem IA (Tarefa 4).

---

### Task 1: As traduções nas regras partilhadas (site)

**Ficheiros:**
- Modificar: `src/lib/regras.mjs`. Uma secção nova, «As traduções do conteúdo», a seguir à da frase estampada. Mudam também `mudancasBloqueadas` e as quatro funções `problemas…`.
- Modificar: `src/i18n/conteudo.mjs`. Reexporta das regras, sem `node:crypto`, e guarda só o que lê ficheiros.
- Testes: `scripts/testar.mjs`.

**Interfaces:**
- Consome: `TAMANHOS`, `personalizacaoDe`, `opcoesDe`, `coresDe`, `GRUPO_LINGUA_DA_FRASE` e `CHAVE_DAS_TRADUCOES` (já existem).
- Produz:
  - `LINGUAS_DAS_TRADUCOES = Object.freeze(['en', 'fr'])`.
  - `sha256hex(texto: string): string`, em JavaScript puro e síncrono (o de `~/Websites/picnic-club-painel/estatico/js/traduziveis.js`, já comparado com o `node:crypto`).
  - `hashDoTexto(pt): string` = `sha256hex(String(pt).trim()).slice(0, 12)`. Dá exatamente os `h` que já estão gravados.
  - Passam do `conteudo.mjs` para aqui, iguais: `traducaoDe(obj, chave, pt, lingua)`, `nomeNoTexto(texto, nome)`, `eTraduzivel(pt, manter)` (aqui `manter` é obrigatório) e `coresDosProdutos(produtos)`.
  - `textosDoConteudo(tipo, obj, coresExtra = []): Unidade[]`, com `Unidade = { chave, pt, campo, modo, caminho }`:
    - `chave`: a mesma de hoje (`nome`, `detalhes.0`, `opcoes.<grupo>.<valor>`, `seccoes.<s>.<i>.frase`…), pela mesma ordem e sem repetir uma chave;
    - `campo`: a chave de `TAMANHOS` do campo português: `nome`, `resumo`, `fraseEstampada`, `detalhe`, `rotulo`, `pista`, `opcional`, `opcaoNome`, `valorNome`, `seccaoNome`, `itemNome`, `frase`, `tamanhoValor`, `corNome`, `slogan`, `descricao`, `producao`, `preparacao`, `prazo`, `zonaNome` ou `alt`;
    - `modo`: `'frase'` (a `frase` do produto), `'estampado'` (um valor de um grupo com `estampado: true`) ou `'texto'`;
    - `caminho`: onde está o português no ficheiro, com os índices do ficheiro (os de antes da limpeza do `opcoesDe`): `detalhes.2`, `personalizacao.pista`, `opcoes.1.nome`, `opcoes.1.valores.0.nome`, `seccoes.3.itens.2.frase`, `tamanhos.body.valores.4`, `entrega.zonas.1.nome`, `alt`; `cores` numa cor da paleta; `null` numa cor que só um produto usa.
    - A «Língua da frase» continua de fora.
  - `textosTraduziveis(tipo, obj, manter, coresExtra = [])` = as unidades com `eTraduzivel(pt, manter)`.
  - `limiteDaTraducao(campo): number` = `2 * TAMANHOS[campo] + 20`.
  - `planoDasTraducoes(tipo, antes, depois, { manter, coresExtra = [], memoria = null })`, que devolve `{ i18n, pedidos, desatualizadas, unidades }`:
    - `i18n`: `{ en: { [chave]: { t, h, auto } }, fr: {…} }`, o que se grava antes da IA. As entradas que já estavam ficam no lugar delas, e as novas entram no fim;
    - `pedidos`: `[{ lingua, chave, pt, modo, max }]`, com `max = limiteDaTraducao(campo)`;
    - `desatualizadas`: `[{ lingua, chave, pt, t }]`;
    - `unidades`: as `Unidade` com `en` e `fr` = `{ estado, t }`, e `estado` igual a `'automatica'`, `'editada'`, `'desatualizada'` ou `'por-traduzir'`;
    - `memoria(lingua, modo, h)` devolve um texto ou `null`.
  - `problemasDasTraducoes(tipo, obj, { coresExtra = [] } = {})`, que devolve `[{ regra, lingua, chave, caminho, mensagem, lembrete? }]`.

**O plano, para cada unidade e cada língua** (`h = hashDoTexto(pt)`, `e = depois.i18n?.[lingua]?.[chave]`); vale a primeira regra que servir:
1. `e` com `t === ''` (a dona apagou a tradução no painel): pedido.
2. `e` com `t` e com `e.h === h`: fica. É «editada» se `auto === false`, e «automática» se não.
3. Há no mesmo objeto outra entrada com o mesmo `h`, com `t`, de uma chave do mesmo `modo` (primeiro nas de `depois`, depois nas de `antes`): passa para esta chave, com o `auto` dela. Assim, reordenar, tirar ou repetir uma linha nunca vai à IA. O `modo` de uma chave vem das unidades de `depois` ou, se ela já não for texto, das de `antes`.
4. Não há `e`, e em `antes` o mesmo `caminho` tinha outro nome, que já não existe em `depois`, com uma entrada `auto: false`: essa entrada passa para esta chave, e fica desatualizada. Vale só para `opcoes.<i>.nome`, `opcoes.<i>.valores.<j>.nome` e `tamanhos.<conjunto>.valores.<j>`. É o nome que a dona corrigiu: a tradução dela não se perde.
5. `e` com `auto === false` (e outro `h`): fica, desatualizada.
6. `memoria(lingua, modo, h)` dá um texto: fica `{ t, h, auto: true }`.
7. Senão, é um pedido, e não fica entrada.
- As entradas de chaves que já não são unidades saem.

**Os problemas** (sempre `avisa`, nunca `bloqueia` nem `neutraliza`):
- `forma`: o `i18n` não é um objeto, uma língua não é um objeto, ou uma entrada sem `t` em texto, sem `h` de 12 hexadecimais ou sem `auto` booleano. Mensagem: «As traduções deste produto não estão gravadas como deve ser. Só o Renato as pode corrigir.» («desta categoria», «dos dados da loja», «desta fotografia»).
- `tamanho`: «A tradução em inglês de «…» tem mais de N caracteres.»
- `controlo`: «A tradução em francês de «…» tem caracteres invisíveis (ex.: uma mudança de linha). Escreva-a outra vez.» Usa as mesmas regras de linha do campo português: o resumo deixa mudar de linha.
- `desatualizada` (`lembrete: true`): «A tradução em inglês de «…» foi escrita para outro português: veja se ainda está certa. Até lá, o site mostra o português.»
- As chaves dos problemas:
  - `artigo:<slug>:i18n:<lingua>:<chave até 80>:<regra>`;
  - `loja:i18n:…`, `catalogo:i18n:…` e `fotos:<nome>:i18n:<lingua>:alt:<regra>`.
- O `campo` do problema é o `caminho` da unidade: o painel leva o foco ao campo português, onde está a gaveta.
- Uma entrada de uma chave que já não é texto não dá problema (o painel tira-a ao gravar).
- O `problemas()` passa ao catálogo as `coresExtra` (`coresDosProdutos` dos produtos que tem).

**`mudancasBloqueadas`:**
- deixa mudar `CHAVE_DAS_TRADUCOES` num produto (`'artigo'`);
- na loja e no catálogo, deixa-a entrar quando o ficheiro ainda não a tem.

- [ ] **Passo 1: Escrever os testes que falham**, em `scripts/testar.mjs`, depois do teste «línguas: a tradução do conteúdo só vale se o hash for o do português de hoje»:
  - `'traduções: o hash puro é o do node:crypto, no conteúdo todo e nos casos difíceis'`
    - para cada unidade de `content/` (os produtos, o catálogo com as `coresDosProdutos`, a loja e cada fotografia): `R.hashDoTexto(pt) === createHash('sha256').update(pt.trim()).digest('hex').slice(0, 12)`;
    - e também para `''`, `' '`, `'é'`, `'e\u0301'` (o «e» com o acento à parte), `'❤️👶🏽'`, `'\u00a0x\u00a0'`, `'x'.repeat(55)`, `'x'.repeat(56)`, `'x'.repeat(64)` e `'a'.repeat(10000)`;
    - mais `R.sha256hex('abc') === 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'`.
  - `'traduções: as unidades são as de antes, com campo, modo e caminho'`
    - num produto feito no teste, com `opcoes: [{ nome: 'X', valores: [{ nome: 'a' }] }, { nome: 'Para quem é?', estampado: true, valores: [{ nome: 'Mamã' }, { nome: 'Papá' }] }]`, `frase: 'Mamã, amo-te'` e dois `detalhes`;
    - as chaves, por esta ordem: `['nome', 'resumo', 'frase', 'detalhes.0', 'detalhes.1', 'opcoes.Para quem é?', 'opcoes.Para quem é?.Mamã', 'opcoes.Para quem é?.Papá']`;
    - a de `Mamã` tem `{ campo: 'valorNome', modo: 'estampado', caminho: 'opcoes.1.valores.0.nome' }`, e a `frase` tem `{ campo: 'fraseEstampada', modo: 'frase' }`;
    - as unidades de antes ficam: ANTES de mudar o código, guardar em `scripts/testes/unidades-de-antes.json` o que o `textosTraduziveis` de hoje dá (só `chave` e `pt`) para cada ficheiro de `scripts/testes/conteudo/` (os produtos, o catálogo com as `coresDosProdutos`, a loja e cada fotografia); o teste compara o novo com esse ficheiro, igual.
  - `'traduções: o limite de cada tradução é 2× o do português + 20'`: `limiteDaTraducao('pista') === 220`, `('valorNome') === 140` e `('itemNome') === 120`.
  - `'traduções: o plano — vazia e automática de um português antigo vão à IA; válida e editada não'`: o `pedidos` tem só as duas primeiras, com o `modo` e o `max` certos.
  - `'traduções: o plano — a dona apagou a tradução (t vazio): vai à IA, mesmo com outra entrada do mesmo hash'`.
  - `'traduções: o plano — tirar a 1.ª linha dos detalhes leva as traduções pelas linhas, sem IA'`: `pedidos` vazio, e `i18n.en['detalhes.0'].t` é a antiga tradução da linha 1.
  - `'traduções: o plano — mudar o nome de um valor: a editada passa a desatualizada; a automática pede outra'`.
  - `'traduções: o plano — a memória dá a tradução de outro ficheiro, automática, sem pedir'`.
  - `'traduções: o plano — as chaves que já não são texto saem, e as que ficam não mudam de lugar'`.
  - `'traduções: os problemas — forma, tamanho e invisíveis avisam; a desatualizada é lembrete; nenhum bloqueia nem esconde'`.
  - `'traduções: o painel pode mudar o i18n do produto, da loja e do catálogo (mudancasBloqueadas)'`.
- [ ] **Passo 2: Correr** `PYTHON=/usr/bin/python3 node scripts/testar.mjs`. Espera-se que falhem os testes novos, por não existirem as funções.
- [ ] **Passo 3: Implementar** a secção das traduções em `regras.mjs` e reescrever o `conteudo.mjs`. Mantém `manterDoGlossario()`, `emLingua()` e os embrulhos `eTraduzivel(pt, manter = manterDoGlossario())` e `textosTraduziveis(tipo, obj, manter = manterDoGlossario(), coresExtra = [])`. O `scripts/i18n.mjs` não muda.
- [ ] **Passo 4: Correr** `testar.mjs`: os 105 mais os novos passam.
- [ ] **Passo 5: Conferir que o conteúdo de hoje não mudou de leitura:**
  - `node scripts/i18n.mjs extrair en` e `extrair fr` dão «0 textos por traduzir»;
  - `node scripts/i18n.mjs conferir` dá 0/0/0/0;
  - `R.problemas(dados de content/)` não traz nenhum problema com `:i18n:` (um `node -e` que o mostre).
- [ ] **Passo 6: Correr o Worker das encomendas**: `cd worker/encomendas && npm test` dá `# fail 0`.
- [ ] **Passo 7: Commit**, só `src/lib/regras.mjs`, `src/i18n/conteudo.mjs` e `scripts/testar.mjs`: «Regras: as traduções do conteúdo (o hash puro, as unidades, o plano do que vai à IA, os problemas)».

### Task 2: O painel lê o glossário, com a cópia das regras

**Ficheiros:**
- Modificar: `estatico/js/regras.js` (`cp ~/Websites/_worktrees/linguas-2/franjakids/src/lib/regras.mjs estatico/js/regras.js`).
- Modificar: `estatico/js/caminhos.js`: `export const GLOSSARIO = 'content/i18n/glossario.json'`. Só se lê: não entra no `podeEscrever`.
- Modificar: `src/admin/github.js`:
  - a `CONSULTA_CONTEUDO` lê também `glossario: object(expression: $glossario)`, com `$glossario = main:content/i18n/glossario.json`;
  - `lerGlossario(env)` para o Worker.
- Modificar: `estatico/js/dados.js`: o `carregar()` guarda `estado.glossario`.
- Modificar: `scripts/lib/github-de-ensaio.mjs`: responde ao `glossario` na leitura do ramo.
- Criar: `fixtures/site/content/i18n/glossario.json`, a cópia do de hoje do site.
- Modificar: `scripts/fazer-fixtures.py` (copia `content/i18n/`) e `fixtures/site/LEIA-ME.txt` (uma linha a dizê-lo).
- Testes: `scripts/test-git.mjs`, `scripts/test-dados.mjs` e `scripts/test-regras.mjs` (só a cópia).

**Interfaces:**
- Consome: a Tarefa 1 inteira, pela cópia `estatico/js/regras.js`.
- Produz:
  - `C.GLOSSARIO`;
  - `lerGlossario(env): Promise<{ manter: string[], fixas: object } | null>`: do HEAD, guardado 5 minutos no isolado, e `null` sem ficheiro, com um JSON partido ou sem a lista `manter`;
  - `D.glossario(): { manter, fixas } | null`.

- [ ] **Passo 1: Copiar as regras** e correr `SITE_PASTA=~/Websites/_worktrees/linguas-2/franjakids node scripts/test-regras.mjs`: `falhou=0`.
- [ ] **Passo 2: Escrever os testes que falham:**
  - em `test-git.mjs`:
    - `'a leitura traz o glossário (para ler): content/i18n/glossario.json, com manter e fixas'`;
    - `'o glossário não se grava: 403 path_not_allowed'`;
    - `'lerGlossario: do HEAD, guardado 5 minutos, e null sem o ficheiro ou com o JSON partido'`;
  - em `test-dados.mjs`: `'carregar() guarda o glossário; sem ele no repositório, D.glossario() é null'`.
- [ ] **Passo 3: Correr** as duas baterias: falham os testes novos.
- [ ] **Passo 4: Implementar**, com as fixtures e o GitHub de faz-de-conta.
- [ ] **Passo 5: Correr** `test-git`, `test-dados` e `test-regras`: `falhou=0`.
- [ ] **Passo 6: Commit** dos ficheiros acima: «Painel: as regras das traduções (cópia do site) e o glossário lido do site».

### Task 3: A IA no Worker do painel

**Ficheiros:**
- Criar: `src/admin/traducoes.js`, o serviço: a instrução, a chamada, afinar, compor, validar, as novas tentativas, o prazo e o tecto.
- Criar: `src/admin/rotas-traducoes.js`, com a rota `POST /admin/traducoes/traduzir`.
- Modificar: `src/admin/rotas.js`: `TABELAS` com `ROTAS_TRADUCOES`.
- Modificar: `src/admin/acesso.js`: a operação `ia`, e `ia: { dia: '', gastos: 0 }` no `vazio()`.
- Modificar: `wrangler.toml`: `[ai]` com `binding = "AI"`, e `TRADUCOES_NEURONS = "2000"` nas `[vars]`, cada um com um comentário curto.
- Criar: `scripts/lib/ia-de-ensaio.mjs`, a IA de faz-de-conta.
- Criar: `scripts/test-traducoes.mjs`.
- Modificar: `scripts/test-rotas.mjs` (a tabela nova) e `scripts/test-config.mjs` (o `[ai]` e o tecto).

**Interfaces:**
- Consome: `R.nomeNoTexto`, `lerGlossario(env)` e `acessoPede(env, 'ia', …)`. O `max` de cada texto vem do painel, no pedido.
- Produz:
  - `MODELO`, `MODELO_RESERVA`;
  - `sistemaPara(lingua: 'en'|'fr', modo: 'texto'|'frase', glossario): string`;
  - `afinar(lingua, modo, pt, t): string`;
  - `compor(pt, sentido): string`;
  - `validar(lingua, modo, pt, t, { manter, max }): string | null`, com o motivo ou `null`;
  - `traduzirTextos(env, { textos, glossario, ate, tecto, gastos })`, que devolve `{ en: (string|null)[], fr: (string|null)[], neurons, esgotado }`, alinhados com `textos = [{ pt, modo, max }]`;
  - a rota recebe `{ textos }` e devolve `{ en, fr, falhas, esgotado }`:
    - `400 bad_request` quando `textos` não é uma lista, tem mais de 40, um `pt` não é texto ou passa os 1000 caracteres, o `modo` não é `texto`, `frase` ou `estampado`, ou o `max` não é inteiro de 1 a 2000;
    - `503 ia_indisponivel` sem `env.AI` ou sem glossário;
    - exige sessão;
  - a operação `ia` do Acesso recebe `{ gastar?: number }` e devolve `{ dia, gastos }`, com o dia de Lisboa (`AAAA-MM-DD`); num dia novo, recomeça do zero;
  - `criarIaDeEnsaio({ modo = 'normal', atrasoMs = 0 } = {})` devolve `{ run(modelo, entrada), chamadas: [{ modelo, sistema, entrada }], modo }`. O `modo` muda-se por atribuição:
    - `'normal'`: cada valor passa a `EN· <valor>` ou `FR· <valor>` (a língua lê-se na instrução);
    - `'falha'`: lança `Error('3040: Capacity temporarily exceeded')`;
    - `'vazio'`: responde `{}`;
    - `'numeros'`: tira os algarismos;
    - `'lento'`: espera `atrasoMs` e faz como em `'normal'`;
    - `porModelo`: um mapa opcional, modelo → modo.

**A instrução** (o `sistema`; `${…}` é código):

```
You translate the online shop of Franja Kids, a small Portuguese brand from Valongo that makes personalised clothes and gifts for babies, children and families. Translate from European Portuguese into ${L.nome}.
Rules:
- ${modo === 'frase' ? FRASE : TEXTO(L)}
- Never translate these names, and copy each one exactly as the text writes it, with the same capital letters: ${manter.join(', ')}. Never add one of them where the text does not have it, unless it is the translation of a word (Papá = Dad).
- Use these translations: ${Object.entries(fixas).map(([pt, x]) => `${pt} = ${x[lingua]}`).join('; ')}.
- Keep every number exactly as written: digits stay the same digits, and a number written in words stays in words.
- Keep emojis, web addresses, @names and email addresses exactly as they are. Add no HTML or Markdown.
- The input is a JSON object. Answer ONLY with a JSON object with exactly the same keys, each value the translation of that key's value. No explanations, no code fences.
```

- `TEXTO(L)` = `Warm, simple and concise shop copy, as ${L.nativo} would write it: the same meaning and roughly the same length, adding nothing and leaving nothing out. ${L.trato} Words between «» are printed on the product in Portuguese: copy them exactly as written, without translating them, between ${L.aspas}.`
- `FRASE` = `Each text is a phrase printed on a baby body or a gift. Translate only its meaning, faithfully and as the phrase speaks: keep its «tu», «you» or «vous», its tone and its punctuation, including «…». Add no quotation marks and no explanation.`
- `en`:
  - `nome`: `British English (UK spelling: personalised, colour)`;
  - `nativo`: `a native British copywriter`;
  - `trato`: `Address the reader as «you».`;
  - `aspas`: `“ and ”`.
- `fr`:
  - `nome`: `French as written in France`;
  - `nativo`: `a native French copywriter`;
  - `trato`: `Address the reader formally, as «vous» (never «tu»).`;
  - `aspas`: `« and »`.
- Os `estampado` vão com a instrução `FRASE` (traduz-se o significado; o «português (significado)» compõe-se depois, no código).

**Os pedidos à IA:**
- **Os lotes:**
  - por língua e por instrução, com até 15 textos e até 3000 caracteres;
  - os das duas línguas ao mesmo tempo;
  - `max_tokens = Math.min(4000, Math.ceil(caracteres / 2) + 300)`.
- **A resposta:**
  - lê-se como a da Picnic Club (`jsonDaResposta`): `choices[0].message.content` no Gemma, `response` no Mistral, com ou sem cerca de código;
  - cada texto passa por `afinar`, depois (no `estampado`) por `compor`, e depois por `validar`.
- **As novas tentativas:**
  - os que falharam voltam uma vez, num lote por língua: ao principal se forem até 3, à reserva se forem mais;
  - depois, à reserva, se ainda falharem.
- **Quando se pára de perguntar:**
  - depois de `ate - 4000` (o prazo é de 25 s, a contar do pedido);
  - ou quando os `gastos` mais a estimativa passam o `tecto`.
  - O que ficar por traduzir é `null`.
- **A estimativa de cada pedido:** `r.usage?.neurons ?? Math.ceil(((r.usage?.prompt_tokens ?? caracteres / 3) + (r.usage?.completion_tokens ?? max_tokens / 2)) / 25)`.
- **A rota:**
  - lê os `gastos` do dia antes de começar; se já chegaram ao tecto, responde `esgotado: true` sem perguntar nada;
  - soma os `neurons` gastos no fim, numa só operação `ia`.

**`afinar`:**
- tira os espaços das pontas; se o português não muda de linha, junta os espaços num só;
- o apóstrofo direito entre letras passa a ’;
- no inglês, `«x»` e `"x"` passam a `“x”`; no francês, `“x”`, `"x"` e `«x»` passam a `« x »`;
- no francês, fora das partes protegidas (o que está entre «» e é igual ao português, os endereços, e as horas `hh:mm`):
  - um espaço antes de `! ? : ; »` passa a U+00A0;
  - sem espaço, depois de uma letra, um algarismo, `)` ou `”`, mete-se U+00A0 antes de `! ? ; :` (nunca antes de `:` entre dois algarismos);
- tira-se o `.` final quando o português não acaba em `.`, `!`, `?` ou `…`.

**`compor(pt, sentido)`:**
- no `sentido`, cada `(x)` passa a `— x`;
- se o `sentido`, sem pontuação e sem maiúsculas, for igual ao português, fica o português;
- senão, fica `${pt} (${sentido})`.

**`validar`** devolve o primeiro motivo que falhar:
- `'vazia'`: não é um texto, ou está vazio;
- `'linhas'`: outro número de mudanças de linha;
- `'números'`: os `\d+` não são os mesmos (a mesma contagem de cada um);
- `'euros'`: outro número de `€`;
- `'marcas'`: falta um nome de `manter` que o português tem (`nomeNoTexto`);
- `'aspas'` (só no modo `texto`): falta, tal e qual, o `x` de um `«x»` do português;
- `'ligações'`: falta um endereço (`https?://…`, `www.…`, um domínio `.pt`/`.com`/`.fr`), um `@nome` ou um email do português, ou aparece um que o português não tem;
- `'emojis'`: os `\p{Extended_Pictographic}` não são os mesmos;
- `'marcação'`: tem `<`, `>`, `**` ou `](` que o português não tem;
- `'tamanho'`:
  - mais comprido do que o `max`;
  - ou, com um português de 40 caracteres ou mais, a razão fora de [0,35; 3];
  - ou, num português mais curto, mais do que `3 × pt + 40`;
- `'por traduzir'`: igual ao português (sem ligar a maiúsculas nem espaços), num português de 3 palavras ou mais.
- No `estampado`, valida-se o `sentido` (antes de compor) e confere-se o `max` no composto.

- [ ] **Passo 1: Escrever a IA de faz-de-conta e os testes que falham.** Em `scripts/test-traducoes.mjs` (a forma das outras baterias: `bateria('traducoes')`, o Worker importado depois do `lib/duplo-cloudflare.mjs`, e um `fetch` que rebenta se for chamado):
  - `'a instrução: o modelo principal, sem raciocínio, temperatura 0.2, os nomes de manter e as traduções fixas; «vous» no francês; inglês britânico'`, lida das `chamadas`;
  - `'afinar: a tipografia francesa (Personnalisez-le !, Ex. : Diogo) e as « » com espaço inseparável, sem tocar no português entre « », nos endereços nem em 10:30'`;
  - `'afinar: “ ” e ’ no inglês, e o ponto final que o português não tem sai'`;
  - `'compor: «Mamã (Mum)»; os parênteses de dentro passam a travessão; igual ao português fica o português'`;
  - `'validar: cada motivo, com um caso que passa e um que falha'`;
  - `'a resposta lê-se com cerca de código, com texto à volta, e no formato do Mistral'`;
  - `'um texto que falha no principal vai à reserva; se falhar nos dois, fica null'` (`porModelo`);
  - `'o prazo: depois de ate não se pergunta mais, e o que falta fica null'`;
  - `'o tecto do dia: com os gastos no tecto não se pergunta nada (esgotado: true), e os gastos somam-se no Acesso'`;
  - `'a rota: sem sessão 401; textos mal feitos 400; sem o binding 503; a resposta alinhada com os textos, nas duas línguas'`.
- [ ] **Passo 2: Correr** `node scripts/test-traducoes.mjs`: falham, por não existir o serviço.
- [ ] **Passo 3: Implementar** o serviço, a rota, a operação `ia` e o `wrangler.toml`.
- [ ] **Passo 4: Correr** `test-traducoes`, `test-rotas` e `npm test config`: `falhou=0`.
- [ ] **Passo 5: Correr** `node scripts/test-painel.mjs`. O `wrangler dev` tem de arrancar com o `[ai]` sem sessão nem rede, como na Picnic Club. Se pedir sessão, parar e dizer.
- [ ] **Passo 6: Commit** dos ficheiros acima: «Painel: a IA traduz (Workers AI, o glossário, a validação e o tecto do dia)».

### Task 4: As traduções no modelo do painel e ao gravar

**Ficheiros:**
- Modificar: `estatico/js/dados.js`.
- Modificar: `estatico/js/ecras/comum.js`: o `abrirFicheiro` copia `R.CHAVE_DAS_TRADUCOES` do rascunho, como as fotografias do `doRascunho`.
- Modificar: `estatico/js/ecras/artigo.js`: só o `guardar()`, que passa a copiar o `i18n` de `D.ler(doc)` para a cópia de trabalho.
- Modificar: `scripts/painel-ensaio.mjs`:
  - `env.AI = criarIaDeEnsaio()` e `TRADUCOES_NEURONS`;
  - as rotas `GET /__ensaio/ia` (devolve `{ modo, chamadas }`) e `POST /__ensaio/ia { modo, porModelo?, atrasoMs? }` (muda o modo e esquece as chamadas);
  - a linha delas no cabeçalho.
- Testes: `scripts/test-dados.mjs`, com o Worker verdadeiro e a IA de faz-de-conta no `env`.

**Interfaces:**
- Consome: `R.planoDasTraducoes`, `R.hashDoTexto`, `R.textosTraduziveis`, `R.coresDosProdutos`, `D.glossario()` e a rota da Tarefa 3.
- Produz:
  - `Dono = { doc: string, foto?: string }`. No `fotos.json`, o objeto é a entrada da fotografia.
  - `D.traducoesDe(dono)` devolve `{ unidades, desatualizadas }`, ou `null` sem glossário ou com o ficheiro ilegível:
    - é o `planoDasTraducoes` do rascunho de agora contra o HEAD, com a `memoria` de todos os ficheiros lidos e dos rascunhos (as editadas primeiro);
    - guarda-se enquanto o rascunho não mudar.
  - `D.mudarTraducao(dono, lingua, chave, texto): boolean`:
    - com texto, `{ t: texto.trim(), h: hashDoTexto(pt), auto: false }`;
    - vazio, `{ t: '', h, auto: true }`, que pede a automática ao gravar.
  - `D.confirmarTraducao(dono, lingua, chave): boolean`: a desatualizada fica com o `h` do português de agora.
  - `D.estado.traduzindo: boolean`.
  - O resultado de `D.gravar` ganha `traducoes: { pedidas, falharam, esgotado, semIa }`.

**O «Gravar»**, uma vez, antes do primeiro `enviar`:
1. Calcula o plano de cada rascunho que não esteja suspenso:
   - dos produtos, da loja e do catálogo;
   - no `fotos.json`, de cada entrada.
2. **O catálogo:** se um produto a gravar usa uma cor cuja `cores.<nome>` é pedido no plano do catálogo (com as `coresExtra` de `dadosAgora()`), o catálogo entra na gravação só com essas entradas.
3. **Os pedidos:**
   - juntam-se sem repetir (o mesmo `modo` e o mesmo `pt`);
   - vão em grupos de 40 a `/admin/traducoes/traduzir`, com `estado.traduzindo = true` (e `avisar()`).
4. **Com as respostas, tudo de seguida, sem nenhum `await` no meio:**
   - refazem-se os planos sobre os rascunhos DE AGORA;
   - cada pedido recebe a resposta cujo `lingua`, `modo` e `pt` batem;
   - o `i18n` de cada rascunho passa a ser o do plano; sem entradas nas duas línguas, a chave sai;
   - logo a seguir, o `enviar`.
5. **Sem glossário, ou com a rota a falhar** (sem rede, 5xx, 503): grava-se na mesma, com o `i18n` dos planos sem os pedidos, e `semIa: true`.
6. **Num 409 que funde e grava outra vez,** não se volta a pedir: as traduções já estão nos rascunhos.

- [ ] **Passo 1: Escrever os testes que falham**, em `test-dados.mjs`:
  - `'traduções: gravar um produto com um texto novo pede à IA só esse texto, nas duas línguas, e grava { t, h, auto: true }'`;
  - `'traduções: gravar só o preço de um produto traduzido não pede nada e não muda o i18n'`;
  - `'traduções: mudar o português de uma automática pede-a outra vez; de uma editada não, e o resultado di-la desatualizada'`;
  - `'traduções: mudarTraducao grava auto: false; apagar a tradução pede a automática ao gravar'`;
  - `'traduções: confirmarTraducao acerta o h de uma desatualizada, e deixa de ser lembrete'`;
  - `'traduções: um produto novo com as escolhas copiadas de outro não pede as traduções delas'`;
  - `'traduções: uma cor nova num produto leva o catálogo à gravação, só com essa cor'`;
  - `'traduções: com a IA em baixo grava-se na mesma, sem tradução, e semIa: true'`;
  - `'traduções: o português muda enquanto a IA traduz: a tradução do antigo não se grava'` (a IA `lenta`, e um `mudar` a meio);
  - `'traduções: num 409 que se funde, as traduções não se pedem duas vezes'`;
  - `'traduções: a cópia de trabalho de um ecrã não apaga as traduções que chegaram ao gravar'` (`abrirFicheiro`).
- [ ] **Passo 2: Correr** `SITE_PASTA=… node scripts/test-dados.mjs`: falham os novos.
- [ ] **Passo 3: Implementar** o modelo, o «Gravar», a cópia dos ecrãs e a IA de faz-de-conta no ensaio.
- [ ] **Passo 4: Correr** `test-dados`, `test-git` e `test-ensaio`: `falhou=0`.
- [ ] **Passo 5: Commit** dos ficheiros acima: «Painel: as traduções no modelo e ao gravar (a IA só para o vazio e o mudado)».

### Task 5: A gaveta «EN · FR», a frase estampada e o «estampado» na ficha do produto

**Ficheiros:**
- Criar: `estatico/js/traducao.js`, a gaveta.
- Modificar: `estatico/js/ecras/artigo.js`.
- Modificar: `estatico/css/painel.css`.
- Modificar: `estatico/js/app.js`: a barra e a fita dizem «A traduzir…», e o aviso depois de gravar.
- Testes: `scripts/test-painel-ecra.mjs`.

**Interfaces:**
- Consome: `D.traducoesDe`, `D.mudarTraducao`, `D.confirmarTraducao`, `D.estado.traduzindo`, o `traducoes` do resultado do `D.gravar`, e `R.limiteDaTraducao`.
- Produz: `gavetaDeTraducao({ dono, chave: string | (() => string), rotulo }): HTMLElement | ''`.
  - É um `<details class="traducao" data-traducao="<chave>">`, e não aparece quando o texto não se traduz (`''`).
  - Redesenha-se com o `D.aoMudar`, enquanto estiver na página.

**O que a dona vê** (textos fixados aqui):
- **Fechada:** «EN · FR», e o estado:
  - «automáticas»;
  - «inglês editado», «francês editado» ou «editadas»;
  - «por traduzir ao gravar»;
  - «a rever».
- **Aberta, para cada língua:**
  - o campo «Inglês» ou «Francês», com o `max` de `limiteDaTraducao(campo)` (com várias linhas no resumo);
  - a pílula «Automática», «Editada», «Por traduzir» ou «A rever».
- **Numa «A rever»:** «O português mudou: até a confirmar, o site mostra o português.», e o botão «Está certa».
- **Com uma «Editada»:** a nota «Apague para voltar à automática.»
- **A frase estampada:** o campo «Frase estampada (em português)», na gaveta «Nome e frase», a seguir à frase curta:
  - `max` de `R.TAMANHOS.fraseEstampada`, e opcional;
  - ajuda: «Como vem impressa. Nas outras línguas fica em português, com o significado ao lado, e o cliente pode pedi-la noutra língua.»;
  - vazia, a chave sai, ou fica `null` se o ficheiro a tinha (o `porVazio`).
- **O «estampado»:** em cada escolha, a seguir ao nome, a caixa «O que se escolhe aqui fica estampado»:
  - ajuda: «Nas outras línguas fica em português, com o significado ao lado.»;
  - marcada, fica `estampado: true`; desmarcada, a chave sai, ou fica `false` se o ficheiro a tinha.
- **Onde há gaveta:**
  - o nome, a frase curta e a frase estampada;
  - cada linha dos detalhes;
  - o nome do campo, o exemplo e o texto da caixa da personalização;
  - o nome de cada escolha, e cada valor;
  - cada cor, com `dono = { doc: CATALOGO }` e a chave `cores.<nome>`.
- **Na barra e na fita:** «A traduzir…» enquanto `D.estado.traduzindo`.
- **Depois de gravar com `falharam > 0` ou `semIa`:** «Gravado. 1 texto ficou sem tradução: o site mostra-o em português.» (no plural: «N textos ficaram sem tradução: o site mostra-os em português.»).

- [ ] **Passo 1: Escrever os cenários que falham**, em `test-painel-ecra.mjs`, a seguir ao das traduções da parte 1. Correm nos dois navegadores e nos dois tamanhos, e cada um começa com `POST /__ensaio/ia { modo: 'normal' }`:
  - `'as traduções na ficha: a gaveta «EN · FR» mostra as automáticas; editar uma passa a «Editada» e grava auto: false'`;
  - `'as traduções ao gravar: um texto novo vai à IA de ensaio (só ele); o ficheiro gravado tem as duas automáticas, e a gaveta mostra-as'`;
  - `'as traduções ao gravar: o português de uma automática muda e pede-se outra; o de uma editada não, e a gaveta diz «A rever» até «Está certa»'`;
  - `'a frase estampada e o «estampado»: gravam-se, e o catálogo publicado (assets/catalogo.json do site de ensaio) leva a «Língua da frase» nesse produto'`;
  - `'as traduções com a IA em baixo: grava na mesma, diz que ficou sem tradução, e o site em inglês mostra o português'`.
- [ ] **Passo 2: Correr** `SO='traduções|frase estampada' node scripts/test-painel-ecra.mjs`: falham.
- [ ] **Passo 3: Implementar** a gaveta, a ficha, o CSS e a barra.
- [ ] **Passo 4: Correr** os cenários novos e os da parte 1 (`SO='traduções|frase estampada|produto'`): `falhou=0`.
- [ ] **Passo 5: Capturas** da ficha com a gaveta aberta, no computador e no telemóvel, para o Renato (`docs/capturas/traducoes-ficha-*.jpg`).
- [ ] **Passo 6: Commit** dos ficheiros acima: «Painel: as traduções na ficha do produto, a frase estampada e o «estampado»».

### Task 6: A gaveta nas Categorias, nos Dados da loja e nas Fotografias

**Ficheiros:**
- Modificar: `estatico/js/ecras/categorias.js`: o nome e a frase de cada secção e de cada categoria, cada tamanho de cada conjunto, e cada cor da paleta.
- Modificar: `estatico/js/ecras/loja.js`: a frase da marca, a descrição para o Google, o tempo de produção, a preparação, o prazo dos CTT e o nome de cada entrega.
- Modificar: `estatico/js/ecras/fotografias.js` e `estatico/js/ecras/galeria.js`: a descrição de cada fotografia, com `dono = { doc: FOTOS, foto: <nome> }` e a chave `alt`.
- Testes: `scripts/test-painel-ecra.mjs`.

**Interfaces:**
- Consome: `gavetaDeTraducao` (Tarefa 5) e `D.mudarTraducao` (Tarefa 4).

- [ ] **Passo 1: Escrever os cenários que falham:**
  - `'as traduções nas Categorias, nos Dados da loja e nas Fotografias: editar uma em cada grava auto: false no ficheiro certo'`;
  - `'mudar o nome de uma categoria pede à IA a tradução dela, e só a dela'`.
- [ ] **Passo 2: Correr** `SO='Categorias, nos Dados|nome de uma categoria'`: falham.
- [ ] **Passo 3: Implementar.**
- [ ] **Passo 4: Correr** esses e os da parte 1 (`SO='traduções|Categorias|loja|Fotografias'`): `falhou=0`.
- [ ] **Passo 5: Commit**: «Painel: as traduções nas Categorias, nos Dados da loja e nas Fotografias».

### Task 7: Provar e publicar

**Ficheiros:**
- Modificar: o `README.md` e o `docs/PLANO.md` do painel (o que faz; o `[ai]` e o tecto).
- Modificar: o `README.md` do site (as traduções do conteúdo: o painel e o `scripts/i18n.mjs`).
- Modificar: a memória `franja-kids-linguas.md` (a parte 2 no ar; como se mantém).

- [ ] **Passo 1: Trazer o que a loja mudou desde a parte 1.**
  - Juntar o `origin/main` do site no ramo e correr `node scripts/i18n.mjs extrair en|fr`.
  - O que faltar traduz-se no Claude, com `aplicar` (e não em massa pela IA).
  - `conferir` tem de dar 0/0/0/0.
- [ ] **Passo 2: Correr tudo**, um de cada vez:
  - o site (`testar.mjs`);
  - o Worker das encomendas;
  - a bateria inteira do painel, em fundo (com as portas 9030 a 9059 livres).
  - Tudo verde.
- [ ] **Passo 3: Ver no ensaio.**
  - Abrir o painel de ensaio do worktree, pelo separador do Terminal (`run_in_terminal`, com `cwd` na pasta da sessão e `cd` para o worktree).
  - Num produto: mudar o português, gravar, e ver a gaveta, o ficheiro gravado e o site de ensaio em `/en/`.
  - Capturas para o Renato.
- [ ] **Passo 4: Revisão final**, por um revisor novo, sobre os dois ramos inteiros (`git diff origin/main...linguas-2`).
- [ ] **Passo 5: Perguntar ao Renato «Publico?».** Antes, ver se a sessão «acertos» (o worktree `_worktrees/acertos/franjakids-painel`) tem o painel por publicar: um deploy dela, feito de um ramo sem esta parte, tirava as traduções do ar. Só com o «sim» dele:
  1. **O site:** juntar o `origin/main` no `linguas-2` e enviar com `git push origin linguas-2:main` (a pasta principal não se mexe). O CI verde, e o site no ar igual: o `/en/` de um produto.
  2. **O painel:** o mesmo `git push origin linguas-2:main`, e `npm run publicar` no worktree (as baterias e depois o deploy, com `--config ./wrangler.toml`). Dizer à sessão que me abriu que o painel no ar passou a ter esta parte.
  3. **No ar:**
     - o `/health` do painel;
     - no Chrome do Renato (é ele que entra), a gaveta «EN · FR» num produto;
     - a prova de escrita: uma tradução mudada e desfeita, que chega a «Publicado ✓».
- [ ] **Passo 6: Arrumar.**
  - A memória e os documentos atualizados.
  - `git worktree remove` dos dois e `git branch -d linguas-2`.
