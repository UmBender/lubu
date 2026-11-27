---
id: T09
title: Modelo de habilidade
status: review
wave: 0
branch: task/T09-skill-model
depends_on: [T03, T04, T05, T08]
adrs: [ADR-0002, ADR-T03-2, ADR-T03-3, ADR-T04-1, ADR-T08-1, ADR-T09-1]
feature:
tutorial:
tags: [task]
---

# T09 Modelo de habilidade

## Goal

Existe o comando `lubu skills`. Ele estima a minha habilidade em cada nó
da taxonomia (assunto e ideia) **na escala de rating do Codeforces**, com
a incerteza, a partir dos problemas que resolvi e dos que tentei e não
resolvi, ponderando a dificuldade de cada problema e o quão recente é o
resultado. Ao lado de cada estimativa vêm **três problemas do CF ainda não
tentados** daquele tópico (na estimativa −200, nela e +200), com o link,
para eu conferir se a estimativa bate. Cada execução grava um retrato em
`skill_estimate`.

## Decisões do dono (2026-11-26)

1. **Um resultado por problema.** O AC presumido do comp e o AC do judge
   se fundem num "resolvido", com a data mais confiável.
2. **Dificuldade:**
   - CF: o rating do problema;
   - AtCoder: a dificuldade do AtCoder Problems convertida para a escala
     do CF (tabela da ADR-T09-1);
   - CSES: rating ajustado por `ln(resolvedores)` nos problemas do CF
     (rating e `solvedCount`), aplicado ao número de resolvedores do CSES
     **mais 300** (a população do CSES resolve mais por usuário que a do
     CF) e com um deslocamento por seção que corrige metade da evasão
     (menos gente chega às seções do fim), marcado como estimado e com
     mais incerteza (ADR-T09-1; o +300 veio da execução real, ver *Log*);
   - gempro (e `local:`, dmoj): sem dificuldade na T09. Uma task futura,
     com um agente que estima o rating comparando com problemas do CF,
     vem depois que a ferramenta existir.
3. **Falhas:** WA, TLE, MLE, RE (e PE) são negativas; CE e UNKNOWN são
   ignoradas. Tentar e nunca resolver pesa mais que um WA antes do AC.
   **Problemas de um contest do CF de que participei** (ao vivo ou
   virtual) que nunca tentei nem resolvi contam como falha com metade do
   peso de "tentado e não resolvido" (decidido depois da execução real,
   ver *Log*).
4. **Recência:** meia-vida de cerca de 6 meses.
5. **Sem peso por modo do contest.** Depois eu digo como encarei cada
   contest (com conhecimento prévio ou não); sem essa informação, tudo
   conta como ao vivo. Na T09, tudo conta igual.
6. **Saída na escala de rating do CF**, com incerteza, e três problemas do
   CF não tentados por nó, para conferência (faz tempo que não faço
   contest no CF).
7. **O específico vale mais que o genérico.** Peso do rótulo pelo nível do
   nó: área 0,3; tópico 0,6; técnica e variação 1,0 (`implementation` é um
   tópico e vale 0,6; `math` é uma área e vale 0,3). Ideias valem 1,0 (são
   uma lista plana de observações específicas).
8. A evidência **sobe** para cada ancestral com metade do peso por nível e
   **nunca desce** para os filhos. Primária e secundária continuam
   confiança × 1 e confiança × 0,3 (ADR-T03-3).
9. **Armadilhas ficam de fora** até a avaliação de tentativas (T07).
10. `lubu skills` imprime a árvore com valor e incerteza; os retratos ficam
    em `skill_estimate`.

## Spec

### Números de partida (banco de desenvolvimento, 2026-11-26)

- 1 364 problemas: 536 CF com rating, 313 AtCoder com dificuldade, 183
  CSES (sem dificuldade até esta task), 49 CF e 54 AtCoder sem
  dificuldade, 56 gempro, 7 dmoj e 166 `local:`.
- 1 343 problemas com AC e 21 tentados sem AC.
- As tentativas do comp têm data `upper-bound` (a do commit); as dos
  judges, `exact`.

### Catálogo dos judges (migração `0004`)

