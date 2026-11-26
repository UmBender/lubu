---
id: T02
title: Importador do comp
status: review
wave: 0
branch: task/T02-comp-import
depends_on: [T01, T03]
adrs: [ADR-0002, ADR-0003, ADR-T01-1, ADR-T03-2, ADR-T02-1, ADR-T02-2, ADR-T02-3]
feature:
tutorial:
tags: [task]
---

# T02 Importador do comp

## Goal

Existe o comando `lubu import comp [--path ~/comp] [--report]`. Ele lê só
o git do `~/comp` (um ref, `HEAD` por padrão, nunca o working tree), nunca
escreve nele e transforma cada solução principal numa tentativa
(`attempt`) com origem `comp`, veredicto AC presumido, data `upper-bound`
(a data do commit que criou o arquivo) e a confiança da identificação. O
código vai para o armazém por hash. Rodar de novo não duplica nada.

Com ele vêm:

- a resolução do diretório de dados (`LUBU_HOME`, XDG,
  `~/.local/share/lubu`) e o armazém de código por hash, decididos no
  [[ADR-T03-2 SQLite data model]];
- o parser das mensagens de commit (G1–G6) e o classificador de layout
  (L1–L7) do [[Inventário do comp]];
- as regras de exclusão em `data/comp-import.yaml` e os overrides em
  `data/comp-overrides.yaml`, a base do futuro `lubu fix`;
- os problemas provisórios `local:` com a pendência de consulta
  (`problem_lookup`) e os aliases (`problem_alias`) que a T04 preenche
  ([[ADR-T02-2 Provisional problems for comp solutions]]);
- um relatório do que entrou, do que ficou de fora e por quê, e do que é
  ambíguo, com a sugestão de override.

## Decisões do dono (2026-11-26)

- **Grau B** (rodadas do Codeforces pelo nome, CSES pelo nome, CodeChef
  Starters): problema provisório `local:<slug>` mais uma linha em
  `problem_lookup`; a T04 cria o problema real, re-aponta as tentativas e
  grava `problem_alias`. Vale também para os graus C e D
  ([[ADR-T02-2 Provisional problems for comp solutions]]).
- **`<letra><dígito>`** (`c1.cpp`, `c2.cpp`, `d1/`…) é subproblema (C1,
  C2), não arquivo auxiliar. Emenda o ADR-T01-1
  ([[ADR-T02-3 Subproblems and outputless sources in the comp import]]).
- **Sem saída**: toda fonte que não escreve nada na saída fica de fora
  (os templates puros e as tentativas inacabadas), com o motivo
  `no-output` no relatório (mesmo ADR).

## Spec

Termos: **grau** A (exato direto), B (exato com consulta), C (heurístico)
e D (sem identificação), como no [[Inventário do comp]]. A confiança
gravada na tentativa é `exact` para A, `heuristic` para B e C e `unknown`
para D.

- **AC-1** — Diretório de dados: `LUBU_HOME` (relativo à pasta atual),
  senão `$XDG_DATA_HOME/lubu` (só se absoluto, como manda o XDG), senão
  `$HOME/.local/share/lubu`. Sem nenhum deles, erro.
  *Test:* `src/store/data-dir.test.ts` › "data dir given LUBU_HOME
  resolves it against the working folder", "data dir without LUBU_HOME
  uses XDG_DATA_HOME", "data dir without LUBU_HOME nor XDG uses the home
  share folder", "data dir given a relative XDG_DATA_HOME ignores it",
  "data dir without any variable throws".
- **AC-2** — Armazém de código: `code/<aa>/<sha256>.<ext>` relativo ao
  diretório de dados, SHA-256 dos bytes, um arquivo por conteúdo, nunca
  sobrescrito.
  *Test:* `src/store/code-store.test.ts` › "code store writes the bytes
  under the hash path", "code store given the same content twice keeps
  one file", "code store never overwrites an existing file", "code store
  given a bad extension throws"; `src/store/code-store.prop.test.ts` ›
  "code path depends only on the content and the extension".
