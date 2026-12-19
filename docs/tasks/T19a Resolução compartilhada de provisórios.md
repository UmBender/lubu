---
id: T19a
title: Resolução compartilhada de provisórios
status: done
wave: 1
branch: task/T19a-shared-resolve
depends_on: [T02, T04, T06]
adrs: [ADR-T19a-1]
feature:
tutorial:
tags: [task]
---

# T19a Resolução compartilhada de provisórios

## Goal

Tirar de `src/judges/sync.ts` a função privada `resolveProvisional` e
colocá-la num módulo que o `lubu fix` também possa usar, e corrigir um bug que
já existe: apagar uma tentativa duplicada falha por chave estrangeira quando
`evaluation.attempt_id` ou `plan_item.completed_by_attempt_id` apontam para ela.
Com o erro, a transação inteira da fonte falha.

Em `src/judges/reconcile.ts`, a fusão da cópia da API com a tentativa local já
move as duas referências (desde a T06); o que ainda falha ali é o
`UNIQUE (attempt_id, agent_run_id)` de `evaluation`, quando as duas tentativas
têm avaliação da mesma execução do agente.

Base: [[ADR-T02-2 Provisional problems for comp solutions]], [[ADR-T04-2 Resolving provisional problems and judge attempts]] e [[ADR-T06-2 Local attempts first, the judge completes them]]. Decisão nova: [[ADR-T19a-1 One resolution and one attempt replacement]].

## Spec

- **AC-1** — Resolver um provisório cuja tentativa duplicada tem `evaluation` e é o `completed_by_attempt_id` de um `plan_item` conclui, e as duas referências passam para a tentativa que fica (a de menor id entre as que a tornam duplicada). Se as duas tentativas têm avaliação da mesma execução do agente, sobra uma.
  - `tests/regressions/T19a-duplicate-attempt-references.test.ts`: `sync resolving a provisional moves the references of the duplicate attempt` (vermelho antes da correção)
  - `src/ingest/resolve-provisional.test.ts`: `resolveProvisional given several originals keeps the references on the lowest id`
- **AC-2** — O `sync` funde uma tentativa `uncaptured` que concluiu um `plan_item` com a tentativa local dela, sem erro e sem perder o vínculo, também quando as duas têm avaliação da mesma execução do agente.
  - `tests/regressions/T19a-merge-shared-agent-run.test.ts`: `sync merging an uncaptured attempt keeps the plan item and one evaluation per agent run` (vermelho antes da correção, pelo índice único)
- **AC-3** — `src/ingest/resolve-provisional.ts` exporta a resolução, com a fonte do alias como parâmetro (`sync-judges` ou `lubu-fix`); `sync.ts` passa a usá-la e nenhum teste existente muda.
  - `src/ingest/resolve-provisional.test.ts`: `resolveProvisional records the alias with the given source`, `resolveProvisional moves attempts, labels, plan items and old aliases`, `resolveProvisional raises the confidence only when asked`
  - `src/judges/sync.test.ts` e `src/judges/sync-capture.test.ts`, sem mudança
- **AC-4** — `replaceAttempt` move tudo o que aponta para uma tentativa antes de apagá-la, e é usada nos dois lugares. Um teste lê as chaves estrangeiras do esquema real (`pragma foreign_key_list`) e falha se uma coluna que referencia `attempt` não tiver entrada em `ATTEMPT_REFERENCES`.
  - `src/ingest/resolve-provisional.test.ts`: `replaceAttempt handles every foreign key to attempt of the real schema`, `replaceAttempt moves evaluations and plan items and deletes the attempt`, `replaceAttempt given evaluations of the same agent run keeps the one that stays`
- **AC-5** — Propriedade: resolver nunca deixa referência quebrada (`pragma foreign_key_check` vazio), nunca apaga uma tentativa `submit` e não perde a conclusão de nenhum item do plano.
  - `src/ingest/resolve-provisional.prop.test.ts`: `resolveProvisional given any attempts leaves no broken reference and keeps every submit`