A tabela nova `catalog_problem` guarda os metadados públicos de **todos**
os problemas do problem set do CF e da lista do CSES, e não só dos que eu
tentei: é dela que saem o ajuste do CSES e as sugestões.

| Coluna | Conteúdo |
|---|---|
| `site`, `code` (chave) | `cf`/`2154B`, `cses`/`1068` |
| `contest_id`, `idx`, `name` | como no problema |
| `rating` | rating do CF (nulo se não há) |
| `solved_count` | `problemStatistics.solvedCount` do CF; resolvedores do CSES (`<span class="detail">r / t</span>`) |
| `category` | seção do CSES (nulo no CF) |
| `tags_json` | tags do CF (lista JSON; `[]` no CSES) |
| `updated_at` | data da gravação |

`lubu sync judges` grava o catálogo (upsert, idempotente) nas fontes
`codeforces` e `cses`, a partir das mesmas respostas que já busca.

### Resultado de cada problema (`src/skills/outcomes.ts`)

Por problema, a partir das tentativas:

- **resolvido** se há algum AC (presumido ou não). A data é a do AC de
  precisão melhor (`exact` > `day` > `upper-bound`); no empate, a mais
  antiga. Sem data, a observação vale como se tivesse uma meia-vida de
  idade.
- **falhas antes do AC:** as tentativas WA/TLE/MLE/RE/PE com data até a
  do AC (ou sem data);
- **não resolvido** se só há falhas; a data é a da última falha;
- CE e UNKNOWN não contam; um problema só com elas não entra.

### Dificuldade (`src/skills/difficulty.ts`)

- `cf-rating`: o próprio valor;
- `atcoder-difficulty`: a tabela linear por partes da ADR-T09-1;
- CSES: `a + b·ln(resolvedores) + 300 + deslocamento(seção)`, com `a` e
  `b` por mínimos quadrados nos problemas do catálogo do CF com rating e
  `solved_count ≥ 1`, e
  `deslocamento = 0,5 · b · ln(topo do conjunto / topo da seção)`, em que
  "topo" é o maior número de resolvedores (da seção, ou de todo o CSES);
- tudo é limitado a [800, 3500];
- **confiabilidade**, que multiplica o peso da observação: CF 1,0;
  AtCoder 0,8; CSES 0,6;
- os outros sites ficam sem dificuldade e não entram no ajuste (contam
  como "sem dificuldade" na saída).

### Crédito por nó (`src/skills/credit.ts`)

1. Conjunto efetivo de rótulos do problema (ADR-T03-3: `manual` >
   `agent` > `judge-tag`; agente = execução `ok` mais recente do
   `classify-problem`), só assunto e ideia.
2. **Sucesso** (o AC): cada rótulo vale `papel × confiança × nível`, com
   papel 1 (primária) ou 0,3 (secundária) e nível 0,3/0,6/1,0 (área/
   tópico/técnica e variação; ideia 1,0). Um ancestral a `k` níveis
   recebe esse valor × 0,5^k. Para cada nó, vale o **maior** valor entre
   os rótulos que chegam a ele (um problema conta uma vez por nó).
3. **Falha:** só as primárias, divididas pela confiança
   (`confiança / soma das confianças primárias da dimensão`) × nível; o
   ancestral recebe × 0,5^k, e as parcelas que chegam ao mesmo nó se
   **somam** (nunca passam de 1).
4. Nada desce para os filhos; armadilhas nunca recebem nada.

### Estimativa (`src/skills/estimate.ts`)

Modelo logístico da escala do CF: `P(resolver) = 1 / (1 + 10^((d − s)/400))`.
Para cada nó, `s` é a estimativa MAP de

`Σ wᵢ [yᵢ ln pᵢ + (1 − yᵢ) ln(1 − pᵢ)] − (s − μ)² / (2σ²)`

por Newton (côncava, então converge), com:

- observações de um problema resolvido: `y = 1` com o peso de sucesso;
  e `y = 0` com o peso de falha × 0,25 por falha antes do AC, até 0,75;
