---
id: T30
title: Benchmark de pares nos contests
status: done
wave: 0
branch: task/T30-contest-peer-benchmarks
depends_on: [T04, T09, T29]
adrs: [ADR-T30-1]
feature: ""
tutorial: ""
tags: [task]
---

# T30 Benchmark de pares nos contests

## Goal

Comparar o tempo de resolução do usuário em cada questão de qualquer contest (não apenas Codeforces) com duas faixas de pares — **mesmo rating** (ex.: `rating ± 100`) e **rating maior** (ex.: `rating + 200` a `+ 400`, como referência de evolução) —, persistindo os resumos agregados (mediana, p25, p75 e tamanho da amostra por faixa) no banco e expondo esse contexto no `lubu eval` (e `lubu sync judges`). A interface de coleta é independente de judge, com adaptadores por site (Codeforces, AtCoder e demais judges que exponham standings ou dados de tempo); onde a fonte não disponibiliza standings públicos, o cálculo cai graciosamente para o benchmark pessoal da [[T29 Tempos do contest no avaliador]].

## Spec

Acceptance criteria. Each one names the test(s) that prove it.

- **AC-1** — Existe um modelo/tabela de benchmark agregado por `(problem_id, contest_id, band)` (`peer`, `higher`), guardando `median_minutes`, `p25_minutes`, `p75_minutes`, `sample_size`, `rating_low`, `rating_high`, `source` e `fetched_at` (sem armazenar dados pessoais de terceiros além das estatísticas agregadas). *Test:* `src/store/migrations.test.ts` › "migration creates contest peer benchmark table with band key", "peer benchmark migration goes down and up again keeping the old tables"; `src/store/config.test.ts` › "user config reads benchmarks settings and rejects invalid values"
- **AC-2** — Existe uma função pura para calcular `p25`, mediana e `p75` a partir dos pares `(rating, solveMinutes)` para as faixas `peer` (`userRating ± 100`) e `higher` (`userRating + 200` a `userRating + 400`), configuráveis, ignorando amostras abaixo do mínimo (ex.: `< 8`). *Test:* `src/judges/benchmarks.test.ts` › "peer benchmark computes p25 median p75 for peer and higher rating bands"; `src/judges/benchmarks.prop.test.ts`
- **AC-3** — A coleta de standings fica atrás de uma interface comum por judge (`PeerBenchmarkSource`), e o `lubu sync judges` a executa para os contests participados pelo usuário (usando cache de HTTP), cobrindo Codeforces (`contest.standings` + `contest.ratingChanges`) e desenhada para receber adaptadores de outros judges (ex.: AtCoder e gempro) sem mudar o schema nem o `lubu eval`. *Test:* `src/judges/codeforces.test.ts` › "codeforces adapter fetches contest standings and rating changes for peer benchmarks"; `src/judges/atcoder.test.ts` › "atcoder benchmark source reports explicit unavailability without network calls"; `src/judges/gempro.test.ts` › "gempro benchmark source reports explicit unavailability without network calls"; `src/judges/sync.test.ts` › "sync persists peer benchmarks for participated codeforces contests"
- **AC-4** — Quando um judge/contest não fornece standings públicos ou não há amostra suficiente na faixa, o benchmark não falha o `sync` nem o `eval`: registra ausência/motivo no relatório (`--report`) e o `lubu eval` mantém o tempo próprio da T29. *Test:* `src/judges/sync.test.ts` › "sync skips peer benchmark gracefully when judge source has no standings"; `src/judges/report.test.ts` › "sync report lists peer benchmark status and unavailability reasons"
- **AC-5** — O `lubu eval` inclui no prompt e na saída a comparação do tempo da tentativa com as faixas `peer` e `higher` quando disponíveis (ex.: `peers (1900±100): med 18m / p75 27m (n=140); higher (2100–2300): med 11m / p75 16m (n=65)`), e esses valores entram na chave de cache da avaliação. *Test:* `src/agents/eval/input.test.ts` › "eval context attaches stored peer and higher benchmarks when available"; `src/agents/eval/evaluate.test.ts` › "evaluate includes peer and higher rating benchmarks in prompt output and cache key"; `src/cli/eval.test.ts` › "eval command prints peer benchmarks in output and dry-run when available"

## Out of scope

- Armazenar handles ou submissões individuais de outros competidores no banco (somente estatísticas agregadas).
- Scraping autenticado ou contorno de CAPTCHA/anti-bot em qualquer judge.
- Criar ranking ou comparação social além das faixas agregadas de evolução.

## Files owned

