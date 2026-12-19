---
id: T21
title: Questões do CF e do AtCoder no listen
status: done
wave: 0
branch: task/T21-listen-questions
depends_on: [T18]
adrs: [ADR-T21-1]
feature:
tutorial:
tags: [task]
---

# T21 Questões do CF e do AtCoder no listen

## Goal

O `lubu listen` sabe criar uma questão avulsa do Codeforces e do AtCoder, não
só uma pasta de contest: com `--question` (ou um link `/problemset/` do CF) o
problema vai para `questions/<slug>/`, com os samples em `samples/main/` e um
`README.md` no modelo do `~/comp` cuja linha `refs:` dá a identidade ao
`submit` e ao `commit`. Toda pasta preparada pelo listen também ganha um
`sketch.draw` vazio, o nome padrão das notas visuais.

## Spec

Decisão: [[ADR-T21-1 Questions from Codeforces and AtCoder in lubu listen]].

- **AC-1** — `targetForCompanion` manda o `/problemset/` do CF para
  `questions/<slug>/` (problema `main`), com o slug do nome sem o prefixo de
  letra; os links de contest do CF, do gym, do AtCoder e do CodeChef continuam
  como antes.
  *Test:* `src/ingest/companion.test.ts` ›
  "companion target given judge URLs maps to L8 contest or question folders"
  (expectativa do `/problemset/` atualizada) e
  "companion target given a codeforces problemset link strips the letter from the slug"
- **AC-2** — Com `{ question: true }`, toda URL (CF contest, gym, AtCoder,
  CodeChef, CSES, outra) vai para `questions/<slug>/`, problema `main`; o
  prefixo `C. ` do CF e `E - ` do AtCoder sai do slug.
  *Test:* `src/ingest/companion.test.ts` ›
  "companion target in question mode sends every judge to a question folder";
  `src/ingest/companion.prop.test.ts` ›
  "companion target in question mode never maps to a contest folder"
- **AC-3** — Numa pasta de questão, `writeCompanionProblem` cria o
  `README.md` (`# <Nome>`, `refs: "<url>"`, `## Solução`) só se ele não existe,
  não cria `writeup.md`, e o link do README é lido de volta por `readmeLink`;
  pasta de contest continua sem `README.md`.
  *Test:* `src/ingest/companion.test.ts` ›
  "companion writer in a question folder creates the readme once and no writeup"
- **AC-4** — Se o `README.md` da pasta de questão já tem outro link em `refs:`,
  `handleCompanionRequest` devolve `400` citando a pasta e o link, e nada é
  escrito.
  *Test:* `src/ingest/companion.test.ts` ›
  "companion request handler given a question folder of another problem rejects it untouched"
- **AC-6** — Em toda pasta que recebe um problema (contest ou questão),
  `writeCompanionProblem` cria um `sketch.draw` vazio só se ele não existe,
  sem tocar num `sketch.draw` com conteúdo nem em outro `*.draw`; o listen
  imprime `+ sketch.draw` quando cria.
  *Test:* `src/ingest/companion.test.ts` ›
  "companion writer creates an empty sketch.draw once in contest and question folders";
  `src/cli/listen.test.ts` ›
  "listen command with question saves a codeforces contest link as a question"
- **AC-5** — `lubu listen --question` passa o modo adiante e imprime
  `+ README.md` quando cria o arquivo; `lubu help listen` mostra a flag com
  exemplo.
  *Test:* `src/cli/listen.test.ts` ›
  "listen command with question saves a codeforces contest link as a question";
  `src/cli/help.test.ts` › "help listen shows the question flag"

## Out of scope

- Trocar o slug para `_` (pastas antigas do `~/comp`).
- Criar arquivos de solução.

## Files owned

- `src/ingest/companion.ts`, `src/ingest/companion*.test.ts`
- `src/cli/listen.ts`, `src/cli/listen.test.ts`, `src/cli/program.ts`
- `src/cli/help.ts`, `src/cli/help.test.ts`
- `tests/fixtures/companion.ts`
- `AGENTS.md` (linha do `lubu listen`)

## Subtasks (one commit each)

- [x] spec — `docs(T21): specify questions and sketch.draw in lubu listen`
- [x] tests — `test(T21): align listen tests with questions and sketch.draw`
  e `test(T21): add failing tests for listen questions and sketch.draw`
- [x] models — `feat(T21): add question options and created flags to the listener`
- [x] behaviour — `feat(T21): save questions and sketch.draw from lubu listen`
- [x] docs — `docs(T21): move T21 to review`

## Log

- 2026-12-19 — Nota criada. Decisões do dono: `--question` mais o
  `/problemset/` do CF automático; criar o `README.md` (sem `writeup.md`) nas
  questões. Depois, durante a task: criar um `sketch.draw` vazio em toda
  pasta preparada (AC-6).
- 2026-12-19 — Testes antigos ajustados em commit próprio, antes do código,
  porque a decisão do dono muda o comportamento que eles descreviam (não
  estavam errados): o `/problemset/` do CF em `companion.test.ts` passa a
  esperar `questions/bar`; a lista do commit em "pending changes keeps sample
  files out…" passa a incluir o `sketch.draw`; o teste de lote do
  `listen.test.ts` troca o link `/problemset/` por um `/contest/2292/` (nova
  fixture `cfContestA`) para continuar testando lotes de contest.
- 2026-12-19 — Feito. Os testes novos falharam antes pela falta do
  comportamento. O slug continua o `slugify` com `-` (o mesmo do fallback do
  ADR-T18-1), embora a maioria das pastas antigas do `~/comp` use `_`; ficou
  fora do escopo. Sem commit de qualidade (nada a refatorar). Gates:
  `pnpm check` verde (1089 testes), `pnpm coverage` verde sem mudança de
  limiar.
- 2026-12-19 — Integrada na `main` com `git merge --no-ff` e marcada como `done` (conflito em `src/cli/help.test.ts` com a T20, resolvido mantendo os testes das duas).
