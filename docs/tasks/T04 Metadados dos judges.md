---
id: T04
title: Metadados dos judges
status: review
wave: 0
branch: task/T04-judge-metadata
depends_on: [T02, T03]
adrs: [ADR-0002, ADR-0003, ADR-T02-2, ADR-T03-2, ADR-T03-3, ADR-T04-1, ADR-T04-2]
feature:
tutorial:
tags: [task]
---

# T04 Metadados dos judges

## Goal

Existe o comando `lubu sync judges`. Ele consulta o Codeforces, o
AtCoder Problems (kenkoooo) e o CSES e:

- preenche nome, url, contest e dificuldade dos problemas do banco;
- resolve os problemas provisórios `local:` da T02 quando há um único
  problema real que bate ([[ADR-T02-2 Provisional problems for comp solutions]]);
- importa as minhas submissões antigas como tentativas sem código
  (origens `cf-api` e `atcoder-api`) e as minhas participações no CF;
- grava as tags dos judges como rótulos `judge-tag` da taxonomia;
- mostra quantos problemas ficaram com rótulo, por site, e quantos ainda
  precisam do classificador (T08).

Toda a rede fica em `src/judges/`, com cache em disco, intervalo mínimo
entre requisições por host, timeout e repetição com espera. Uma fonte que
falha não derruba as outras.

## Decisões do dono (2026-11-26)

- **Handles:** Codeforces `bendr`, AtCoder `bender`. Ficam em
  `<dados>/config.yaml` (fora do git), e as flags `--cf-handle` e
  `--atcoder-handle` têm precedência.
- **Provisórios:** só match único. `cf-round` (número do round →
  `contest.list`, letra → problema), `cses-name` (nome exato na lista do
  CSES) e `problem-name` no CF e no AtCoder quando o nome normalizado bate
  com um único problema, dando preferência aos problemas em que eu
  submeti. `contest-name`, `manual`, `codechef-contest` e `gempro` ficam
  para o `lubu fix` e para a T05. As tentativas de um `cf-round` resolvido
  sobem para `exact` (o método é sempre grau B).
- **Histórico:** toda submissão vira tentativa, criando o problema se ele
  não estiver no banco. O `user.rating` do CF vira participação ao vivo
  com colocação e rating antes e depois.
- **Execução:** tudo nesta sessão interativa, inclusive gravar as
  fixtures das APIs reais e rodar o `sync` de verdade.

## Spec

### Módulos

- `src/judges/http.ts` — `HttpGet` (a função que faz o GET; a real fica
  em `src/judges/fetch.ts`), `politeClient` (intervalo mínimo por host
  medido pelo `Clock`, timeout, até 3 repetições com espera dobrando a
  partir de 2 s em erro de rede, 429 e 5xx; outro 4xx falha na hora) e
  `cachedClient` (`<dados>/cache/<host>/<sha256 da url>.json` com url,
  data e corpo; validade por url; `refresh` ignora o cache).
- `src/judges/codeforces.ts`, `atcoder.ts`, `cses.ts` — clientes com
  schemas zod; a lista do CSES é HTML lido com cheerio.
- `src/judges/verdicts.ts` — veredicto do judge → `AC`…`UNKNOWN` ou
  `null` (ainda julgando, ignorado).
- `src/judges/names.ts` — normalização de nome, leitura do nome de um
  contest do CF, match de `cf-round` e dificuldade do AtCoder.
- `src/judges/sync.ts` — `syncJudges`, uma transação por fonte.
- `src/judges/report.ts` — o relatório.
- `src/store/config.ts` — `<dados>/config.yaml`.

Política de rede e cache e o tratamento dos dados ficam no
[[ADR-T04-1 Judge sync - network, cache and sources]]; a resolução dos
provisórios e as tentativas dos judges, no
[[ADR-T04-2 Resolving provisional problems and judge attempts]].

### Critérios

