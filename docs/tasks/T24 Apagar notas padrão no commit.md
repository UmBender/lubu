---
id: T24
title: Apagar notas padrão no commit
status: in-progress
wave: 0
branch: task/T24-delete-default-notes
depends_on: [T22]
adrs: [ADR-T24-1]
feature:
tutorial:
tags: [task]
---

# T24 Apagar notas padrão no commit

## Goal

Depois de commitar uma unidade, o `lubu commit` apaga o `writeup.md` só com
o modelo e o `*.draw` vazio que estão untracked, para eles não ficarem no
`git status` do `~/comp`.

## Spec

Decisão: [[ADR-T24-1 lubu commit deletes untracked default notes]].

- **AC-1** — Depois de um commit confirmado (ou com `--yes`), as notas padrão
  untracked da unidade são apagadas e cada uma gera
  `deleted default <writeup|draw>: <caminho>`; elas somem do `git status`.
  *Test:* `src/cli/commit.test.ts` ›
  "commit given default notes deletes them after committing"
- **AC-2** — `--dry-run` e uma confirmação recusada não apagam nada.
  *Test:* `src/cli/commit.test.ts` ›
  "commit given default notes and a dry run or a refusal keeps them"
- **AC-3** — Uma nota padrão versionada no git e uma nota citada em
  `--except` não são apagadas.
  *Test:* `src/cli/commit.test.ts` ›
  "commit given a tracked default writeup or an excepted draw keeps them"
- **AC-4** — Uma nota que deixou de ser o modelo entre o plano e o commit
  (editada enquanto a confirmação esperava) não é apagada.
  *Test:* `src/cli/commit.test.ts` ›
  "commit given a default note edited before confirming keeps it"
- **AC-5** — `lubu help commit` diz que as notas padrão são apagadas depois do
  commit.
  *Test:* `src/cli/help.test.ts` › "help commit says default notes are deleted after the commit"

## Out of scope

- Ignorar `samples/` no `~/comp`; apagar pastas.

## Files owned

- `src/ingest/committer.ts`, `src/cli/commit.ts`, `src/cli/commit.test.ts`
- `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (linha do `lubu commit` e regra do `~/comp`)

## Subtasks (one commit each)

- [ ] spec — `docs(T24): …`
- [ ] tests — `test(T24): …`
- [ ] behaviour — `feat(T24): …`
- [ ] docs — `docs(T24): …`

## Log

- 2026-12-19 — Nota criada a pedido do dono, para as notas padrão não
  ficarem como untracked no `git status`.
