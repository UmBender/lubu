---
id: ADR-T12e-1
title: Recalls in study plan review intervals
status: accepted
kind: decision
date: 2026-12-20
task: T12e
builds_on: [ADR-T12a-1]
amends: [ADR-T10-1, ADR-T10-2]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T12e-1 Recalls in study plan review intervals

## Context

Na [[ADR-T10-1 Deterministic study plan and recommendation rules]] e na
[[ADR-T10-2 Review by failure or slow solve and new problems first]], o
estágio de revisão espaçada (`7`, `21`, `60`, `180` dias) só avançava quando
o usuário submetia um novo `AC`. Com a tabela `problem_recall` da
[[ADR-T12a-1 Append-only causes and recalls]], o usuário pode responder numa
releitura se ainda lembra da ideia do problema (`remembered` ou `forgot`),
sem precisar recodificar a solução. O gerador do `lubu plan` precisa incorporar
essas releituras ao agendamento e à justificativa dos itens de revisão.

## Decision

- **`generator_version = 3`.** A mistura padrão, os critérios de entrada na
  revisão (falha antes do AC ou resolução lenta), os intervalos (`7`, `21`,
  `60`, `180` dias) e a ordenação por vencimento mais recente continuam iguais.
- **Leitura das releituras:** `generatePlan` lê `problem_recall` via
  `listRecalls` (`src/review/recalls.ts`, ADR-T12a-1) e repassa a lista para
  `reviewCandidates`.
- **Linha do tempo única por problema:** `reviewCandidates` junta os `AC`s
  datados e as releituras datadas do problema em ordem crescente de data;
  empates no mesmo instante colocam `AC` antes de releitura e depois `id`
  crescente.
- **Regras por evento a partir do primeiro AC (`outcome.date`):**
  - Releitura estritamente anterior ao primeiro `AC` é ignorada.
  - `AC` posterior à âncora atual mantém a regra da ADR-T10-1: se o estágio
    ainda não terminou e o `AC` completou um item `review` ou aconteceu a
    partir do vencimento atual, avança o estágio em 1 e move a âncora para a
    data do `AC`.
  - Releitura `remembered` sempre conta, mesmo antes do vencimento (pois nasce
    de um item pendente): se o problema ainda está nos intervalos (`stage < 4`),
    avança o estágio em 1, move a âncora para a data da releitura e registra a
    última releitura. Após lembrar no estágio de 180 dias (`stage = 4`), o
    problema sai da fila.
  - Releitura `forgot` sempre conta (mesmo após ter saído da fila): volta ao
    estágio 0 (intervalo de 7 dias) com âncora na data da releitura e registra
    a última releitura. O problema fica apenas não vencido por 7 dias, nunca
    aposentado.
- **Justificativa (`formatReason`):** `ReviewCandidate` ganha o campo opcional
  `lastRecall: { result, at } | null`, e `lastAcAt` guarda a data do último
  evento (AC ou releitura) que ancorou o intervalo atual. Quando `lastRecall`
  existe, `formatReason` inclui `; last recall: <result> on <AAAA-MM-DD>`.
  Sem nenhuma releitura, candidatos, ordem e textos permanecem idênticos aos
  da `generator_version = 2`.
- **Conclusão por AC inalterada:** `reconcilePlanCompletions` continua
  concluindo itens `review` pendentes no primeiro `AC` posterior a
  `created_at`.

## Alternatives considered

- **Ignorar releitura antes do vencimento** — descartado: uma releitura só é
  gravada para um item `review` já pendente, ou antecipada de propósito;
  ignorá-la faria a resposta sumir sem efeito no próximo plano.
- **Manter o problema aposentado depois de um `forgot`** — descartado: se o
  usuário declarou que esqueceu, o problema precisa voltar à fila em 7 dias.
- **Recalcular apenas a partir do último evento sem percorrer a linha do tempo**
  — descartado: perderia o avanço acumulado entre `AC`s e `remembered`
  intercalados.

## Consequences

- `lubu plan` avança e reinicia revisões tanto por releituras quanto por novos
  `AC`s, sem migração de banco.
- `remembered` adicionado ao fim do histórico nunca adianta o vencimento,
  `forgot` nunca aposenta o problema e a saída independe da ordem de entrada.
- A T12f pode gravar em `problem_recall` e concluir o item sabendo que o
  próximo `lubu plan` respeitará os novos intervalos.

## Rollback plan

Reverter os commits da T12e restaura `generator_version = 2` e o agendamento
somente por `AC`s da ADR-T10-2. Nenhuma migração foi adicionada.