## Out of scope

- O comando `lubu fix` (T19b em diante).
- Mudar quais tentativas são consideradas duplicadas.

## Files owned

- `src/ingest/resolve-provisional.ts` e testes
- `src/judges/sync.ts`, `src/judges/reconcile.ts` (só trocar pela função compartilhada)
- `tests/regressions/`
- `vitest.config.ts` (limiar de branches de `src/ingest` de 89 para 90)
- `tests/fixtures/capture.ts` (helpers `seedAgentRun`, `seedEvaluation` e `seedCompletedItem`, usados pelos três arquivos de teste)
- `docs/tasks/T19a Resolução compartilhada de provisórios.md` e os ADRs `ADR-T19a-*`

## Subtasks (one commit each)

- [x] spec
- [x] tests (regressões; módulo novo)
- [x] models
- [x] behaviour (correção; troca no `sync.ts`)
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** S/M; o grosso é a regressão e o movimento das referências.
- **Bloquear se:** um teste existente do `sync` precisar mudar de expectativa.
- **Fatia menor aceitável:** nenhuma: as outras tasks dependem dela inteira.

## Log

- 2026-12-16: nota criada ao dividir a T19 em tasks menores.
- 2026-12-16: spec. Desvio da nota original: o `reconcile.ts` já movia
  `plan_item` e `evaluation` antes de apagar a cópia (T06, com teste em
  `src/judges/reconcile.test.ts`), então o cenário da AC-2 como estava escrito
  não falhava. A regressão da AC-2 cobre esse cenário e mais o caso que falha
  de verdade, o choque no `UNIQUE (attempt_id, agent_run_id)`. Hoje cada
  avaliação cria a sua própria execução, então o choque só é possível pelo
  esquema, não por um comando do `lubu`.
- 2026-12-16: bugs corrigidos, com a regressão commitada vermelha antes:
  - `FOREIGN KEY constraint failed` ao resolver um provisório. Causa: a
    tentativa duplicada era apagada sem mover `evaluation` e `plan_item`.
    Teste: `tests/regressions/T19a-duplicate-attempt-references.test.ts`.
  - `UNIQUE constraint failed` em `evaluation` ao fundir a cópia do judge.
    Causa: a referência era movida sem olhar a avaliação que já estava lá.
    Teste: `tests/regressions/T19a-merge-shared-agent-run.test.ts`.
- 2026-12-16: comportamento em dois commits, a correção (`replaceAttempt` nos
  dois lugares) e depois a mudança de `resolveProvisional` para `src/ingest/`.
  Nenhum teste existente mudou. No `sync.ts` ficou só `resolveFromJudge`, que
  passa `sync-judges`.
- 2026-12-16: `UNATTENDED CHOICE:` num choque de avaliações da mesma execução
  do agente, fica a da tentativa que permanece e a outra é apagada
  (ADR-T19a-1).
- 2026-12-16: para a T12a: cada tabela nova com chave para `attempt` precisa de
  uma entrada em `ATTEMPT_REFERENCES`, senão o teste da AC-4 falha. Para a
  T19c: quem chama `resolveProvisional` garante que o alvo existe e é outro
  problema.
- 2026-12-16: visto e não mudado (fora do escopo): `difficulty_estimate` tem
  `ON DELETE CASCADE`, então a estimativa de um provisório se perde quando ele é
  resolvido, como antes.
- 2026-12-16: `pnpm check` verde (935 testes), `pnpm coverage` verde,
  `pnpm test:fuzz` verde. A propriedade nova fixa 50 casos, como a do
  `reconcile`, porque cria um banco por caso; o fuzz só troca a seed dela.
  Falta o dono conferir `lubu sync judges` no banco real.
- 2026-12-17: integrada na `main` com `git merge --no-ff` e marcada como `done`.
