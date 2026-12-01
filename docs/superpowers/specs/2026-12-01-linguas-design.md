# Inglês e francês na Franja Kids — desenho

1 dez 2026. Para o Renato aprovar antes de se construir.

## Porquê

- **O pedido:** o Samuel e a Daniela querem o site também em francês e em inglês («O francês e o inglês como tínhamos falado», 1 dez; já falado a 10 nov).
- **Quem vai usar:**
  - o Samuel vive em França;
  - em abril de 2027 arrancam lá, com um Instagram próprio (Franjakids_fr);
  - querem também chegar a quem fala inglês.
- **O que fica para abril:** a loja francesa com preços próprios.
  - Até lá, os preços são os mesmos e tudo sai de Portugal (o Samuel, 1 dez, 20h19).
  - Fica anotado como se fará (ver «Fora deste desenho»).

## Objetivos

- Todo o site em português, inglês e francês:
  - as páginas, o menu e o rodapé;
  - a procura, o carrinho, o finalizar e a página «Obrigado»;
  - as páginas de texto, as legais e as mensagens de erro.
- O cliente escolhe a língua. Os emails da encomenda e a página de pagamento da Stripe saem na língua dele.
- A loja continua a escrever só em português, no painel:
  - as traduções aparecem sozinhas;
  - a dona pode corrigir qualquer uma.
- **Frases estampadas** (o Samuel, 1 dez):
  - mostram-se em português, com o significado ao lado;
  - o cliente pode pedir a frase em francês ou inglês, ao mesmo preço;
  - nesse caso, a loja faz a versão traduzida e manda a pré-visualização pelo WhatsApp ou Instagram antes de produzir.

## Fora deste desenho

- **Os preços por país (abril):**
  - duas lojas, cada uma com a sua zona de entrega:
    - a de Portugal: Portugal e Valongo, com os preços de hoje;
    - a de França: França e o resto da UE, com os preços de França;
  - a língua escolhe-se à parte e não decide o preço;
  - a regra europeia de bloqueio geográfico não deixa forçar o cliente para a loja do país dele.
- O painel fica em português.
- Os endereços das páginas em português não mudam.

## O que NÃO pode acontecer

- **Gastar a IA da Cloudflare a traduzir tudo de uma vez** (o Renato: «Traduz tu no Claude tudo»):
  - o conteúdo de hoje é traduzido agora por mim e guardado;
  - a IA só traduz o que a loja escrever ou mudar depois.
- **Publicar uma tradução má:** se a validação falhar, o site mostra o português nesse texto.
- **Traduzir os nomes que ficam iguais nas três línguas** (o Renato, 1 dez: «Body é uma palavra que tem de ficar igual»): Body, Babygrow, T-shirt, Sweatshirt, Box Franja, Franja Kids, Baby 2027, e as palavras estampadas como «Mini» e «Dad».
- **Traduzir a frase estampada no nome do produto:** o cliente julgaria que vem impressa na língua dele.
- **Partir as encomendas:** o Worker continua a validar com os valores em português.

## Restrições do que já existe

- **O site** é gerado (`src/build.mjs`) a partir de `content/` e publicado pela CI.
- **O painel** (`franjakids-painel`) grava no GitHub e ainda não tem a IA da Cloudflare ligada.
- **O Worker das encomendas** valida contra `assets/catalogo.json`:
  - os nomes, as cores e as escolhas em português são as chaves;
  - manda os emails e cria a sessão da Stripe (`locale: 'pt'`).
- **As regras partilhadas:** `src/lib/regras.mjs` é a mesma, byte a byte, no painel (`estatico/js/regras.js`).
- **O `legal-comum`** é partilhado por cerca de 20 sites e só tem português.
- **Sem cookies:** a privacidade diz «Não usamos cookies nem estatísticas». A língua escolhida guarda-se no armazenamento local, como o carrinho.

## As maneiras consideradas

| | Como | A favor | Contra |
|---|---|---|---|
| **A (escolhida)** | Tradução automática ao gravar, em campos que a loja pode editar | A loja só escreve em português; o site está sempre traduzido | Mais peças: a IA no painel e a validação |
| B | A loja escreve as traduções no painel | Controlo total | Cada produto traduzido duas vezes, por eles; os novos saem em português até o fazerem |
| C | Tradução feita uma vez, sem automatismo | Barato hoje | Cada produto novo sai em português nas outras línguas até alguém voltar a ele |

O Renato escolheu a A com uma regra:
- ao gravar, a IA traduz para inglês e francês o que estiver vazio;
- a dona pode mudar qualquer tradução;
- o conteúdo de hoje traduzo-o eu, e não a IA.

## O desenho

### 1. Endereços e escolha da língua

- **Os endereços:**
  - o português fica onde está (`/…`);
  - o inglês em `/en/…` e o francês em `/fr/…`;
  - os mesmos endereços de secção, categoria e produto (os ids em português; *decisão minha*, porque traduzi-los obrigava a guardar três endereços por página e a reencaminhar os antigos).