- problema não resolvido: `y = 0` com o peso de falha × 1;
- **problema perdido num contest** (um problema do catálogo do CF, com
  rating, de um contest em que tenho participação, que nunca tentei):
  `y = 0` com peso × 0,5, na data da participação (a mais recente, se
  houver mais de uma). Ele não tem rótulos de agente: as tags do CF dele,
  mapeadas pela taxonomia, contam como primárias de confiança 1 só para
  dividir a falha;
- `w = crédito × confiabilidade × 2^(−idade / 182,5 dias)`;
- prior: primeiro uma estimativa **global** com todos os problemas (peso
  1 cada) e prior N(1500, 500²); depois cada nó com prior
  N(global, 300²), que puxa nós com pouca evidência para o global;
- incerteza = `1 / √(informação de Fisher + 1/σ²)` no ponto MAP;
- `evidence_count` = problemas com dificuldade e peso > 0 no nó
  (incluindo os perdidos);
  `last_evidence_at` = a data mais recente entre eles.

### Sugestões para conferência (`src/skills/recommend.ts`)

Para um nó com estimativa `s`, os alvos são `r = round(s/100)·100 − 200`,
`r` e `r + 200`, limitados a [800, 3500]. Para cada alvo: entre os
problemas do catálogo do CF com rating exatamente `r`, que eu **nunca
tentei** e cujas tags mapeiam (`data/taxonomy.yaml`, `mappings.codeforces`)
para o nó ou um descendente dele, o do **contest mais recente** (o
problema que tenho menos chance de já ter visto); no empate, o de maior
`solved_count`, depois a letra. **Um problema aparece uma vez só** em toda
a saída: os nós escolhem do mais profundo para o mais raso (variação,
técnica, tópico, área; ideias por último), na ordem da taxonomia dentro
do mesmo nível, e um problema já escolhido sai da lista dos seguintes
(inclusive dos outros alvos do mesmo nó). Assim o problema com a tag
`shortest paths` fica em `shortest-paths`, e não em `graphs`. Sem
candidato, o alvo fica vazio. O link é
`https://codeforces.com/contest/<contest>/problem/<letra>`.
(A primeira versão escolhia o de maior `solved_count`, o que repetia os
mesmos clássicos antigos, como 5C e 1187E, em vários nós; o dono pediu a
troca depois da execução real.)

### Retrato e saída

- `skill_estimate`: uma linha por nó com evidência, `model_version = 1`,
  `computed_at` do relógio, valor, incerteza, contagem, última evidência
  e versão da taxonomia. `--dry-run` não grava.
- `lubu skills [--dimension subject|idea] [--min-evidence n] [--dry-run]
  [--report]`: a árvore da dimensão só com os nós que têm evidência (e os
  ancestrais deles), uma linha por nó `id  valor ± incerteza  (n)`, e
  embaixo a linha das três sugestões. O cabeçalho diz a versão do modelo,
  a data, quantos problemas têm dificuldade e quantos não têm, por site.
  Uma linha diz quantos problemas perdidos em contests entraram.
  `--min-evidence` (padrão 1) esconde nós com menos problemas. `--report`
  acrescenta o ajuste do CSES (`a`, `b`, desvio do resíduo) e, por seção,
  a mediana estimada e o deslocamento.

### Critérios

- **AC-1** — A migração `0004` cria `catalog_problem`, e o `sync judges`
  grava nela o problem set do CF (rating, `solvedCount`, tags) e a lista
  do CSES (seção e resolvedores), sem duplicar ao rodar de novo.
  *Test:* `src/store/migrations.test.ts`; `src/judges/codeforces.test.ts`
  › "codeforces problemset given statistics returns the solved counts";
  `src/judges/cses.test.ts` › "cses list given task details returns the
  solver counts"; `src/judges/sync.test.ts` › "sync judges writes the
  codeforces and cses catalogs once".
- **AC-2** — Um resultado por problema: AC presumido e AC do judge
  fundidos com a data mais confiável; falhas antes do AC contadas; CE e
  UNKNOWN ignorados; não resolvido com a data da última falha.
  *Test:* `src/skills/outcomes.test.ts`; `src/skills/outcomes.prop.test.ts`
  › "outcome of a problem does not depend on attempt order".
