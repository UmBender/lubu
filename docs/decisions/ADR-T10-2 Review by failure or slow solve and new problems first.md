---
id: ADR-T10-2
title: Review by failure or slow solve and new problems first
status: accepted
kind: decision
date: 2026-12-03
task: T10
builds_on: [ADR-T13-1]
amends: [ADR-T10-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T10-2 Review by failure or slow solve and new problems first

## Context

No review da T10, o plano gerado em 2026-11-27 saiu com 5 revisões em 10
itens: as vagas de tópico fraco ficaram vazias e foram para a revisão, e
bastava o problema ter rating acima da estimativa de prática para entrar
na fila. O dono quer mais problemas novos e revisão só do que foi mal.

## Decision

- **Mistura padrão:** 4 upsolve, 3 tópico fraco, **1 revisão** e **2
  problemas novos**.
- **Sobra de vagas:** cada tipo primeiro recebe só a sua cota. As vagas
  que sobram vão para `new-problem` → `upsolve` → `weak-topic` → `review`,
  nessa ordem, sem repetir problema.
- **Revisão:** entra o problema resolvido que teve **falha antes do AC**
  (WA/TLE/MLE/RE/PE) **ou foi lento**. O critério "rating acima da
  estimativa de prática" sai. Os intervalos e a ordem não mudam.
- **Lento:** medido só em contests `live` ou `virtual` com início
  conhecido. O tempo de um problema vai do AC anterior no mesmo contest
  (ou do início) até o AC dele, com data exata. Só conta se esse for o
  primeiro AC do problema. Os pares são os tempos medidos em problemas com
  rating a até ±100; com **8 pares ou mais** (o próprio incluído), é lento
  quem passa do **percentil 75** (posto mais próximo) dos pares.
- **Dificuldade estimada por agente** (ADR-T13-1) vale na revisão, para
  qualquer site, quando não há rating de judge. Upsolve, tópico fraco e
  problema novo continuam saindo só dos catálogos do CF e do CSES.
- `generator_version = 2`.

## Alternatives considered

- **Limite fixo de minutos** — ignora que problemas mais difíceis levam
  mais tempo.
- **Medir tempo fora de contest** — o banco não tem o início do trabalho.
- **Só falhas** — o dono quer que a demora também conte.

## Consequences

- Problemas resolvidos fora de contest só entram na revisão por falha.
- Com poucos tempos medidos numa faixa de rating, ninguém é lento nela.
- O tempo inclui o que foi gasto lendo ou tentando outros problemas entre
  dois ACs.

## Rollback plan

Reverter os commits desta emenda restaura as regras da ADR-T10-1. Nenhuma
migração foi adicionada.
