---
id: T12e
title: Releitura nos intervalos do plano
status: done
wave: 6
branch: task/T12e-plan-recall
depends_on: [T12d]
adrs: [ADR-T12e-1]
feature:
tutorial:
tags: [task]
---

# T12e Releitura nos intervalos do plano

## Goal

O `lubu plan` passa a entender as releituras de `problem_recall`: lembrar
avança o intervalo da revisão, esquecer volta ao começo.

Base: [[ADR-T10-1 Deterministic study plan and recommendation rules]],
[[ADR-T10-2 Review by failure or slow solve and new problems first]] e
[[ADR-T12a-1 Append-only causes and recalls]]. Emendado por
[[ADR-T12e-1 Recalls in study plan review intervals]].

## Spec

- **AC-1** — `reviewCandidates` percorre ACs e releituras em ordem de data
  (empates: AC antes de releitura, depois `id` crescente; releituras anteriores
  ao primeiro AC são ignoradas; releituras sempre contam mesmo antes do
  vencimento). `remembered` avança para o próximo intervalo a partir da data da
  releitura; `forgot` volta ao de 7 dias a partir dela (inclusive se o problema
  já havia saído da fila). Depois de 180 dias lembrado, o problema sai da fila.
  `generatePlan` lê as releituras com `listRecalls`.
  - Testes:
    - `src/plan/candidates.test.ts`: `review candidates advance on remembered, reset to 7d on forgot, and graduate after 180d remembered`
    - `src/plan/candidates.test.ts`: `review candidates merge ACs and recalls by time with AC before recall on ties, count early recalls, and ignore recalls before first AC`
    - `src/plan/plan.test.ts`: `generatePlan reads problem_recall entries and updates review schedule and reason`
- **AC-2** — Sem nenhuma releitura, candidatos, ordem e textos são iguais aos de hoje.
  - Testes:
    - `src/plan/candidates.test.ts`: `review candidates with empty recalls match candidates without recalls` (além dos testes existentes de `reviewCandidates`, sem alteração)
    - `src/plan/reason.test.ts`: `reason for review cites last recall when present and stays unchanged when absent` (além dos testes existentes de `formatReason`, sem alteração)
- **AC-3** — O motivo do item cita a última releitura quando ela existe (`last recall: remembered|forgot on AAAA-MM-DD`). `generator_version` vira 3.
  - Testes:
    - `src/plan/reason.test.ts`: `reason for review cites last recall when present and stays unchanged when absent`
    - `src/plan/plan.test.ts`: `dry run generates the same plan twice without writing to the database` (`generatorVersion === 3`) e `generatePlan reads problem_recall entries and updates review schedule and reason`
    - `src/plan/store.test.ts`: `saveNewPlan expires pending items creates missing catalog problems and saves new pending items` (`generator_version === 3`)
    - `src/cli/program.test.ts` e `tests/plan.test.ts` (`study plan v3`)
- **AC-4** — Um novo AC continua concluindo o item `review` pendente, como hoje.
  - Testes:
    - `src/plan/store.test.ts`: `reconcilePlanCompletions marks pending items done on the first AC after created_at` e `reconcilePlanCompletions completes a pending review item on a new AC even when recalls exist`
- **AC-5** — Propriedades: `remembered` nunca adianta o vencimento; `forgot` nunca deixa o problema fora da fila; o resultado não depende da ordem de entrada.
  - Testes:
    - `src/plan/candidates.prop.test.ts`: `remembered recall never moves the review due date earlier`
    - `src/plan/candidates.prop.test.ts`: `forgot recall never leaves a qualified problem out of the review queue`
    - `src/plan/candidates.prop.test.ts`: `review candidates do not depend on the input order of problems, attempts, or recalls`

## Out of scope

- O comando que grava a releitura (T12f).
- Mudar a mistura, os intervalos ou quem entra na revisão.

## Files owned

- `src/plan/**`
- `src/cli/program.test.ts` (ampliado no batch: apenas a asserção de `study plan v3`)
- `tests/plan.test.ts` (ampliado no batch: apenas a asserção de `study plan v3`)
- `vitest.config.ts` (ampliado no batch: subir limiares de cobertura de `src/plan/**` para 99/97/100/87)
- `docs/tasks/T12e Releitura nos intervalos do plano.md` e os ADRs `ADR-T12e-*`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** M; é a lógica mais delicada do batch.
- **Bloquear se:** for preciso mudar a expectativa de um teste do plano que não seja a versão do gerador.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
- 2026-12-20 — spec: ADR-T12e-1 escrito, AC-1..AC-5 detalhados com nomes de testes e *Files owned* ampliado para `src/cli/program.test.ts` e `tests/plan.test.ts` somente para atualizar a expectativa da versão do gerador (`v2` → `v3`).
- 2026-12-20 — tests: adicionados testes unitários, de propriedade (`src/plan/candidates.prop.test.ts`) e de integração cobrindo AC-1..AC-5; atualizada apenas a versão do gerador (`2` → `3`) nos testes existentes. Confirmados vermelhos pelo motivo certo antes da implementação.
- 2026-12-20 — models: adicionados `ReviewLastRecall` / `lastRecall?` em `ReviewCandidate` e `ReviewRecallFact` / `recalls?` em `ReviewInput` (`pnpm typecheck` verde).
- 2026-12-20 — behaviour: implementado o percurso cronológico de ACs e releituras em `reviewCandidates`, leitura via `listRecalls` em `generatePlan`, menção da última releitura em `formatReason` e `GENERATOR_VERSION = 3`.
- 2026-12-20 — quality: formatados `src/plan/candidates.prop.test.ts` e `src/plan/plan.ts`, e limiares de cobertura de `src/plan/**` elevados em `vitest.config.ts` de 98/96/100/85 para 99/97/100/87 (cobertura medida: 99,06% linhas, 97,28% declarações, 100% funções, 87,96% ramos).
- 2026-12-20 — gates: `pnpm check` verde (158 arquivos, 1223 testes, typecheck, lint, format e build) e `pnpm coverage` verde. Sem desvios do spec; status movido para `review`.
- 2026-12-20 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