- **AC-3** — Migração `0002-problem-lookup`: tabelas `problem_lookup`
  (pendência de um problema provisório `local:`: fonte, site alvo,
  método, contest, divisão, letra, nome) e `problem_alias` (id antigo →
  problema real). Migrar para baixo remove as duas.
  *Test:* `src/store/migrations.test.ts` › "migrating up creates every
  table with the declared columns", "migrating down removes every table",
  "problem lookup only accepts a provisional local problem", "problem
  alias to a missing problem or to itself is rejected";
  `src/store/db.test.ts` › "migrate to latest returns applied names and
  nothing on a second run".
- **AC-4** — Leitura do git, só leitura e só do ref: `git log -z
  --name-status -M`, `git ls-tree -r -z` e `git cat-file --batch`. Cada
  arquivo ganha o commit que o criou, seguindo renomeações. O working
  tree é ignorado e o repositório fica idêntico depois da importação.
  *Test:* `src/ingest/git-log.test.ts` › "log parser given renames, empty
  commits and odd paths returns every change", "tree parser keeps blobs
  and skips links and submodules", "blob batch parser splits contents by
  size", "origin map gives each path the commit that first added it";
  `src/ingest/git-log.prop.test.ts` › "log parser reads back any
  formatted history", "blob batch parser reads back any batch";
  `src/ingest/comp-import.test.ts` › "import reads the ref and ignores
  the working tree", "import never writes to the repository".
- **AC-5** — Parser de commit (G1–G6): devolve regra, tipo (`contest`,
  `question`, `virtual contest`), nome, a parte do meio entre o primeiro
  e o último `from` (lista ou contest), o site normalizado (erros de
  digitação, `gempro judge`, `usaco <ano> <divisão>` com ano e divisão à
  parte, site inferido pelo nome do contest) ou "fora da gramática".
  *Test:* `src/ingest/commit-grammar.test.ts` › "commit grammar given
  real messages returns rule, kind, name and site", "commit grammar given
  maintenance or notes messages returns none", "site normalizer fixes
  typos and splits the usaco year and division", "site normalizer infers
  the site from the contest name"; `src/ingest/commit-grammar.prop.test.ts`
  › "any message generated by a rule parses back to that rule".
- **AC-6** — Classificador de layout (L1–L7): devolve o layout, a unidade
  (pasta do contest, da questão, item da lista), a letra ou o nome, e o
  papel (principal ou auxiliar). Uma fonte principal por problema:
  `<letra>.<ext>` ou `<letra>/main.<ext>` nos contests, `main`, `a` ou
  `src/Main.kt` nas questões, com prioridade de linguagem (C++ antes de
  Python). `<letra><dígito>` é subproblema.
  *Test:* `src/ingest/layout.test.ts` › "layout classifier given real
  paths returns layout, unit and letter", "main picker keeps one source
  per problem and marks the rest auxiliary", "letter with a digit is a
  subproblem"; `src/ingest/layout.prop.test.ts` › "any generated contest
  or question path classifies to its unit and letter".
- **AC-7** — Exclusões em `data/comp-import.yaml`: regras por raiz
  (`refs/`, `icpc_prep/`, `advent_of_code/`, `kotlin/`, `algols/`,
  `gempro/seletiva/`), por pasta (`atcoder`), por nome de arquivo
  (`combined.cpp`, `expander.py`, `base.cpp`, `template.cpp`) e por
  commit de origem (os quatro commits em massa). Só contam como fonte as
  extensões listadas no arquivo. Cada regra de caminho traz exemplos
  reais, e um teste garante que ela os exclui. Além das regras: os
  auxiliares (AC-6) e as fontes sem saída (`no-output`, comentários
  ignorados) ficam de fora.
  *Test:* `src/ingest/config.test.ts` › "import rules file loads and
  every path rule excludes its examples", "import rules never exclude a
  main solution example", "import rules given an invalid file report the
  field"; `src/ingest/output.test.ts` › "output detector given a bare
  template finds no output", "output detector ignores commented output
  and stream ties", "output detector given a line comment before code
  still sees the output", "output detector given python or kotlin print
  finds output"; `src/ingest/comp-import.test.ts` › "import excludes mass
  commits, auxiliaries, library copies and outputless files with their
  rule".
