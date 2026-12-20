---
id: T12d
title: O que consertou (lubu review)
status: done
wave: 5
branch: task/T12d-review-fix
depends_on: [T12c]
adrs: [ADR-T12d-1]
feature:
tutorial:
tags: [task]
---

# T12d O que consertou (lubu review)

## Goal

Depois das falhas de um problema que terminou em AC, o `lubu review` também
pergunta o que consertou, com a mesma lista de causas.

Base: [[Captura local das tentativas]] (C4 e C5).

## Spec

Decisões em [[ADR-T12d-1 First AC fix cause in lubu review]].

- **AC-1** — Para um problema com falha (`FAILURES`: WA, TLE, MLE, RE, PE) antes do primeiro AC, esse AC vira pendência (`fix`) enquanto não tiver uma linha `fix` em `attempt_cause`. Problema sem falha antes do primeiro AC, segundo AC, e CE/UNKNOWN como única tentativa anterior nunca viram pendência. No escopo de participação (`latest` ou `contest`), entram o primeiro AC dentro da participação e o upsolve posterior (`participation_id` nulo) de um problema que falhou nela (um upsolve incluído só pelo `fix` traz apenas o motivo `fix`); um AC em outra participação não entra.
  - Testes: `find fix targets given attempts marks only the first AC after a failure`, `pending in scope given a problem with failure before first AC lists the AC as fix`, `pending in scope given a fix cause drops the fix reason`, `pending in scope given a contest includes a later upsolve AC of a failed problem`, `pending in scope given a contest excludes an AC in another participation and keeps upsolve reasons scoped`, `pending in scope given a problem with an earlier AC before contest failure does not mark the upsolve`, `pending in scope given a contest includes an AC with a failure before it in earlier history`, `pending attempts properties` (AC-1).
- **AC-2** — Na sessão interativa, a pergunta do `fix` vem depois das falhas do mesmo problema, oferece como padrão a última causa `failure` gravada para o problema (`=` aceita; sem padrão, `=` explica e pergunta de novo) e segue as regras da T12c para `Enter`, `?`, `q` e entrada inválida ou ambígua. Um AC com `uncaptured`/`diverged` junto com `fix` pergunta o `fix` primeiro e mantém o outro motivo pendente.
  - Testes: `review session given a failure and AC asks for fix with the failure cause as default`, `review session given equals accepts the default fix cause`, `review session given equals with no prior failure cause explains and asks again`, `review session given enter question mark invalid or q on fix follows T12c rules`, `review session given a failure cause recorded earlier offers it as default for the AC`, `review session given an uncaptured AC with fix asks for fix first`.
- **AC-3** — `--attempt <id do AC> --fix <causa> [--note <texto>]` grava com papel `fix` sem perguntar (aceitando os mesmos formatos de causa da T12c). `--fix` numa falha (ou CE/UNKNOWN) e `--cause` num AC falham sem gravar. `--cause` e `--fix` juntos, `--list` com flags de gravação, alvo posicional com flags de gravação ou flags incompletas falham.
  - Testes: `review given --attempt and --fix records a fix cause without asking`, `review given --attempt and --fix with a prefix saves the canonical fix cause`, `review given --attempt with --fix on a failure or --cause on an AC fails`, `review given conflicting or incomplete fix flags fails`.
- **AC-4** — `--list` mostra a pendência do AC com o motivo próprio `AC without fix`.
  - Testes: `review render given a fix pending attempt prints the fix reason`, `review list given no target lists the pending attempts of the latest contest`.
- **AC-5** — Ajuda atualizada em `src/cli/help.ts` (mostrando `--fix`, `AC without fix`, `=` e a diferença entre `--cause` e `--fix`) e em `AGENTS.md`.
  - Testes: `help review shows --fix, AC without fix and default acceptance`.

## Out of scope

- Mostrar a diff entre a última falha e o AC.
- Usar o `fix` em `lubu skills`.

## Files owned

- `src/review/**`
- `src/cli/review.ts`, `src/cli/review.test.ts`
- `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando `lubu review`)
- `docs/tasks/T12d O que consertou (lubu review).md` e `docs/decisions/ADR-T12d-1 First AC fix cause in lubu review.md`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** S.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
- 2026-12-20: spec detalhado (AC-1 a AC-5) e ADR-T12d-1 aceito (primeiro AC
  com falha antes, regra de escopo com upsolve posterior, causa padrão por
  problema via `currentCauses(db, "failure")` e flag `--fix` só para AC).
  Branch criada a partir de `task/T12c-review-causes` (`task/T12d-review-fix`).
- 2026-12-20: três testes existentes em `src/cli/review.test.ts` foram
  atualizados no commit de testes porque a fixture `seeded()` tem um AC (`#3`)
  depois de um WA (`#2`), passando a esperar `#3` como pendência `fix`.
- 2026-12-20: qualidade: `src/review/session.ts` precisou de um teste extra
  para cobrir comparação de `created_at` e correção com mesmo timestamp em
  `latestFailureCause`, mantendo `src/review/**` em 100/100/100/100.
  Prettier aplicado em 4 arquivos.
- 2026-12-20: `pnpm check` verde (157 arquivos, 1214 testes, typecheck, lint
  sem avisos, prettier e build); `pnpm coverage` verde (`src/review/**` e
  `src/cli/**` em 100% nas quatro métricas). Status em `review`.
- 2026-12-20 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
