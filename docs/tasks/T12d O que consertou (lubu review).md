---
id: T12d
title: O que consertou (lubu review)
status: todo
wave: 5
branch: task/T12d-review-fix
depends_on: [T12c]
adrs: []
feature:
tutorial:
tags: [task]
---

# T12d O que consertou (lubu review)

## Goal

Depois das falhas de um problema que terminou em AC, o `lubu review` também
pergunta o que consertou, com a mesma lista de causas.

Base: [[Captura local das tentativas]] (C4 e C5).

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Para um problema com falha antes do primeiro AC, o AC vira pendência enquanto não tiver uma linha `fix` em `attempt_cause`. Problema sem falha antes do AC nunca vira.
- **AC-2** — A pergunta vem depois das falhas do mesmo problema, oferece a última causa registrada como padrão (`=` aceita) e segue as regras da T12c para Enter, `?` e `q`.
- **AC-3** — `--attempt <id do AC> --fix <causa> [--note <texto>]` grava sem perguntar; `--fix` numa falha e `--cause` num AC falham.
- **AC-4** — `--list` mostra a pendência com um motivo próprio.
- **AC-5** — Ajuda atualizada em `src/cli/help.ts`.

## Out of scope

- Mostrar a diff entre a última falha e o AC.
- Usar o `fix` em `lubu skills`.

## Files owned

- `src/review/**`
- `src/cli/review.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T12d O que consertou (lubu review).md` e os ADRs `ADR-T12d-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** S.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