- **AC-8** — Identidade e grau de cada solução:
  - **A:** link de README (Codeforces, AtCoder, CSES, DMOJ; link de
    contest mais a letra), AtCoder Beginner/Regular/Grand e Weekday pelo
    nome (`atcoder:abc483_a`, `atcoder:awc0110_a`);
  - **B:** rodada do Codeforces pelo nome (com a divisão), questão do
    CSES pelo nome e CodeChef Starters: problema provisório e pendência
    com método `cf-round`, `cses-name` ou `codechef-contest`;
  - **C:** questão do Codeforces ou AtCoder pelo nome (`problem-name`),
    contest por nome livre ou ordinal (`contest-name`), gempro
    (`gempro`), sites sem API (`manual`) e as pastas de commits que
    misturam problemas (o nome do commit vale só para a pasta que casa
    com ele; as outras usam o nome da pasta);
  - **D:** site desconhecido, commit fora da gramática ou tipo do commit
    diferente do layout: `local:comp-<unidade>`, método `manual`.

  Ids provisórios: `local:<site>-<slug do contest sem o nome do
  site>-<letra>` ou `local:<site>-<slug do nome>`; slug em kebab-case
  ASCII.
  *Test:* `src/ingest/identity.test.ts` › "identity from a readme link is
  exact", "atcoder contests are exact from the name", "codeforces rounds,
  cses names and codechef starters become provisional with a lookup",
  "questions on codeforces or atcoder by name are heuristic", "mixed
  commit gives the name only to the matching folder", "unknown site or
  kind mismatch gives an unknown identity"; `src/ingest/identity.prop.test.ts`
  › "slug is idempotent kebab-case ascii".
- **AC-9** — Overrides em `data/comp-overrides.yaml`: caminho (arquivo ou
  pasta) → `ignore`, `problem: <id>` ou `contest: <id>` (com a letra do
  layout), mais `name`/`url` opcionais e `reason` obrigatório. Vale o
  caminho mais específico. Um override com identidade reinclui um
  auxiliar, uma fonte sem saída ou um arquivo de commit em massa, mas
  nunca o que as regras de raiz, pasta ou nome excluem (código de
  terceiros e artefatos). A identidade vinda de override é `exact`.
  *Test:* `src/ingest/config.test.ts` › "overrides file loads", "override
  given both ignore and problem is rejected"; `src/ingest/identity.test.ts`
  › "override problem or contest wins over the commit", "most specific
  override path wins"; `src/ingest/comp-import.test.ts` › "override
  ignores a folder and re-includes an excluded file but never a third
  party one".
- **AC-10** — Tentativas: uma por solução principal, origem `comp`,
  veredicto `AC` presumido, data do autor do commit de origem em UTC com
  precisão `upper-bound`, linguagem, confiança, `source_ref` = caminho no
  comp e o código no armazém. Os problemas e contests exatos são criados
  se faltarem (nunca sobrescritos). Rodar de novo não insere nada, e uma
  tentativa `commit` (T11) com o mesmo problema e código não é
  duplicada.
  *Test:* `src/ingest/comp-import.test.ts` › "import creates one presumed
  AC attempt per main solution with the commit date as upper bound",
  "renamed file keeps the date of the commit that first added it",
  "second import inserts nothing", "attempt recorded by lubu commit with
  the same problem and code is not duplicated".
- **AC-11** — Identidade que muda não duplica: a importação segue o
  `problem_alias` (gravado pela T04) e, quando um override muda o
  problema de uma solução já importada, move a tentativa (mesmo
  `source_ref` e código) em vez de criar outra. Um problema provisório
  que fica sem tentativas é apagado junto com a pendência.
  *Test:* `src/ingest/comp-import.test.ts` › "import follows a problem
  alias written by the judge lookup", "re-import after an override moves
  the attempt instead of duplicating it".
- **AC-12** — Relatório: sempre um resumo (importadas por grau, por
  confiança e por site; novas, já presentes e movidas; excluídas por
  regra; fontes ignoradas por não serem código). Com `--report`, também
  a lista das excluídas por regra e as ambíguas (C e D) agrupadas por
  pasta, com a sugestão de override em YAML.
  *Test:* `src/ingest/report.test.ts` › "summary counts imported,
  excluded and ambiguous solutions", "detailed report lists exclusions by
  rule and ambiguous folders with an override suggestion".
