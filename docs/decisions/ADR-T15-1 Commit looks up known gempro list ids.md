---
id: ADR-T15-1
title: Commit looks up known gempro list ids
status: accepted
kind: decision
date: 2026-12-03
task: T15
builds_on: [ADR-T02-2, ADR-T04-2, ADR-T05-1, ADR-T06-1]
amends: [ADR-T11-2]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T15-1 Commit looks up known gempro list ids

## Context

O ADR-T11-2 tira o id de cada problema das mesmas regras do `lubu import
comp`, que não consultam o banco. Um item de lista do gempro só tem o id
provisório `local:gempro-<lista>-<item>` nessas regras, mesmo depois de o
`lubu sync gempro` conhecer o `gempro:<slug>`. O trailer fica com o id
`local:`, e o banco pode ganhar um AC repetido (T15).

## Decision

- Para um **item de lista do gempro** cujas regras dão um id `local:`, o
  `lubu commit` consulta o banco antes de escrever o trailer, nesta ordem:
  1. o `problem_alias` do id provisório;
  2. a única lista (`contest` do gempro com `kind = 'list'`) cujo nome é o
     mesmo título (`sameTitle`, ADR-T05-1) e o único problema dela com o
     número do item.
- Sem banco, sem a lista, sem o item, com mais de uma lista ou mais de um
  problema, ou com um contest do gempro de mesmo título, fica o provisório.
- O `--problem` continua vencendo.
- A consulta abre o banco **só para leitura**: não cria a pasta de dados,
  não migra e não grava, também no `--dry-run`. Um banco que existe e não
  pode ser lido é um erro antes de qualquer commit.
- Continua sem rede e sem agente. O `lubu import comp` não muda: lê o id
  do trailer.

## Alternatives considered

- **Resolver só no `recordCommit`** (seguir o alias, como já acontece) — o
  trailer no git continuaria com o id `local:`.
- **Consultar o banco para todo id provisório** — outros sites têm regras
  de resolução próprias no sync, e nenhum caso foi testado.
- **Usar a posição na lista** quando o número não está no slug — o sync já
  grava esse número em `problem.idx`.

## Consequences

- O trailer de um item conhecido sai com o id exato.
- O id passa a depender do que o banco local sabe: dois computadores podem
  escrever ids diferentes para o mesmo arquivo. O `sync judges` resolve os
  provisórios, como antes.
- Um item que o sync nunca gravou no banco continua provisório.

## Rollback plan

Reverter os commits da T15. Os trailers com `gempro:<slug>` já feitos
continuam válidos para a importação.