- **No topo de todas as páginas, «PT · EN · FR»:** leva à mesma página na outra língua.
- **Na primeira visita** (*proposta minha*, em vez de uma janela que pergunta logo):
  - se o browser pede inglês ou francês e a pessoa está em português, aparece uma barra discreta: «This site is also in English — English / Português»;
  - não bloqueia nem muda de língua sozinha;
  - a escolha fica guardada.
  - Uma janela à entrada tapa a página e atrasa a primeira impressão, e a barra serve o mesmo fim.
- **Para o Google:**
  - `hreflang` em todas as páginas (pt-PT, en, fr; x-default = português) e `<html lang>` certo;
  - um canónico por língua e o sitemap com as três versões;
  - `og:locale` (pt_PT, en_GB, fr_FR) e o JSON-LD com `inLanguage`;
  - o IndexNow das páginas novas.

### 2. Onde ficam as traduções

- **O conteúdo da loja** (produtos, `catalogo.json`, `loja.json`, as descrições das fotografias em `fotos.json`):
  - no mesmo ficheiro, um objeto `i18n` com `en` e `fr`;
  - por cada texto, `{ t: tradução, h: hash do português de onde saiu, auto: true|false }`;
  - `auto: false` é uma tradução que a dona escreveu ou corrigiu.
- **A regra ao gravar no painel:**
  - um texto em inglês ou francês vazio é traduzido;
  - um texto automático cujo português mudou é traduzido outra vez (*decisão minha*, para não ficar uma tradução de um português antigo);
  - um texto que a dona editou nunca é tocado; quando o português dele muda, o painel avisa que a tradução pode estar desatualizada.
- **As frases do site** (código: menu, botões, carrinho, finalizar, erros):
  - em `src/i18n/en.json` e `src/i18n/fr.json`, escritas por mim;
  - o `assets/js/site.js` recebe as da língua da página.
- **Os textos da loja que hoje estão no código** (`src/textos.mjs`: «Como funciona», «Envios e prazos», «Perguntas frequentes», «Contactos», «A nossa história»): traduzidos por mim, ao lado do português.
- **As páginas legais** (termos, privacidade, trocas e devoluções, informações legais):
  - versões em inglês e francês escritas por mim a partir do texto que o `legal-comum` 1.1.4 gera, com os dados da loja;
  - levam a nota «Em caso de divergência, prevalece a versão portuguesa»;
  - um teste pára a construção quando o texto legal português muda, para as traduções serem revistas.
  - O `legal-comum` não muda.

### 2.1 A voz de cada língua

- **Português:**
  - «tu» no site, como hoje;
  - «você» nas páginas legais.
- **Francês: «vous» em tudo** (o Renato, 1 dez). É o que quase todas as lojas francesas usam, e «tu» soa demasiado próximo a quem compra um presente para uma avó.
  - Vale para o site, os emails, os textos da loja e a instrução da IA.
- **Inglês:** «you», sem esta escolha.

### 3. O glossário

- Em `content/i18n/glossario.json`.
- **Os nomes que nunca se traduzem:** Body, Babygrow, T-shirt, Sweatshirt, Box Franja, Franja Kids, Baby 2027, Mini, Dad…
- **As traduções fixas:** Babete → Bib / Bavoir; Manta → Blanket / Couverture; …
- O glossário entra na instrução da IA e nos testes.

### 4. As frases estampadas

- **O que é estampado:**
  - um campo próprio de cada produto, «Frase estampada (em português)», com a frase exatamente como vem impressa;
  - os valores das escolhas que vão estampadas.
  - **Porque não se usam as «» do nome** (*decisão minha*, depois da leitura de fora): falham nos dois sentidos.
    - Há frases estampadas sem «»: «Body | O Meu Primeiro Natal»; a «Bolsa Primeira Roupinha», que tem bordado «A minha primeira roupinha».
    - Há «» que não são frases a explicar: «Mini» e «Dad», que ficam iguais; «Entre Duas Culturas», que é o nome da coleção; «Aceitas ser meu padrinho ou madrinha?», cuja fotografia diz «Tenho um grande pedido…».
  - O campo é novo nas regras partilhadas (`src/lib/regras.mjs`, e a cópia do painel). Preencho-o eu nos 38 produtos de hoje, olhando para as fotografias; na parte 2 aparece no painel.
  - Em cada grupo de escolhas, o painel tem a marca «O que se escolhe aqui fica estampado». Nos grupos de hoje marco-a eu: «Escolha a sua mensagem», «Texto», «Modelo» das frases, «Para quem é?», «A quem se destina o pedido?», «Desporto favorito» e «Data» da placa.
  - **As pistas da personalização que são pedaços da frase portuguesa** (por exemplo «Ex.: O pedido da madrinha»):
    - nas páginas em inglês e francês, a pista diz que o texto entra numa frase em português;
    - se o cliente a quiser noutra língua, escolhe em «Língua da frase».
