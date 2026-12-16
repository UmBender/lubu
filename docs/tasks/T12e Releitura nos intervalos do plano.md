---
id: T12e
title: Releitura nos intervalos do plano
status: todo
wave: 6
branch: task/T12e-plan-recall
depends_on: [T12d]
adrs: []
feature:
tutorial:
tags: [task]
---

# T12e Releitura nos intervalos do plano

## Goal

O `lubu plan` passa a entender as releituras de `problem_recall`: lembrar
avança o intervalo da revisão, esquecer volta ao começo.

Base: [[ADR-T10-1 Deterministic study plan and recommendation rules]] e [[ADR-T10-2 Review by failure or slow solve and new problems first]]. Pede um ADR que os emende.

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — `reviewCandidates` percorre ACs e releituras em ordem de data. `remembered` avança para o próximo intervalo a partir da data da releitura; `forgot` volta ao de 7 dias a partir dela. Depois de 180 dias lembrado, o problema sai da fila.
- **AC-2** — Sem nenhuma releitura, candidatos, ordem e textos são iguais aos de hoje.
- **AC-3** — O motivo do item cita a última releitura quando ela existe. `generator_version` vira 3.
- **AC-4** — Um novo AC continua concluindo o item `review` pendente, como hoje.
- **AC-5** — Propriedades: `remembered` nunca adianta o vencimento; `forgot` nunca deixa o problema fora da fila; o resultado não depende da ordem de entrada.

## Out of scope

- O comando que grava a releitura (T12f).
- Mudar a mistura, os intervalos ou quem entra na revisão.

## Files owned

- `src/plan/**`
- `docs/tasks/T12e Releitura nos intervalos do plano.md` e os ADRs `ADR-T12e-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** M; é a lógica mais delicada do batch.
- **Bloquear se:** for preciso mudar a expectativa de um teste do plano que não seja a versão do gerador.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
