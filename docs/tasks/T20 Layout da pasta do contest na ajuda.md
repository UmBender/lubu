---
id: T20
title: Layout da pasta do contest na ajuda
status: done
wave: 0
branch: task/T20-contest-layout-help
depends_on: [T16, T17, T18]
adrs: []
feature:
tutorial:
tags: [task, docs]
---

# T20 Layout da pasta do contest na ajuda

## Goal

A ajuda do `lubu` explica como montar a pasta de um contest no `~/comp`
(layout `L8`, ADR-T17-1). Hoje `lubu help contest` e `lubu contest --help`
não dizem nada sobre pastas, e os exemplos de `lubu commit --help` ainda usam
caminhos antigos (`codeforces/2154`) que não seguem o `L8`.

## Reprodução

Em 2026-12-19, na `main` (`565fc44`): `lubu help contest` não cita
`contest/<site>/<contest>/`, e o dono não achou como nomear a pasta do
contest `cf:2297` (Codeforces Round 1141).

## Spec

- **AC-1** — `lubu help contest` (e `lubu contest --help`, que imprime o
  mesmo texto) mostra o layout `contest/<site>/<contest>/<problem>.<ext>`, o
  que vai em cada segmento, um exemplo completo de pasta (soluções por letra,
  `samples/`, `writeup.md`, `*.draw`, auxiliares deixados de fora) e como
  criá-la (`mkdir -p` ou `lubu listen`), como passo 0 do fluxo.
  *Test:* `src/cli/help.test.ts` ›
  "help contest shows the L8 folder layout with a full example"
- **AC-2** — Os exemplos de contest em `lubu commit --help` usam o layout
  `L8` (`contest/cf/2154`, `contest/atcoder/abc380`), e nenhum usa os
  caminhos antigos `codeforces/2154` ou `atcoder/abc380`.
  *Test:* `src/cli/help.test.ts` ›
  "help commit uses L8 paths in its contest examples"

A seção *Como usar durante um contest* do `AGENTS.md` ganha o mesmo passo
de criar a pasta.

## Out of scope

- Mudar o comportamento de `lubu commit`, `lubu listen` ou do layout.

## Files owned

- `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (seção do contest)

## Subtasks (one commit each)

- [x] spec — `docs(T20): specify the contest folder layout in the help`
- [x] tests — `test(T20): require the L8 folder layout in contest and commit help`
- [x] behaviour — `feat(T20): explain the L8 contest folder layout in the help`
- [x] docs — `docs(T20): …`

## Log

- 2026-12-19 — Nota criada a pedido do dono, que procurou no `--help` como
  montar a pasta do contest e não achou.
- 2026-12-19 — Feito na `task/T20-contest-layout-help`. Os dois testes
  falharam antes pelo motivo certo (texto ausente). Sem passo de modelos
  (nenhum tipo novo) e sem commit de qualidade (nada a refatorar; só texto
  de ajuda). O exemplo do `commit --help` que citava um nome de rodada usa o
  `cf:2297` (Codeforces Round 1141 (Div. 2), nome conferido no cache da API).
  Gates: `pnpm check` verde (1083 testes).
- 2026-12-19 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
