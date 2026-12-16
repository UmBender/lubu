---
id: T12b
title: Pendências do debrief (lubu review --list)
status: todo
wave: 3
branch: task/T12b-review-list
depends_on: [T12a]
adrs: []
feature:
tutorial:
tags: [task]
---

# T12b Pendências do debrief (lubu review --list)

## Goal

Saber o que falta revisar. `lubu review [contest|problema] --list` mostra as
pendências sem perguntar nada e sem gravar.

Base: [[Captura local das tentativas]] (C5) e [[ADR-T06-2 Local attempts first, the judge completes them]].

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Sem alvo, vale a participação `live` ou `virtual` mais recente; com um contest, todas as minhas participações nele; com um problema, todas as tentativas dele. Um id antigo segue o alias.
- **AC-2** — São pendências: falha (WA, TLE, MLE, RE, PE) sem causa; tentativa `uncaptured` sem causa e sem nota; veredicto divergente (`claimed_verdict` diferente) sem causa e sem nota. Cada tentativa aparece uma vez, com todos os motivos.
- **AC-3** — Ordem por data, depois id. Cada linha usa o mesmo formato do `lubu log`, mais os motivos.
- **AC-4** — Sem pendências, diz isso, cita o contest olhado e como pedir outro. Sem nenhuma participação, explica como indicar um alvo.
- **AC-5** — Propriedade: uma tentativa com causa registrada (inclusive `unknown`) nunca volta como falha sem causa.
- **AC-6** — Ajuda com exemplos em `src/cli/help.ts`.

## Out of scope

- Perguntar ou gravar (T12c).
- Mostrar a diff entre tentativas.

## Files owned

- `src/review/pending.ts`, `src/review/render.ts` e testes
- `src/ingest/attempt-log.ts` (só exportar o formato da linha)
- `src/cli/review.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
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