- **AC-13** — CLI: `lubu import comp [--path <dir>] [--ref <ref>]
  [--report] [--rules <file>] [--overrides <file>]`. `--path` padrão
  `$HOME/comp`; regras e overrides padrão em `data/`. Cria o diretório
  de dados e o banco, migra e importa. Uma pasta que não é repositório
  git sai com código diferente de zero.
  *Test:* `src/cli/program.test.ts` › "import comp command imports into
  the data dir and prints the summary", "import comp given a folder that
  is not a git repository exits non-zero"; `tests/import-comp.test.ts` ›
  "lubu import comp run twice from another folder adds nothing the
  second time".
- **AC-14** — Execução real no `~/comp` (só leitura, `LUBU_HOME=.lubu`)
  com o resumo do relatório no *Log*. *Prova:* o *Log*.

## Out of scope

- Consultar as APIs dos judges para resolver os provisórios (T04) e o
  scraper do gempro (T05).
- O comando `lubu fix` (só o arquivo de overrides que ele vai editar).
- Participações (`participation`) e contests virtuais: o comp não diz se
  o contest foi ao vivo ou virtual.
- Os trailers do `lubu commit` (T11, AC-7 dela).
- Rótulos da taxonomia (T04, T08).

## Files owned

- `src/ingest/*.ts` e testes (o `src/ingest/index.ts` vazio da fundação
  sai)
- `src/store/data-dir.ts`, `src/store/code-store.ts` e testes
- `src/store/migrations/0002-problem-lookup.ts`,
  `src/store/migrations/index.ts`, `src/store/schema.ts`,
  `src/store/migrations.test.ts`, `src/store/db.test.ts`
- `src/cli/program.ts`, `src/cli/main.ts`, `src/cli/program.test.ts`
- `data/comp-import.yaml`, `data/comp-overrides.yaml`
- `tests/fixtures/comp-repo.ts` (repositório de fixture e READMEs com
  links), `tests/import-comp.test.ts`
- `vitest.config.ts` (limiar de `src/ingest/**`)
- `AGENTS.md` (`data/` e o comando `lubu import comp`),
  `docs/architecture/Modelo de dados.md` (as duas tabelas novas)
- `docs/decisions/ADR-T02-1 …`, `ADR-T02-2 …`, `ADR-T02-3 …`

## Subtasks (one commit each)

- [x] spec — `docs(T02): specify comp importer acceptance criteria`
- [x] tests — `test(T02): add failing tests for the comp importer`
- [x] models — `feat(T02): add comp import types, rules and migration`
- [x] behaviour — `feat(T02): implement lubu import comp`
- [x] quality — `chore(T02): pass lint, format and coverage ratchet`
- [x] docs — `docs(T02): record comp importer log`

## Notas para o batch

- **Tamanho:** L. O grosso é a identidade (gramática × layout × README ×
  overrides) e o repositório de fixture.
- **Bloquear se:** a execução real no `~/comp` mostrar uma categoria nova
  que nenhuma regra cobre (registre e pare em `review`).
- **Fatia menor aceitável:** AC-1 a AC-10 sem o relatório detalhado.

## Log

- 2026-11-26 — Decisões do dono antes do código (grau B, `<letra><dígito>`
  e fontes sem saída), registradas acima e nos ADR-T02-2 e ADR-T02-3.
- 2026-11-26 — Spec, testes e modelos commitados na sessão interativa.
  O `src/store/db.test.ts` agora espera também `0002-problem-lookup` na
  lista de migrações aplicadas (migração nova, não teste afrouxado).
  O override `gempro/time_needed_to_buy_tickets` → `ignore` foi semeado
  em `data/comp-overrides.yaml` (exercício no estilo LeetCode, fora das
  contagens da T01).
