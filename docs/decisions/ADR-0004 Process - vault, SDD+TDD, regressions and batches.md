---
id: ADR-0004
title: Process - vault, SDD+TDD, regressions and batches
status: accepted
kind: decision
date: 2026-11-26
task:
builds_on: []
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-0004 Process - vault, SDD+TDD, regressions and batches

## Context

O projeto vai ser escrito em boa parte por agentes, inclusive à noite,
sem ninguém no teclado. Sem regras fixas, o histórico vira uma mistura de
decisões perdidas, testes afrouxados e commits gigantes.

## Decision

- **Vault do Obsidian em `docs/`** como base de conhecimento: tasks,
  decisões, arquitetura, propostas e templates; wikilinks e frontmatter
  YAML; a nota da task é a fonte da verdade do status.
- **SDD + TDD** em 7 passos, um commit cada (branch, spec, testes
  vermelhos, modelos, comportamento, qualidade, docs), com os status
  `todo → ready → in-progress → review → done` (ou `rolled-back`).
- **ADRs append-only**: `ADR-NNNN` para fundação, `ADR-<task>-<n>` dentro
  de uma task; mudanças por `amends`, `supersedes` ou `reverts`.
- **Testes de regressão** para todo bug, em
  `tests/regressions/<ID>-<slug>.test.ts`, commitados vermelhos antes da
  correção e nunca apagados nem afrouxados.
- **Quality gates**: `pnpm check` (tipos, lint, formato, testes, build),
  `pnpm coverage` com limiares por pasta que só sobem e `pnpm test:fuzz`.
  Determinismo garantido por teste (pureza, nada de rede, nada de
  `.only`/`.skip`).
- **Commits** Conventional com o id da task como escopo e `Refs:` da nota;
  só do git user configurado, sem menção a IA; `--no-ff` na `main`, que
  nunca é reescrita.
- **Skills de agente** em `.claude/skills/`: `implement-task` (uma task,
  com o dono) e `batch-tasks` (várias, sem ninguém no teclado, com Claude
  Code ou agy, retomando depois de limite de uso, queda de rede ou reboot).

## Alternatives considered

- **Issues no GitHub** no lugar do vault — dependem de rede e ficam fora
  do repositório que os agentes leem.
- **Squash por task** — perde a prova de que o teste veio antes do código.

## Consequences

- Toda task custa uma nota e sete commits, mesmo pequena.
- O batch noturno só funciona com o plano feito antes, com o dono, e com
  todas as dependências já instaladas.

## Rollback plan

Afrouxar o processo (por exemplo, juntar passos) é um ADR novo que emenda
este e atualiza `AGENTS.md` e as skills no mesmo commit.