- **AC-3** — Dificuldade: CF direto; AtCoder pela tabela (monótona e
  contínua); CSES pelo ajuste mais 300 e metade da evasão; limites
  [800, 3500]; confiabilidade por site; outros sites sem dificuldade.
  *Test:* `src/skills/difficulty.test.ts`;
  `src/skills/difficulty.prop.test.ts` › "atcoder conversion is
  monotonic", "log fit recovers an exact line".
- **AC-4** — Crédito: pesos por papel, confiança e nível; metade por
  nível ao subir; nada desce; maior valor no sucesso, soma das parcelas
  primárias na falha; armadilhas fora; conjunto efetivo da ADR-T03-3.
  *Test:* `src/skills/credit.test.ts`; `src/skills/credit.prop.test.ts` ›
  "an ancestor never gets more credit than the labelled node", "failure
  credit at a node never exceeds 1".
- **AC-5** — Estimativa: Newton converge; um AC a mais nunca baixa a
  estimativa, uma falha a mais nunca a sobe, um AC mais difícil nunca dá
  estimativa menor, mais evidência nunca aumenta a incerteza; peso de
  recência é 1 hoje e 0,5 em 182,5 dias; sem evidência, a estimativa é o
  prior.
  *Test:* `src/skills/estimate.test.ts`; `src/skills/estimate.prop.test.ts`.
- **AC-6** — Sugestões: alvos −200/0/+200 arredondados; só problemas do CF
  não tentados, com tag que mapeia para o nó ou um descendente; contest
  mais recente, com desempate estável; nenhum problema repetido na saída,
  com os nós mais profundos escolhendo primeiro; alvo sem candidato fica
  vazio.
  *Test:* `src/skills/recommend.test.ts`; `src/skills/model.test.ts` ›
  "skill model never suggests one problem twice and lets deeper nodes
  pick first".
- **AC-7** — O modelo lê o banco (problemas, tentativas, rótulos,
  catálogo), calcula a global e os nós, e grava um retrato em
  `skill_estimate` (nada com `--dry-run`); a mesma entrada e o mesmo
  relógio dão o mesmo resultado.
  *Test:* `src/skills/model.test.ts`.
- **AC-8** — A saída: árvore só com nós com evidência e ancestrais,
  `valor ± incerteza (n)`, a linha das sugestões com link, o cabeçalho
  com as contagens por site, `--min-evidence` e o bloco do `--report`.
  *Test:* `src/skills/render.test.ts`.
- **AC-9** — `lubu skills [--dimension subject|idea] [--min-evidence n]
  [--dry-run] [--report]` liga tudo.
  *Test:* `src/cli/program.test.ts`.
- **AC-11** — Problemas perdidos: cada problema do catálogo do CF, com
  rating, de um contest em que participei e que nunca tentei conta como
  falha de peso 0,5 na data da participação, com as tags do CF como
  primárias da falha; um problema tentado ou resolvido depois não conta
  como perdido.
  *Test:* `src/skills/model.test.ts` › "skill model counts the untried
  problems of my contests as half failures"; `src/skills/credit.test.ts`
  › "missed labels map codeforces tags to primaries".
- **AC-10** — Execução real (`LUBU_HOME=.lubu`, depois de um
  `lubu sync judges` que enche o catálogo), com o resumo no *Log*. A
  escala global foi conferida pelo teste retroativo
  ([[Calibração do modelo de habilidade]]); a conferência do dono por
  tópico, com as sugestões, passou para essa proposta e não bloqueia a
  T09. *Prova:* o *Log*.

## Out of scope

- Dificuldade de gempro, `local:` e dmoj (task futura, por agente).
- Declarar como um contest foi encarado (conhecimento prévio); peso por
  modo de contest.
- Armadilhas e o crédito guiado por avaliação (T07).
- Plano de estudos e recomendações de treino (T10): as sugestões daqui
  são só para conferir a estimativa.
- Histórico/gráfico dos retratos.

## Files owned

- `src/skills/**` (o `src/skills/index.ts` vazio da fundação sai)
- `src/store/migrations/0004-catalog-problem.ts`, `src/store/migrations/index.ts`,
  `src/store/schema.ts`, `src/store/migrations.test.ts`, `src/store/db.test.ts`