- **AC-1** — O cliente educado espera o intervalo mínimo do host entre
  duas requisições, repete erro de rede, 429 e 5xx com espera dobrando,
  desiste depois de 3 repetições e falha na hora num 404.
  *Test:* `src/judges/http.test.ts` › "polite client given two calls to
  the same host waits the minimum interval", "polite client given a 503
  retries with doubling waits", "polite client given only failures gives
  up after three retries", "polite client given a 404 fails without
  retrying", "polite client passes the timeout to the getter".
- **AC-2** — O cache devolve do disco uma resposta dentro da validade,
  busca de novo uma vencida, ignora o disco com `refresh` e grava a url e
  a data junto do corpo.
  *Test:* `src/judges/http.test.ts` › "cached client within max age
  reads the disk", "cached client past max age fetches again", "cached
  client with refresh ignores the disk", "cached client stores url and
  fetch date".
- **AC-3** — O cliente do Codeforces lê as respostas gravadas de
  `problemset.problems`, `contest.list` (normal e gym), `user.status` e
  `user.rating`, e um `status: FAILED` vira erro com o comentário.
  *Test:* `src/judges/codeforces.test.ts` › "codeforces client parses
  the recorded problemset", "… contest list", "… user status", "… user
  rating", "… gym contest list", "codeforces client given a
  FAILED status throws its comment".
- **AC-4** — O cliente do AtCoder Problems lê problemas, modelos de
  dificuldade, contests, a relação contest–problema e submissões, e
  pagina as submissões enquanto a página vier cheia (500). O contest de
  um problema é o mais antigo em que ele aparece (o `problems.json`
  aponta para o último reuso, em geral um AtCoder Daily Training).
  *Test:* `src/judges/atcoder.test.ts` › "atcoder client parses the
  recorded problems, models and contests", "atcoder client pages
  submissions until a short page", "atcoder home contest of a problem is
  the earliest contest that has it".
- **AC-5** — O parser da lista do CSES devolve código, nome e categoria
  de cada tarefa, ignorando a seção de navegação.
  *Test:* `src/judges/cses.test.ts` › "cses parser given the recorded
  list returns code, name and category", "cses parser ignores the general
  section".
- **AC-6** — Os veredictos do CF e do AtCoder viram o enum do banco;
  `TESTING`/`WJ` viram `null`; os sem equivalente viram `UNKNOWN` com a
  mensagem original. Todo veredicto mapeado é do enum.
  *Test:* `src/judges/verdicts.test.ts` › "cf verdict maps the known
  verdicts", "atcoder verdict maps the known results", "verdicts still
  judging map to null"; `src/judges/verdicts.prop.test.ts` › "any verdict
  string maps to null or a database verdict".
- **AC-7** — O match de `cf-round` acha o contest pelo número e pela
  série (Codeforces, Educational, Global, outras séries com nome, e
  nomes sem número como "good bye 2025"), tolera erros de digitação de
  "educational", usa a divisão para separar Div. 1 e Div. 2 do mesmo
  round, e devolve `null` com o motivo quando não há um único contest.
  *Test:* `src/judges/names.test.ts` › "cf round match given …" (um caso
  por forma vista no comp); `src/judges/names.prop.test.ts` › "cf contest
  name parse reads back the generated series, number and division",
  "normalize name is idempotent", "atcoder difficulty is positive and
  monotonic".
- **AC-8** — Os problemas do banco com site `cf`, `atcoder` e `cses`
  ganham nome, url, contest, letra, dificuldade e `metadata_source`; os
  contests são criados com nome, início e duração.
  *Test:* `src/judges/sync.test.ts` › "sync fills name, url and
  difficulty of known problems", "sync creates the contests of known
  problems".