- `src/store/` (`migrations/0008-peer-benchmark.ts`, `migrations/index.ts`, `schema.ts`, `config.ts`, `migrations.test.ts`, `db.test.ts`, `config.test.ts`)
- `src/judges/benchmarks.ts`
- `src/judges/benchmarks.test.ts`
- `src/judges/benchmarks.prop.test.ts`
- `src/judges/codeforces.ts`
- `src/judges/codeforces.test.ts`
- `src/judges/atcoder.ts`
- `src/judges/atcoder.test.ts`
- `src/judges/gempro.ts`
- `src/judges/gempro.test.ts`
- `src/judges/sync.ts`
- `src/judges/sync.test.ts`
- `src/judges/report.ts`
- `src/judges/report.test.ts`
- `src/agents/eval/input.ts`
- `src/agents/eval/input.test.ts`
- `src/agents/eval/prompt.ts`
- `src/agents/eval/evaluate.ts`
- `src/agents/eval/evaluate.test.ts`
- `src/cli/program.ts` (passa `config.benchmarks` para `syncJudges`)
- `src/cli/program.test.ts` (atualiza contagem de requisições de `sync judges` com os endpoints de benchmark)
- `src/cli/eval.test.ts` (verifica saída CLI e `--dry-run` com benchmarks)
- `tests/fixtures/judges.ts` e `tests/fixtures/judges/codeforces/contest.{standings,ratingChanges}-2183.json`
- `vitest.config.ts` (ratchet de cobertura se subir)
- `AGENTS.md` (documentação de benchmarks no `sync judges` e `eval`)

## Subtasks (one commit each)

- [x] spec — `docs(T30): spec cross-judge peer benchmarks for contests`
- [x] tests — `test(T30): add failing tests for benchmark aggregation and adapters`
- [x] models — `feat(T30): add peer benchmark migration and aggregation logic`
- [x] behaviour — `feat(T30): wire judge adapters into sync and eval`
- [x] quality — `chore(T30): run typecheck, lint and full test suite`
- [x] docs — `docs(T30): document peer benchmarks in AGENTS.md`

## Notas para o batch

- **Tamanho:** M–L — exige migração, interface de adaptador por judge, parsing de `contest.standings` + `ratingChanges` (CF) e checagem do que é possível publicamente em AtCoder/gempro, além da integração no `sync` e no `eval`.
- **Bloquear se:** confirmar, na hora de implementar os adaptadores de AtCoder e gempro, se existe endpoint público oficial sem login/CAPTCHA para tempos por participante; se não existir, registrar a decisão em ADR e deixar o adaptador pronto para quando houver fonte.
- **Fatia menor aceitável:** migração + agregação pura + adaptador Codeforces + integração no `lubu eval` com fallback limpo para os demais judges.

## Log

Motivação: pedido do dono após a avaliação do `atcoder:abc489` (2026-12-20) — comparar a velocidade de implementação em **todos os contests** (não só CF) com pares de mesmo rating e de rating maior (para evolução), pois a consistência varia entre judges.

- 2026-12-20 — UNATTENDED CHOICE: recorded ADR-T30-1 (incremental solve-time definition matching T29/T10, R-7 linear-interpolation quantiles, explicit unavailability for AtCoder and gempro adapters without authenticated scraping or anti-bot bypass, configurable `benchmarks:` block in `config.yaml`). Widened *Files owned* with `src/judges/report.{ts,test.ts}`, `src/judges/benchmarks.prop.test.ts`, `src/judges/{atcoder,gempro}.test.ts`, `src/agents/eval/input.test.ts`, `src/cli/{program.ts,program.test.ts,eval.test.ts}`, `tests/fixtures/judges*`, `vitest.config.ts`, and `AGENTS.md` to cover `--report`, property invariants, CLI integration, fixtures, coverage ratchet, and documentation.
- 2026-12-20 — Test fix commit (`72cd66a`): added `0008-peer-benchmark` to `src/store/db.test.ts` expected migration list and seeded a virtual AtCoder participation in `src/judges/sync.test.ts` (kenkoooo submissions do not create participations on their own).
- 2026-12-20 — Quality gates green: `pnpm check` (typecheck, lint 0 warnings, prettier, 174 test files / 1441 tests, build) and `pnpm coverage` (all thresholds met, `src/store/**` and `src/cli/**` at 100%, `src/judges/benchmarks.ts` at 100%).
- 2026-12-20 — Manual checks left for owner: run `lubu sync judges --report` on a real CF contest and check the aggregated `peer`/`higher` benchmark output in `lubu eval` (and `--dry-run`).
- 2026-12-21 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
