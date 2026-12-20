---
id: T12f
title: Responder uma releitura (lubu review --recall)
status: in-progress
wave: 7
branch: task/T12f-review-recall
depends_on: [T12e]
adrs: [ADR-T12f-1]
feature:
tutorial:
tags: [task]
---

# T12f Responder uma releitura (lubu review --recall)

## Goal

`lubu review --recall <id do item>` pergunta "lembrei da ideia?" para um item
`review` do `lubu plan`, grava a resposta e conclui o item.

Base: [[ADR-T10-1 Deterministic study plan and recommendation rules]].

## Spec

- **AC-1** — Com terminal, mostra o problema (nome, link, motivo do item) e pergunta se lembrei (`y`/`s` para `remembered`, `n` para `forgot`; qualquer outra entrada pergunta de novo), com nota opcional. `Enter` cancela sem gravar.
  - Testes: `src/review/recalls.test.ts` (`parseRecallAnswer maps y, s, n, blank and rejects unknown input`, `formatReviewItem prints problem id, optional name, url and reason`, `promptReviewRecall asks until valid answer and returns null on Enter`), `src/cli/review.test.ts` (`review recall with terminal displays item, re-prompts invalid input and saves answer with note`, `review recall with terminal cancels on Enter without saving`).
- **AC-2** — `--remembered` ou `--forgot` respondem sem perguntar (com `--note` opcional); as duas juntas falham. Sem terminal e sem elas, falha. `--remembered`, `--forgot` ou `--note` sem `--recall` também falham (`--note` com `--recall` exige `--remembered` ou `--forgot`).
  - Testes: `src/cli/review.test.ts` (`review recall with --remembered or --forgot saves without prompting`, `review recall rejects both flags, missing flags without tty and incomplete flags`).
- **AC-3** — Grava em `problem_recall` e marca o item `done` com `completed_at` = agora (mesmo instante de `problem_recall.created_at`) e `completed_by_attempt_id = null`, numa transação só.
  - Testes: `src/review/recalls.test.ts` (`answerReviewRecall records recall and completes review item atomically`, `answerReviewRecall rolls back when updating plan item fails`).
- **AC-4** — Item inexistente, já encerrado (`done`, `skipped`, `expired`), de outro tipo (`upsolve`, `weak-topic`, `new-problem`) ou sem `problem_id` falha sem gravar. `--recall` não combina com alvo, `--list`, `--attempt`, `--cause` nem `--fix`.
  - Testes: `src/review/recalls.test.ts` (`loadReviewPlanItem rejects missing, non-review, non-pending and problem-less items`), `src/cli/review.test.ts` (`review recall fails without saving for missing, closed or non-review items`, `review recall rejects conflicting target and mode flags`).
- **AC-5** — `lubu plan` mostra, quando há item `review` pendente com id salvo (`renderPendingPlan` e `renderGeneratedPlan` com `savedItems`), a linha `to answer a review item: lubu review --recall <id>`. Integração: responder e gerar um plano novo respeita os intervalos da T12e (`remembered` avança de 7 para 21 dias; `forgot` reinicia em 7 dias).
  - Testes: `src/plan/render.test.ts` (`renderPendingPlan shows recall hint only when a review item is pending`, `renderGeneratedPlan shows recall hint only for saved review items`), `src/cli/review.test.ts` (`review recall integrates with lubu plan intervals from T12e`).
- **AC-6** — Ajuda (`lubu help review`) com exemplos e explicação das flags, e o guia `study` (`lubu help study`) atualizados; `AGENTS.md` atualizado no parágrafo de `lubu review`.
  - Testes: `src/cli/help.test.ts` (`help review shows --recall, --remembered, --forgot and examples`, `help study mentions lubu review --recall`).

## Out of scope

- Percorrer todos os itens de uma vez.
- Desfazer uma releitura.

## Files owned

- `src/review/recalls.ts` e testes
- `src/plan/render.ts` e testes (só a linha de ajuda)
- `src/cli/review.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T12f Responder uma releitura (lubu review --recall).md` e os ADRs `ADR-T12f-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** S/M.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