- **AC-9** — Provisórios: um `cf-round`, `cses-name` ou `problem-name`
  com um único match vira o problema real (criado se preciso), as
  tentativas mudam de problema (uma duplicada por código é apagada), as
  de `cf-round` sobem para `exact`, o alias é gravado e a pendência e o
  problema `local:` somem. Sem match ou com mais de um, fica como está,
  com o motivo no relatório. Os outros métodos não são tocados.
  Reimportar o comp depois não recria o provisório.
  *Test:* `src/judges/sync.test.ts` › "sync resolves a cf round
  provisional and raises its attempts to exact", "sync resolves a cses
  name provisional", "sync resolves a problem name provisional preferring
  my submissions", "sync leaves an ambiguous problem name unresolved",
  "sync merges an attempt whose code is already on the real problem",
  "sync leaves contest-name and manual lookups untouched", "comp import
  after a sync does not recreate a resolved provisional".
- **AC-10** — Submissões viram tentativas (`cf-api`/`atcoder-api`) com
  veredicto, mensagem, data exata, linguagem, tempo, memória, teste que
  falhou e id externo; rodar de novo não duplica; um problema que não
  está no banco é criado; os handles de colegas de time nunca são
  gravados. Participações do CF: `user.rating` → `live` com colocação e
  rating; submissões `VIRTUAL` → `virtual`; as tentativas apontam para a
  participação.
  *Test:* `src/judges/sync.test.ts` › "sync imports my cf submissions as
  attempts", "sync imports my atcoder submissions as attempts", "sync run
  twice adds nothing the second time", "sync creates the problem of a
  submission outside the database", "sync never stores a teammate
  handle", "sync records rated contests as live participations", "sync
  links virtual submissions to a virtual participation".
- **AC-11** — Tags do CF e categorias do CSES viram rótulos `judge-tag`,
  `secondary`, confiança 1, com a versão da taxonomia e a tag em
  `source_detail`; rodar de novo substitui sem duplicar; rótulos de outras
  fontes ficam; tags fora do mapa aparecem no relatório.
  *Test:* `src/judges/sync.test.ts` › "sync labels problems from judge
  tags", "sync replaces its own labels on a second run", "sync keeps
  labels of other sources", "sync reports unmapped tags".
- **AC-12** — Uma fonte que falha aparece como falha no relatório e não
  grava nada; as outras seguem. Sem handle, a parte do usuário é pulada
  com aviso. Um gym que não está no `contest.list` (mashup privado)
  vira aviso e é nomeado `Gym <id>`, não falha.
  *Test:* `src/judges/sync.test.ts` › "sync given a failing source
  records the failure and runs the others", "sync without a handle skips
  my submissions with a warning", "sync given a gym contest missing from
  the list warns and names it by id".
- **AC-13** — O relatório mostra, por site, problemas com e sem rótulo;
  provisórios resolvidos e pendentes por método (com os motivos no modo
  detalhado); tentativas e participações novas; fontes que falharam e
  tags não mapeadas.
  *Test:* `src/judges/report.test.ts` › "sync summary lists labels per
  site and what needs the classifier", "sync report lists unresolved
  provisionals with reasons", "sync summary lists failed sources".
- **AC-14** — `<dados>/config.yaml` dá os handles; as flags têm
  precedência; arquivo ausente é configuração vazia; arquivo inválido é
  erro com o caminho.
  *Test:* `src/store/config.test.ts` › "user config given no file is
  empty", "user config reads the handles", "user config given an invalid
  file throws with its path".
- **AC-15** — `lubu sync judges [--only <fontes>] [--cf-handle h]
  [--atcoder-handle h] [--refresh] [--report]` liga tudo, com o GET
  injetado pelos testes e o `fetch` real só no `main.ts`.
  *Test:* `src/cli/program.test.ts` › "sync judges command syncs into the
  data dir and prints the summary", "sync judges with only cses skips the
  other sources", "sync judges flags override the config handles".
- **AC-16** — Execução real (`LUBU_HOME=.lubu`, depois do `import comp`)
  com o resumo no *Log*. *Prova:* o *Log*.

## Out of scope

- CodeChef: não há API pública estável (a oficial foi descontinuada);
  os 13 provisórios `codechef-contest` ficam pendentes.
