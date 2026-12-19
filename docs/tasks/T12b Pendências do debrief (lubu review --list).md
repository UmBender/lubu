---
id: T12b
title: Pendências do debrief (lubu review --list)
status: in-progress
wave: 3
branch: task/T12b-review-list
depends_on: [T12a]
adrs: [ADR-T12b-1]
feature:
tutorial:
tags: [task]
---

# T12b Pendências do debrief (lubu review --list)

## Goal

Saber o que falta revisar. `lubu review [contest|problema] --list` mostra as
pendências sem perguntar nada e sem gravar.

Base: [[Captura local das tentativas]] (C5) e [[ADR-T06-2 Local attempts first, the judge completes them]].

## Spec

Decisões: [[ADR-T12b-1 Scope and pending items of lubu review]].

- **AC-1** — Sem alvo, vale a participação `live` ou `virtual` mais recente
  (`started_at`, senão `captured_start_at`, depois `id`); com um contest,
  todas as minhas participações nele; com um problema, todas as tentativas
  dele. Um id antigo segue o alias. O alvo é `<site>:<code>`, `2154`,
  `2154B`, URL ou nome de contest; o que o banco não conhece é erro.
  Testes (`src/review/pending.test.ts`): `review scope given no target takes
  the most recent live or virtual participation`, `review scope given equal or
  missing start dates falls back to the captured start and the id`, `review
  scope given a contest takes every participation in it`, `review scope given
  a problem takes all its attempts`, `review scope given an old id follows the
  alias`, `review scope given an id of both a problem and a contest takes the
  problem`, `review scope given something unknown fails`;
  `src/cli/review.test.ts`: `review list given no target lists the pending
  attempts of the latest contest`, `review list given a contest or a problem
  lists its pending attempts`, `review list given an unknown target exits
  non-zero`.
- **AC-2** — São pendências, sempre sem causa de falha: falha (WA, TLE, MLE,
  RE, PE); tentativa `uncaptured` sem nota; veredicto divergente
  (`claimed_verdict` diferente) sem nota. Cada tentativa aparece uma vez, com
  todos os motivos. Testes (`src/review/pending.test.ts`): `pending reasons
  given each verdict and flag names what is missing`, `pending attempts given
  several reasons lists the attempt once with all of them`, `pending in scope
  given a fix cause still asks for the failure cause`.
- **AC-3** — Ordem por data, depois id. Cada linha usa o mesmo formato do
  `lubu log`, mais os motivos. Testes: `pending attempts given unordered
  attempts sorts by date then id` (`pending.test.ts`); `review render given
  pending attempts prints the log line and the reasons`
  (`src/review/render.test.ts`).
- **AC-4** — Sem pendências, diz isso, cita o contest olhado e como pedir
  outro. Sem nenhuma participação, explica como indicar um alvo. Testes
  (`render.test.ts`): `review render given nothing pending names the scope and
  how to ask for another`, `review render given a contest without
  participation says so`, `review render given no participation explains how
  to give a target`; (`review.test.ts`): `review list given an empty database
  explains how to give a target`.
- **AC-5** — Propriedade: uma tentativa com causa registrada (inclusive
  `unknown`) nunca volta como falha sem causa. Testes
  (`src/review/pending.prop.test.ts`): `pending attempts given a cause never
  report the attempt`; (`pending.test.ts`): `pending in scope given an unknown
  cause drops the attempt`.
- **AC-6** — Ajuda com exemplos em `src/cli/help.ts`. Testes
  (`src/cli/help.test.ts`): `help for each command includes usage and examples
  matching --help`, `help review shows the targets, the reasons and that it
  only reads`.

O comando não pergunta e não grava (`review.test.ts`: `review list changes
nothing and never asks`); sem `--list` ele recusa, até a T12c (`review
without --list is refused`).

## Out of scope

- Perguntar ou gravar (T12c).
- Mostrar a diff entre tentativas.

## Files owned

- `src/review/pending.ts`, `src/review/render.ts` e testes
- `src/ingest/attempt-log.ts` (só exportar o formato da linha)
- `src/cli/review.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `src/skills/outcomes.ts` (só exportar o conjunto das falhas, para não
  copiá-lo)
- `docs/tasks/T12b Pendências do debrief (lubu review --list).md` e os ADRs `ADR-T12b-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** M.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