- `src/judges/codeforces.ts`, `src/judges/cses.ts`, `src/judges/sync.ts` e
  os testes deles; `tests/fixtures/judges/**` (só se faltar algum campo)
- `src/cli/program.ts`, `src/cli/program.test.ts`
- `docs/architecture/Modelo de dados.md` (a tabela `catalog_problem`)
- `vitest.config.ts` (limiar de `src/skills/**`)
- `AGENTS.md` (o comando `lubu skills`)
- `docs/decisions/ADR-T09-1 …`

## Subtasks (one commit each)

- [x] spec — `docs(T09): specify skill model acceptance criteria`
- [x] tests — `test(T09): add failing tests for the skill model`
- [x] models — `feat(T09): add skill model types and catalog migration`
- [x] behaviour — `feat(T09): implement lubu skills`
- [x] quality — `chore(T09): pass lint, format and coverage ratchet`
- [x] revisão da execução real — `docs`, `test` e `feat(T09)` para os
      problemas perdidos e o +300 do CSES
- [x] docs — `docs(T09): record skill model log`

## Notas para o batch

- **Tamanho:** L. O grosso é o crédito, a estimativa e o catálogo.
- **Bloquear se:** o catálogo do CF não trouxer `problemStatistics`; ou a
  execução real der estimativas sem sentido (ex.: tudo no prior).
- **Fatia menor aceitável:** AC-1 a AC-9 sem a execução real.

## Log

- 2026-11-26 — Nota escrita a partir das respostas do dono (sessão
  anterior). Duas escolhas novas nesta sessão: o deslocamento do CSES
  corrige a evasão pela metade, e a tabela AtCoder → CF da ADR-T09-1 foi
  aceita como heurística.
- 2026-11-27 — Passos 1 a 6 feitos (`pnpm check` e `pnpm coverage`
  verdes). Teste novo no passo de qualidade: "skills given a data folder
  that cannot be created exits non-zero" (o ramo de erro do comando).
- 2026-11-27 — Primeira execução real (`sync judges --only
  codeforces,cses` encheu o catálogo: 11 541 problemas do CF, 11 194 com
  rating, e 400 do CSES; `skills --dry-run --report`):
  - estimativa global **2000 ± 55**, contra o meu rating atual do CF de
    1797 e a média de 1144 dos problemas do CF que resolvi. Com 1 030 AC
    e 21 tentados sem AC, só o prior e esses 21 seguram a estimativa, e
    todo nó fica entre 1850 e 2150;
  - CSES baixo demais no meio: medianas DP 841, Grafos 1000, Ordenação
    871; ajuste `a = 5173`, `b = −402`, desvio do resíduo 365; o
    deslocamento de evasão ia de −130 a −906 e piorava o quadro.
  O dono decidiu: (1) os problemas de contests do CF de que participei
  e que nunca tentei contam como falha de peso 0,5 (282 problemas,
  média 2386), com as tags do CF dividindo a falha; (2) o CSES perde o
  deslocamento e ganha +300. A ADR-T09-1 ainda é `proposed`, então foi
  editada no lugar (sem versão nova do modelo: nenhum retrato foi
  gravado com a primeira versão).
- 2026-11-27 — Segunda execução real (perdidos contando, CSES +300 sem
  deslocamento): 276 problemas perdidos entraram, mas a global **subiu**
  para 2128. Sem o deslocamento, as seções do fim do CSES ficaram altas
  demais (Counting 3169, Additional II 3021, Advanced Techniques 2538); só
  sem o CSES a global seria 1904. Um perdido em ~2386 diz pouco sobre quem
  está perto de 2100, então os perdidos puxam pouco. O dono decidiu
  **+300 e metade da evasão juntos** (Intro 1110, DP 1141, Grafos 1303,
  Matemática 1741, Advanced Techniques 1926, Additional II 2267).