- Participações no AtCoder (o kenkoooo não dá o histórico de contests;
  o `atcoder.jp` daria, numa task futura).
- Juntar a tentativa `comp` (AC presumido) com o AC do judge do mesmo
  código: as duas ficam, com origens diferentes; a T09 decide como
  contar.
- Match aproximado de nome, `contest-name` ("first contest") e os sites
  sem API (USACO, Kattis, SPOJ…): `lubu fix`.
- O scraper do gempro (T05) e o classificador (T08).
- Mudar a taxonomia: tags não mapeadas (ex.: `communication`) só
  aparecem no relatório.

## Files owned

- `src/judges/*.ts` e testes (o `src/judges/index.ts` vazio da fundação
  sai)
- `src/store/config.ts` e teste
- `src/cli/program.ts`, `src/cli/main.ts`, `src/cli/program.test.ts`
- `tests/fixtures/judges/**` (respostas gravadas, recortadas e sem dados
  de terceiros) e `tests/fixtures/judges.ts` (o GET falso)
- `tests/regressions/T04-good-bye-2025.test.ts` (bug achado na execução
  real, ver *Log*)
- `vitest.config.ts` (limiar de `src/judges/**`; `src/judges/fetch.ts`
  fora da cobertura, como o `main.ts`)
- `AGENTS.md` (o comando `lubu sync judges`)
- `docs/architecture/Modelo de dados.md` (o `config.yaml` e o cache)
- `docs/decisions/ADR-T04-1 …`, `ADR-T04-2 …`

## Subtasks (one commit each)

- [x] spec — `docs(T04): specify judge metadata acceptance criteria`
- [x] tests — `test(T04): add failing tests for judge sync`
- [x] models — `feat(T04): add judge clients, schemas and sync types`
- [x] behaviour — `feat(T04): implement lubu sync judges`
- [x] quality — `chore(T04): pass lint, format and coverage ratchet`
- [x] docs — `docs(T04): record judge metadata log`

## Notas para o batch

- **Tamanho:** L. O grosso é a resolução dos provisórios e as
  submissões.
- **Bloquear se:** uma API mudar de formato a ponto de os schemas
  rejeitarem a resposta real.
- **Fatia menor aceitável:** AC-1 a AC-8 e AC-11 sem as submissões.

## Log

- 2026-11-26 — Decisões do dono antes do código, registradas acima.
  Respostas reais consultadas uma vez para o formato: `problemset` com
  11 541 problemas (11 194 com rating), 930 submissões no CF (380 ao
  vivo, 120 virtuais, 430 de prática; 76 em gym, 34 de time), 75
  contests com rating, 494 submissões no AtCoder.
- 2026-11-26 — Spec corrigida antes dos testes: o `contest.standings`
  respondeu `FAILED` ("You have to be authenticated") para os três gyms
  testados (106796, 101908, 104555). O nome de um gym vem do
  `contest.list?gym=true` (2 705 contests, cerca de 1 MB, cache de 24 h).
  Os ADR-T04-1 e ADR-T04-2 ficam `proposed` até o review.
- 2026-11-26 — Spec corrigida antes dos testes: o `problems.json` do
  kenkoooo dá como contest de `abc363_a` o `adt_easy_20261119_2` (o
  último reuso). O contest de cada problema passa a vir do
  `contest-problem.json`: o de início mais antigo.
- 2026-11-26 — Fixtures: recortes das respostas reais de 2026-11-26
  (`tests/fixtures/judges/`), com o meu handle trocado por `lubu-owner`,
  os colegas de time por `teammate-<n>`, o nome do time por `team-<n>` e
  sem `preparedBy`/`websiteUrl` nos gyms. O HTML do CSES ficou com as 3
  primeiras tarefas de cada seção e as que os testes citam.
