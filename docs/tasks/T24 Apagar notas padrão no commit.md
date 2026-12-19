---
id: T24
title: Apagar notas padrão no commit
status: done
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

- [x] spec — `docs(T24): specify deleting untracked default notes after commit`
- [x] tests — `test(T24): expect the default draw gone after the commit`,
  `test(T24): add failing tests for deleting default notes` e
  `test(T24): answer the site and name questions in the interactive tests`
- [x] behaviour — `feat(T24): delete untracked default notes after the commit`
- [x] docs — `docs(T24): move T24 to review`

## Log

- 2026-12-19 — Nota criada a pedido do dono, para as notas padrão não
  ficarem como untracked no `git status`.
- 2026-12-19 — O teste da T22 "commit given default notes warns before
  confirming and leaves them out" conferia que o `sketch.draw` continuava
  untracked depois do commit; com o ADR-T24-1 ele passa a esperar que suma
  (commit próprio, antes do código).
- 2026-12-19 — Bug nos meus testes novos, achado ao depurar: os testes
  interativos respondiam `y`/`n` à pergunta do site (o commit pergunta site e
  nome antes da confirmação), então os do AC-2 (recusa) e do AC-4 (edição
  durante a confirmação) passavam sem chegar nela. Corrigidos em commit
  próprio antes do código, conferindo agora que a confirmação é a última
  pergunta e que o commit (ou a recusa) acontece.
- 2026-12-19 — Feito. Os testes do AC-1 e do AC-5 falharam antes pela falta
  do comportamento; AC-2, AC-3 e AC-4 são guardas e já passavam. Sem passo
  de modelos nem de qualidade. Gates: `pnpm check` verde (1103 testes),
  `pnpm coverage` verde sem mudança de limiar.
- 2026-12-19 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