- 2026-11-26 — Comportamento (batch): todos os `todo` do passo 4
  implementados conforme as notas do plano; nenhum tipo ou assinatura do
  passo 4 mudou. Detalhes que os testes não fixam:
  - o detector de saída trata `'` depois de dígito como separador de
    dígitos do C++14 (`1'000'000`), não como literal;
  - o link de README só vira `url` do problema quando aponta para um
    problema (link de contest + letra fica sem `url`);
  - a limpeza de provisórios também preserva um `local:` que seja alvo
    de `problem_alias`.
- 2026-11-26 — Qualidade: lint pediu três ajustes no código e um num
  teste de propriedade (`git-log.prop.test.ts`): o filtro de assunto com
  caracteres de controle numa regex (`no-control-regex`) foi reescrito
  com `includes`, mesmo conjunto de caracteres excluídos, então o teste
  não ficou mais fraco. Testes novos: `src/ingest/git.test.ts` (leitura
  do ref, ref desconhecido), "import excludes a source outside every
  layout as no-layout" e "import comp given an overrides file resolves it
  against the working folder". `src/cli/program.ts`: a mensagem de erro
  usa `(error as Error).message` (tudo o que a importação lança é
  `Error`).
- 2026-11-26 — Cobertura: `src/ingest/**` ganhou limiar em
  `vitest.config.ts` no valor atingido (linhas 98, statements 97,
  funções 100, branches 84). O que falta são os `?? ""` exigidos pelo
  `noUncheckedIndexedAccess` e guardas defensivas sem caminho real
  (laço de aliases com mais de 10 saltos, saída truncada do
  `git cat-file`, commit de origem ausente). `src/store/**` e
  `src/cli/**` continuam em 100.
- 2026-11-26 — Gates: `pnpm check` verde (32 arquivos, 131 testes, build
  ok), `pnpm coverage` verde, `pnpm test:fuzz` verde.
- 2026-11-26 — UNATTENDED CHOICE: AC-14 (execução real no `~/comp`) não
  foi feita. Nesta sessão o acesso ao `~/comp` foi recusado, inclusive nas
  formas da allowlist do plano (`LUBU_HOME=.lubu node bin/lubu.js import
  comp --path /home/bender/comp --report` e `git -C /home/bender/comp log
  …`). Como o resto está verde e a nota aceita uma fatia menor, a task
  para em `review` com o AC-14 pendente. **Para o dono:** rodar
  `LUBU_HOME=.lubu node bin/lubu.js import comp --path ~/comp --report`,
  colar o resumo aqui e comparar com o inventário (cerca de 1 120
  importadas). ADR-T02-1 continua `proposed`.
- 2026-11-26 — AC-14, execução real feita na sessão interativa:
  `LUBU_HOME=.lubu node bin/lubu.js import comp --path ~/comp --report`
  no `685b0e0` (HEAD). **1 100 soluções importadas** (A 335, B 455, C 296,
  D 14; exact 335, heuristic 751, unknown 14). Por site: cf 451, atcoder
  314, cses 192, gempro 66, usaco 21, codechef 13, kattis 10, dmoj 7,
  spoj 7, qoj 2, teamscode 2, uva 1, desconhecido 14. **368 excluídos**:
  commits em massa 131 (`a7b51390` 67, `0d3ced03` 49, `a909100f` 9,
  `991c2b2e` 6), raízes 128 (`refs/` 42, `algols/` 41, `icpc_prep/` 23,
  `gempro/seletiva/` 10, `kotlin/` 10, `advent_of_code/` 2), arquivos 58
  (`combined.cpp` 38, `expander.py` 15, `base.cpp` 3, `template.cpp` 2),
  sem saída 30, auxiliares 19, override 2. 5 318 arquivos não são código.
  Ambíguos: 310 soluções em 208 pastas (C e D). Os 14 D são
  `contest/virtual/5` (5, tipo do commit não bate com a pasta),
  `dp_study/frog1` e `frog1push`, e 7 `questions/` sem site reconhecido.
  O inventário previa cerca de 1 120; a diferença vem dos 30 sem saída
  (ADR-T02-3, decidido depois do inventário). Nenhuma categoria nova sem
  regra, então a condição de bloqueio não se aplica. Segunda execução: 0
  novas, 1 100 inalteradas. O `~/comp` ficou igual (mesmo `git status`
  antes e depois). ADR-T02-1 vai para `accepted`.