- 2026-11-26 — Comportamento: todos os testes passaram com o código do
  passo 5; nenhum teste mudou. Detalhes que os testes não fixam:
  - as fontes rodam na ordem `codeforces`, `atcoder`, `cses`, e cada uma
    busca tudo antes de abrir a transação;
  - um problema do CF é criado a partir da própria submissão quando não
    está no `problemset` (gyms); o mesmo vale para o contest, com o nome
    `Gym <id>` ou `Contest <id>`;
  - a contagem `labels` do resumo é de rótulos gravados nesta execução
    (a sincronização regrava os seus a cada vez), não de rótulos novos.
- 2026-11-26 — Qualidade: o lint pediu o `cause` no erro de YAML do
  `config.yaml`; o laço de repetição do `politeClient` foi simplificado
  sem mudar o comportamento; teste novo "sync judges given an empty
  source list exits non-zero" para o ramo da lista vazia.
- 2026-11-26 — Cobertura: `src/judges/**` ganhou limiar no valor atingido
  (linhas 99, statements 98, funções 100, branches 84). O que falta são os
  `?? null` dos campos opcionais das APIs e guardas para respostas que as
  fixtures não têm (JSON inválido, contest sem início). O `fetch.ts` (a
  rede real) fica fora da cobertura, como o `main.ts`. `src/cli/**` e
  `src/store/**` continuam em 100.
- 2026-11-26 — Bug achado na execução real: "good bye 2025" batia com
  dois contests, "Good Bye 2025" (2178) e "Good Bye 2024: 2025 is NEAR"
  (2053), porque um nome sem número de round aceitava qualquer contest
  que tivesse todas as palavras. Correção: entre vários, ficam os que não
  têm palavras a mais. Teste: `tests/regressions/T04-good-bye-2025.test.ts`
  › "cf round match given good bye 2025 picks the contest with exactly
  those words", commitado vermelho antes do `fix(T04)`.
- 2026-11-26 — AC-16, execução real (`LUBU_HOME=.lubu node bin/lubu.js
  sync judges --report`, depois do `import comp` da T02, cerca de 24 s):
  - codeforces: 33 problemas atualizados, 552 criados, 930 tentativas,
    103 participações (81 ao vivo, 22 virtuais), 1 543 rótulos;
  - atcoder: 263 atualizados, 104 criados, 494 tentativas;
  - cses: 30 atualizados, 153 criados, 180 rótulos;
  - provisórios: 540 resolvidos (536 na primeira execução e os 4 de
    "good bye 2025" depois da correção), 221 pendentes: `gempro` 66,
    `contest-name` 69 (59 CF, 10 AtCoder), `manual` 57, `codechef-contest`
    13, `cf-round` 4 (letras C sem C1/C2 no contest: 2065C, 2143C2,
    2143D, 2171C), `problem-name` 7 e `cses-name` 5 (nomes com erro de
    digitação no comp, como "sumbarray sums i", ou que não são do CF);
  - rótulos por site: cf 542 de 585, cses 180 de 183, atcoder 0 de 367
    (sem tags), dmoj 0 de 7, `local` 0 de 221. Precisam do classificador:
    641 problemas;
  - tentativas `comp` com `exact`: 619 de 1 100 (eram 335);
  - segunda execução (do cache): nada novo. `lubu import comp` depois:
    0 novas, 1 100 inalteradas (segue os aliases). O `~/comp` ficou igual.
- 2026-11-26 — Gates: `pnpm check` verde (44 arquivos, 217 testes, build
  ok), `pnpm coverage` verde, `pnpm test:fuzz` verde.
- 2026-11-26 — Review do dono: tentativas só da API são um teto baixo
  para o futuro. Proposta [[Captura local das tentativas]]: captura
  local como fonte da verdade, API como reforço e histórico. A T04
  continua correta para o histórico; o ADR-T04-2 ganhou a consequência.
- 2026-11-26 — Review: o dono aceitou a proposta (veredictos e as seis
  decisões) e pediu o merge. ADR-T04-1 e ADR-T04-2 vão para `accepted`.
