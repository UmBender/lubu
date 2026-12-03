---
id: ADR-T11-2
title: Comp commit units, ids and the database-free first slice
status: accepted
kind: decision
date: 2026-12-03
task: T11
builds_on: [ADR-T01-1, ADR-T02-1, ADR-T02-2, ADR-T11-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T11-2 Comp commit units, ids and the database-free first slice

## Context

O dono quer padronizar os commits do `~/comp` já, antes da captura local
(T06), para todos os judges e o CF. A nota da T11 fixa o formato, mas não
como cada pasta vira commit nem de onde sai o id de cada problema.

## Decision

- **Primeira fatia sem banco:** `lubu commit` não lê nem grava o banco. A
  ligação com as tentativas e a leitura dos trailers (AC-6 e AC-7) vêm
  depois da T06.
- **Unidade e tipo** saem do caminho, pelos layouts da T02: layouts de
  contest viram `contest`, `tem_que_saber/` vira `list` e o resto,
  `question`. `contest/virtual/` é contest virtual.
- **Títulos:** `feat: add [virtual ]contest <nome> from <site>`,
  `feat: add question <nome> from <site>` e, para lista,
  `feat: add question <item> from <lista> from <site>`, em minúsculas.
- **Sites:** qualquer um. Os conhecidos são normalizados (`cf` vira
  `codeforces`); os outros ficam como escritos.
- **Ids dos problemas:** as mesmas regras do `lubu import comp` aplicadas
  ao título, ao caminho e ao link do `README.md`, para o importador e o
  commit nunca discordarem. `--contest <id>` dá o id exato no CF, AtCoder
  e CodeChef, e `--problem <arquivo>=<id>` vence tudo. Sem id de judge
  fica o `local:` provisório da importação.
- **Fontes sem saída** (template ou tentativa inacabada, ADR-T02-3) ficam
  fora, como na importação.
- `--except <arquivo>` deixa de fora o que não foi resolvido.

## Alternatives considered

- **Esperar a T06** — o dono precisa do commit agora.
- **Inventar ids como `gempro:<contest>-<letra>`** — não são os ids do
  gempro e criariam problemas duplicados.

## Consequences

- Commits novos já são lidos pela importação atual pelo título.
- Os trailers ficam gravados e só passam a valer como exatos com o AC-7.

## Rollback plan

Reverter os commits da T11; os commits já feitos no `~/comp` continuam
válidos para a importação.