- 2026-11-27 — AC-10, terceira execução real (`LUBU_HOME=.lubu`), com o
  retrato gravado (183 nós; refeito depois da correção abaixo, com os
  mesmos números):
  - 1 030 problemas com dificuldade (atcoder 313, cf 534, cses 183) e 332
    sem (gempro 56, `local:` 166, dmoj 7, AtCoder e CF sem rating 103);
    276 problemas perdidos em contests do CF;
  - ajuste do CSES `a = 5173`, `b = −402`, desvio do resíduo 365 em 11 180
    problemas do CF; medianas por seção de 1090 (Intro) e 1141 (DP) a 2267
    (Additional II);
  - global **2012 ± 48**, ainda uns 200 acima do meu rating do CF (1797):
    quase tudo é AC, e muitos AC difíceis são upsolves. Leitura: "o que
    resolvo com tempo", e não desempenho em contest;
  - assunto: de `implementation` 1874 ± 163 (642 problemas) a
    `monotonic-stack` 2274 ± 212 (8); áreas: basics 1981, greedy 1993, geometry
    2010, strings 2072, graphs 2079, dp 2082, trees 2133, math 2145,
    data-structures 2173. Ideias: de `idea-amortized-analysis` 1821 a
    `idea-contribution` 2206;
  - 44 dos 159 nós exibidos têm pelo menos uma sugestão do CF; técnicas
    sem tag do CF que mapeie para elas ficam com "—".
- 2026-11-27 — Para o review do dono: conferir alguns nós com as
  sugestões. Se a global continuar alta, as alavancas são o peso dos
  perdidos (0,5), o prior global e a confiabilidade do CSES, todas em
  `src/skills/params.ts` (mudança = versão nova do modelo).
- 2026-11-27 — Bug achado pelo `pnpm test:fuzz` (propriedades "one more
  solve never lowers the estimate" e "one more failure never raises the
  estimate"): o Newton da estimativa só bissectava quando o passo saía do
  intervalo, então passos que pulavam de uma ponta à outra encolhiam o
  intervalo devagar demais e as 200 iterações acabavam longe da raiz (no
  contraexemplo, 2199,9 com a raiz em ~2345). Correção: bissectar também
  quando o passo não cai à metade do penúltimo (o `rtsafe` do Numerical
  Recipes), e parar numa raiz exata em vez de bissectá-la. Teste:
  `tests/regressions/T09-newton-stall.test.ts`, vermelho antes do
  `fix(T09)`. Os números reais não mudaram.
- 2026-11-27 — Gates: `pnpm check` verde (70 arquivos, 388 testes, build
  ok), `pnpm coverage` verde (limiar novo de `src/skills/**`: linhas 100,
  statements 99, funções 100, branches 87; o que falta são fallbacks
  `?? 0` do `noUncheckedIndexedAccess` e empates que os dados não
  produzem), `pnpm test:fuzz` verde.
- 2026-11-27 — Backtest de calibração, antes da conferência do dono:
  [[Calibração do modelo de habilidade]]. Com o modelo da véspera de cada
  contest do CF, a estimativa global chegou a 1795 em 2026-01, e o meu
  rating depois daquele contest foi 1797. Em contest rendo cerca de 120
  abaixo da global e 200 abaixo dos nós. Três decisões pedidas na
  proposta; nenhuma mudança de código.
- 2026-11-27 — Sugestões refeitas a pedido do dono: contest mais recente
  primeiro (antes, o mais resolvido repetia clássicos como 5C e 1187E em
  vários nós), cada problema uma vez só, com os nós mais profundos
  escolhendo primeiro. Um teste novo do modelo supunha candidato em todo
  alvo, mas a semente tem um problema por rating e os de 1800 e 2000
  foram tentados; corrigido em commit `test` próprio antes do código. Na
  execução real: 42 nós com sugestão, nenhuma repetida, todas de contests
  de 2025–2026. Gates: `pnpm check` (391 testes) e `pnpm coverage` verdes.
- 2026-11-27 — Review: o dono aprovou o merge. A conferência dos ratings
  por tópico passa para a proposta [[Calibração do modelo de habilidade]]
  (AC-10 ajustado); se ela mudar algum número, vira o modelo v2, num ADR
  que emenda a ADR-T09-1. A ADR-T09-1 vai para `accepted`.

