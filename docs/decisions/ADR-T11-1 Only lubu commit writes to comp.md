---
id: ADR-T11-1
title: Only lubu commit writes to comp
status: accepted
kind: decision
date: 2026-11-26
task: T11
builds_on: [ADR-0002]
amends: [ADR-0003]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T11-1 Only lubu commit writes to comp

## Context

O ADR-0003 diz que o `~/comp` é lido e nunca modificado. A T11 cria o
`lubu commit`, que faz os commits das soluções novas no `~/comp` com uma
mensagem padronizada (título G1 mais trailers git), para que os commits
futuros sejam identificáveis com certeza. Para isso, alguma escrita no
`~/comp` é inevitável. O dono aceitou a exceção em 2026-11-26.

## Decision

- O `~/comp` continua **só leitura** para todo o lubu (importação,
  sincronização, relatórios, agentes).
- A **única exceção** é o `lubu commit`, e ele só pode:
  - `git add -- <arquivos>`, restrito aos arquivos que ele listou ao dono;
  - `git commit -F -` com a mensagem gerada, sem `--author` e sem trailer
    de autoria.
- Toda escrita passa por confirmação do dono, ou por `--yes` dado
  explicitamente. `--dry-run` não escreve nada.
- Proibido ao `lubu commit`: `push`, `commit --amend`, `reset`, `rebase`,
  `checkout`/`restore`, `clean`, apagar ou mover arquivos e mexer no stage
  que ele não preparou (se houver algo já no stage, ele recusa).

## Alternatives considered

- **Manter tudo só leitura e só imprimir a mensagem** para o dono colar —
  mais seguro, mas o dono quer o fluxo num passo só.
- **Hook `prepare-commit-msg` no `~/comp`** — escreveria em `.git/hooks`
  do repositório e agiria em todo commit, não só nos do lubu.

## Consequences

- Os testes do `lubu commit` usam repositórios git temporários. Nenhum
  teste toca o `~/comp`.
- A regra fica no `AGENTS.md`, em "Regras deste projeto".
- O batch não pode rodar o `lubu commit` no `~/comp` real: o allowlist não
  o libera.

## Rollback plan

Reverter para só leitura é um ADR `kind: rollback` que reverte este; o
`lubu commit` passa a só imprimir a mensagem (modo `--dry-run` fixo).
