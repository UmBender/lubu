---
id: ADR-T12f-1
title: Answering a review recall in lubu review
status: accepted
kind: decision
date: 2026-12-20
task: T12f
builds_on: [ADR-T10-1, ADR-T12a-1, ADR-T12e-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T12f-1 Answering a review recall in lubu review

## Context

Com a [[ADR-T12a-1 Append-only causes and recalls]] e a
[[ADR-T12e-1 Recalls in study plan review intervals]], o banco e o `lubu plan`
já armazenam e usam `problem_recall` para avançar ou reiniciar os intervalos
de revisão espaçada. Falta o comando para o usuário responder um item `review`
pendente exibido por `lubu plan`.

## Decision

- **Modo `--recall <id>` em `lubu review`:** o `<id>` é o id numérico do
  `plan_item` impresso por `lubu plan` (validado com `parseLimit`). `--recall`
  não combina com alvo posicional, `--list`, `--attempt`, `--cause` nem `--fix`.
- **Respostas aceitas:**
  - Com terminal e sem `--remembered`/`--forgot`, o comando valida o item antes
    de perguntar, exibe id, problema, nome (quando existir), URL (quando
    existir) e motivo do item, e pergunta se o usuário lembrou da ideia:
    `y`/`s` grava `remembered`, `n` grava `forgot` (sem distinguir caixa),
    `Enter` vazio cancela sem gravar e qualquer outra entrada repete a pergunta.
    Após `y`/`s`/`n`, pede uma nota opcional (`Enter` para nenhuma).
  - Com `--remembered` ou `--forgot`, responde sem perguntar e aceita
    `--note <texto>` opcional. Os dois flags juntos falham.
  - `--remembered`, `--forgot` ou `--note` com `--recall` exigem `--recall` e
    (no caso de `--note`) um dos dois flags de resultado. Sem terminal e sem
    `--remembered`/`--forgot`, o comando falha antes de abrir o banco.
- **Gravação atômica (`answerReviewRecall` em `src/review/recalls.ts`):** numa
  única transação SQLite, valida que o item existe, é `kind = "review"`, está
  `status = "pending"` e tem `problem_id`, grava a linha em `problem_recall`
  via `recordRecall` (com `plan_item_id`) e marca `plan_item` como `done` com
  `completed_at` no mesmo instante (`problem_recall.created_at`) e
  `completed_by_attempt_id = null`.
- **Dica em `lubu plan` (`src/plan/render.ts`):** quando há ao menos um item
  `review` pendente com id salvo (`renderPendingPlan` e `renderGeneratedPlan`
  quando `savedItems` está presente), imprime a linha
  `to answer a review item: lubu review --recall <id>` após os itens. Em
  `--dry-run` (sem ids salvos) ou sem itens `review`, a saída não muda.

## Alternatives considered

- **Criar um subcomando separado (`lubu recall`)** — descartado: a nota da
  task define `lubu review --recall <id>`, mantendo todo o debrief sob um
  único comando.
- **Concluir o item numa chamada separada de `recordRecall`** — descartado:
  uma falha entre as duas escritas deixaria a releitura gravada sem concluir
  o item (ou o inverso).
- **Exigir uma nova coluna ou migração** — descartado: `problem_recall` e
  `plan_item` já têm `plan_item_id`, `completed_at` e
  `completed_by_attempt_id` anulável (ADR-T12a-1).

## Consequences

- `lubu plan` aponta diretamente para `lubu review --recall <id>` quando há
  revisão pendente, e o próximo `lubu plan --new` respeita o intervalo
  calculado pela T12e.
- Não há desfazer nem lote de releituras nesta task (fora do escopo).

## Rollback plan

Reverter os commits da T12f remove `--recall` de `lubu review` e a dica em
`src/plan/render.ts`; nenhuma tabela nem migração muda.