- **No site em inglês e francês:**
  - a frase fica em português, com o significado na língua da página;
  - por exemplo: «Aceitas ser meu padrinho?» *(Will you be my godfather?)*.
- **A língua da frase:**
  - nos produtos com frase estampada, a escolha «Língua da frase: Português · Français · English», ao mesmo preço;
  - em francês ou inglês, a nota: «Fazemos a frase em francês e mandamos-te a pré-visualização pelo WhatsApp ou Instagram antes de produzir».
  - Vai na encomenda como uma escolha normal: entra no catálogo publicado, por isso o Worker valida-a como as outras escolhas.
  - **Uma frase em francês ou em inglês conta como personalização** (o Renato, 1 dez):
    - não tem livre resolução por desistência, como um nome escrito: o artigo é feito segundo as especificações do cliente (DL 24/2014, art. 17.º, n.º 1);
    - a página do produto e o aviso do finalizar dizem-no antes de pagar;
    - o §4 dos termos ganha a frase da pré-visualização, que é feita antes de produzir.
    - Muda as regras partilhadas: o `conferirEscolha` marca a linha como `personalizada` quando a língua da frase não é o português. O Worker passa a tratá-la assim, e o email ao cliente diz que não há troca nem devolução por desistência.
  - **Que produtos a mostram:** os que têm a «Frase estampada» preenchida, ou um grupo de escolhas marcado como estampado. O painel deixa a dona tirar ou pôr.

### 5. O carrinho, o finalizar e as encomendas

- **O carrinho:**
  - guarda os valores em português (as chaves do Worker);
  - mostra os da língua da página.
- **O catálogo publicado:**
  - `assets/catalogo.json` (o do Worker) continua em português;
  - `assets/catalogo.en.json` e `.fr.json` levam só os textos.
- **O finalizar** manda `lingua: 'pt' | 'en' | 'fr'`, e o Worker guarda-a na encomenda.
- **O Worker:**
  - os emails ao cliente saem na língua dele (as frases dos emails em três línguas; os nomes e as escolhas tirados do catálogo dessa língua);
  - o email à loja sai sempre em português;
  - a Stripe abre com `locale` en ou fr, e as linhas com os nomes na língua do cliente.
- **A página «Obrigado» e os erros do Worker:** o site mostra-os na língua da página.

### 6. O painel

- **Ao lado de cada texto traduzível**, uma gaveta «EN · FR»:
  - mostra as duas traduções, com a etiqueta «automática» ou «editada»;
  - editar uma passa-a a «editada».
- **Ao gravar**, os textos a traduzir (regra do ponto 2) vão à IA da Cloudflare:
  - pelo binding `AI` novo no painel, com o glossário e a validação;
  - a validação confere marcas, números, preços, «», ligações e tamanho;
  - o que falhar fica vazio, e o site mostra o português.
- **O que gasta:** cada gravação gasta uns poucos pedidos; o plano gratuito, de 10 000 neurons por dia, chega bem.
- **Nos testes:** a IA é simulada; nunca a verdadeira.

### 7. Testes e provas

- **O site:**
  - as três versões constroem;
  - nenhuma página em inglês ou francês fica com português onde há tradução;
  - o `hreflang` é recíproco e o «PT · EN · FR» leva à mesma página;
  - «Body» nunca é traduzido e a frase estampada fica em português;
  - o sitemap tem as três línguas.
- **O painel:**
  - editar uma tradução marca-a como «editada»;
  - gravar com um texto vazio pede a tradução à IA simulada;
  - mudar o português de uma automática pede-a outra vez, e uma editada não.
- **O Worker:**
  - uma encomenda com `lingua: 'fr'` tem o email em francês e a Stripe com `locale: 'fr'`;
  - os valores em português validam.
- **De ponta a ponta,** no ensaio com a Stripe de teste: uma compra em `/fr/`, do produto ao email.

### 8. Por partes

1. **O site nas três línguas** (páginas, menu, carrinho, finalizar, legais, SEO), com o conteúdo de hoje traduzido por mim, mais a parte do Worker (emails, Stripe, língua da frase). Publicam-se juntos, para um cliente francês não receber os emails em português.
2. **O painel,** com as traduções editáveis e a IA para o que for novo.
   - Até chegar, um produto novo aparece em português nas outras línguas.
   - Para isso não acontecer, uso o Claude para traduzir o que a loja juntar entretanto.

## O que fica para quem constrói

- A forma exata dos JSON, os nomes das chaves e das funções.
- O modelo e a instrução da IA: partir do `ithos-cathelier` (Gemma no Workers AI, sem raciocínio) e da lição da Picnic Club (as marcas com as maiúsculas do original).
- O aspeto do seletor de língua e da barra da primeira visita, dentro do estilo do site.
- Os detalhes dos testes.
