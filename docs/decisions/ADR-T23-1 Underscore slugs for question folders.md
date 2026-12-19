---
id: ADR-T23-1
title: Underscore slugs for question folders
status: accepted
kind: decision
date: 2026-12-19
task: T23
builds_on: [ADR-T18-1, ADR-T21-1]
amends: [ADR-T18-1, ADR-T21-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T23-1 Underscore slugs for question folders

## Context

O `lubu listen` nomeia as pastas `questions/<slug>/` com o `slugify` de
`src/ingest/identity.ts`, que separa as palavras com `-` (ADR-T18-1,
ADR-T21-1). No `~/comp`, em 2026-12-19, 362 das pastas de `questions/` usam
`_` e só 11 usam `-` (ex.: `two_movies`, `1d_country`).

## Decision

Decisão do dono (2026-12-19): as pastas de questão criadas pelo
`lubu listen` usam `_` entre as palavras. O slug é o do `slugify` (minúsculas
ASCII, sem acentos, qualquer sequência fora de `[a-z0-9]` vira um separador,
sem separador nas pontas) com `_` no lugar de `-`; continua `problem` quando
fica vazio. Vale para todas as pastas de questão do listen: `/problemset/` do
CF, `--question`, CodeChef sem contest e os outros judges.

O `slugify` em si não muda: ele também é usado na identidade dos problemas
(`local:`), que não pode mudar.

## Alternatives considered

- **Trocar o `slugify` global** — mudaria ids `local:` já gravados no banco.
- **Manter `-`** — destoa de quase todas as pastas existentes.

## Consequences

- Pastas novas seguem o padrão antigo do `~/comp`; pastas já criadas com `-`
  não são renomeadas (o listen nunca move nada).
- Um problema recebido de novo depois da troca vai para a pasta com `_`, e
  não para uma antiga com `-`.

## Rollback plan

Reverter os commits da `T23` e registrar um ADR de rollback apontando para
`ADR-T23-1`.
