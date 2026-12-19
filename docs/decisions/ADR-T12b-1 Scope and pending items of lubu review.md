---
id: ADR-T12b-1
title: Scope and pending items of lubu review
status: accepted
kind: decision
date: 2026-12-19
task: T12b
builds_on: [ADR-T06-1, ADR-T06-2, ADR-T12a-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T12b-1 Scope and pending items of lubu review

## Context

O debrief (T12b–T12d) precisa de uma resposta única para "o que falta
revisar". O banco tem cerca de 500 falhas antigas; o dono decidiu que, sem
alvo, só a participação mais recente aparece. Um mesmo texto, como `cf:2154`
ou `gempro:x`, tem a forma `<site>:<code>` e pode ser um contest ou um
problema.

## Decision

- **Escopo sem alvo:** a participação `live` ou `virtual` mais recente, por
  `started_at`, senão `captured_start_at`, depois o maior `id`. Uma sem data
  fica depois de todas as datadas.
- **Escopo com alvo:** o texto é lido com `problemFromText` (sem contest
  aberto) e `parseContest`. Um problema que o banco conhece, depois de seguir
  o `problem_alias`, vence; senão um `<site>:<code>` ou um nome vale como o
  contest que o banco conhece. Uma URL ou número de problema desconhecido não
  vira o contest dele. O que o banco não conhece é erro.
- **Contest:** as tentativas de todas as minhas participações nele, de
  qualquer modo. Tentativas sem participação (upsolve) não entram.
- **Pendências**, só quando a tentativa não tem causa `failure`
  (`currentCauses`, ADR-T12a-1):
  - falha (o mesmo conjunto de `src/skills/outcomes.ts`: WA, TLE, MLE, RE,
    PE);
  - `uncaptured` e sem nota;
  - `claimed_verdict` diferente do veredicto e sem nota.
- Ordem: data (`submitted_at`, senão `created_at`) crescente, depois `id`.
- O escopo e as pendências ficam em `src/review/pending.ts`, para os modos
  que perguntam reusarem.

## Alternatives considered

- **Listar todas as falhas do banco sem alvo** — recusado pelo dono.
- **Contest vence um `<site>:<code>` ambíguo** — um contest ainda se escolhe
  pela URL, e o `<site>:<code>` é a forma do id de problema no
  `lubu log --problem`.
- **Incluir os upsolves no contest** — o escopo pedido é a participação; um
  upsolve aparece ao indicar o problema.

## Consequences

- As pendências antigas só aparecem quando um contest ou problema é citado.
- CE e UNKNOWN nunca são falha, mas entram se divergirem do que eu disse ou
  não forem capturados.

## Rollback plan

Reverter a T12b: nenhum dado é gravado nem migrado.
