---
id: ADR-T02-2
title: Provisional problems for comp solutions
status: accepted
kind: decision
date: 2026-11-26
task: T02
builds_on: [ADR-T01-1, ADR-T03-2]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T02-2 Provisional problems for comp solutions

## Context

Só cerca de um terço das soluções do `~/comp` tem o id do problema no
judge direto do texto (grau A do [[Inventário do comp]]). As de grau B
(rodadas do Codeforces pelo nome, CSES pelo nome, CodeChef Starters)
precisam de uma consulta às listas dos judges, que é trabalho da T04. As
de grau C e D precisam de heurística, do scraper do gempro (T05) ou de um
override. Mas `attempt.problem_id` é obrigatório (ADR-T03-2), e a
importação precisa continuar idempotente quando o id real aparecer.

## Decision

O dono escolheu, em 2026-11-26:

- **Toda solução vira tentativa já na T02.** As que não têm id exato
  apontam para um **problema provisório** `local:<slug>`, com o nome e a
  letra conhecidos e `metadata_source = 'comp'`. Exemplos:
  `local:cf-round-1065-div-3-a`, `local:cses-increasing-array-queries`,
  `local:codechef-starters-265-a`, `local:comp-dp-study-frog1push`.
- **Pendência em `problem_lookup`** (migração `0002-problem-lookup`):
  uma linha por problema provisório, com a fonte (`comp`), o site alvo, o
  método (`cf-round`, `cses-name`, `codechef-contest`, `problem-name`,
  `contest-name`, `gempro`, `manual`), o nome do contest como escrito, a
  divisão, a letra e o nome do problema. O banco só aceita pendência de
  problema `local:`.
- **Alias em `problem_alias`**: id antigo → problema real. Quem resolve
  (T04, T05 ou `lubu fix`) cria o problema real, move as tentativas,
  grava o alias e pode apagar o provisório. A importação segue o alias
  antes de gravar, então reimportar não recria o provisório.
- **Confiança na tentativa:** `exact` para o grau A e para override,
  `heuristic` para B e C, `unknown` para D. Quem resolve um B pode subir
  para `exact`.

## Alternatives considered

- **Fila sem tentativa** (`comp_pending`, a tentativa nasce na T04) —
  mais simples, mas deixa cerca de 37 % das soluções fora do banco até a
  T04.
- **Id provisório no site real** (`cf:round-1065-div3-A`) renomeado
  depois — fere a regra de que o código é o código nativo do judge e
  exige atualizar todas as chaves estrangeiras.

## Consequences

- O banco tem problemas `local:` que não são problemas "locais" de
  verdade; a pendência é que diz o que eles esperam.
- A T04 tem um contrato claro: ler `problem_lookup` por método, resolver,
  mover tentativas e gravar `problem_alias`.
- Dois nomes diferentes para a mesma rodada viram dois provisórios; a
  T04 aponta os dois para o mesmo problema real.

## Rollback plan

A migração `0002` tem `down`. Voltar à fila sem tentativa é uma migração
nova que move as tentativas provisórias para a fila, com ADR que emenda
este.
