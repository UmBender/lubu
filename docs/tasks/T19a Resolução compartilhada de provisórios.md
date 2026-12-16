---
id: T19a
title: Resolução compartilhada de provisórios
status: ready
wave: 1
branch: task/T19a-shared-resolve
depends_on: [T02, T04, T06]
adrs: []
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
O mesmo acontece em `src/judges/reconcile.ts`, quando a cópia da API é fundida
com a tentativa local. Com o erro, a transação inteira da fonte falha.

Base: [[ADR-T02-2 Provisional problems for comp solutions]], [[ADR-T04-2 Resolving provisional problems and judge attempts]] e [[ADR-T06-2 Local attempts first, the judge completes them]].

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Teste de regressão em `tests/regressions/` (vermelho antes da correção): resolver um provisório cuja tentativa duplicada tem `evaluation` e é o `completed_by_attempt_id` de um `plan_item` conclui, e as duas referências passam para a tentativa que fica.
- **AC-2** — Segundo teste de regressão: o `sync` funde uma tentativa `uncaptured` que concluiu um `plan_item` com a tentativa local dela, sem erro e sem perder o vínculo.
- **AC-3** — `src/ingest/resolve-provisional.ts` exporta a resolução, com a fonte do alias como parâmetro (`sync-judges` ou `lubu-fix`); `sync.ts` passa a usá-la e nenhum teste existente muda.
- **AC-4** — Uma função única move tudo o que aponta para uma tentativa antes de apagá-la, usada nos dois lugares. Um teste lê as chaves estrangeiras do esquema real (`pragma foreign_key_list`) e falha se uma tabela que referencia `attempt` não for tratada.
- **AC-5** — Propriedade: resolver nunca deixa referência quebrada (`pragma foreign_key_check` vazio) nem apaga uma tentativa `submit`.

## Out of scope

- O comando `lubu fix` (T19b em diante).
- Mudar quais tentativas são consideradas duplicadas.

## Files owned

- `src/ingest/resolve-provisional.ts` e testes
- `src/judges/sync.ts`, `src/judges/reconcile.ts` (só trocar pela função compartilhada)
- `tests/regressions/`
- `docs/tasks/T19a Resolução compartilhada de provisórios.md` e os ADRs `ADR-T19a-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** S/M; o grosso é a regressão e o movimento das referências.
- **Bloquear se:** um teste existente do `sync` precisar mudar de expectativa.
- **Fatia menor aceitável:** nenhuma: as outras tasks dependem dela inteira.

## Log

- 2026-12-16: nota criada ao dividir a T19 em tasks menores.
