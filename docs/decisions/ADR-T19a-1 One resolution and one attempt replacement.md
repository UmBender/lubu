---
id: ADR-T19a-1
title: One resolution and one attempt replacement
status: accepted
kind: decision
date: 2026-12-16
task: T19a
builds_on: [ADR-T02-2, ADR-T04-2, ADR-T06-2]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T19a-1 One resolution and one attempt replacement

## Context

Resolver um provisório (ADR-T04-2) era uma função privada do
`src/judges/sync.ts`, e o `lubu fix` precisa do mesmo caminho. Ao resolver, a
tentativa cujo código o problema real já tem é apagada; ao conciliar
(ADR-T06-2), a cópia do judge é apagada quando a minha tentativa assume a
submissão. As chaves estrangeiras estão ligadas e sem `CASCADE`:

- na resolução nada era movido antes, e uma `evaluation` ou um `plan_item`
  que apontasse para a tentativa derrubava a transação inteira da fonte;
- na conciliação as duas referências já eram movidas, mas se a tentativa que
  fica já tivesse uma avaliação da mesma execução do agente, o
  `UNIQUE (attempt_id, agent_run_id)` falhava.

Tabelas novas que apontam para `attempt` (T12a) repetiriam o problema.

## Decision

- `src/ingest/resolve-provisional.ts` tem as duas operações, e ninguém mais
  apaga uma tentativa substituída por outra:
  - `resolveProvisional(trx, localId, target, { aliasSource, raiseToExact,
    now })`, com `aliasSource` = `sync-judges` ou `lubu-fix`. Quem chama abre
    a transação e garante que `target` existe e é diferente de `localId`.
  - `replaceAttempt(db, from, into)`: passa para `into` tudo o que aponta
    para `from` e apaga `from`.
- **Quem fica** numa duplicata é a tentativa de menor id entre as que a
  tornam duplicada. O critério de duplicata não muda.
- **Choque de avaliação:** se `into` já tem uma avaliação da mesma execução
  do agente, a de `from` é apagada (é a mesma resposta) e a de `into` fica.
- **Um mapa por chave estrangeira:** `ATTEMPT_REFERENCES` liga cada
  `tabela.coluna` à função que move as linhas dela. Um teste compara as
  chaves do mapa com o `pragma foreign_key_list` do esquema migrado: uma
  migração que crie uma referência a `attempt` sem entrada no mapa deixa o
  teste vermelho.

## Alternatives considered

- **`ON DELETE CASCADE` ou `SET NULL`** — perderia a avaliação ou o vínculo
  do plano, e exigiria recriar as tabelas numa migração.
- **Descobrir as referências pelo `pragma` em tempo de execução** — não sabe
  resolver os índices únicos de cada tabela e foge dos tipos do Kysely.
- **Manter a tentativa duplicada quando ela tem referências** — mudaria o que
  é duplicata e deixaria dois AC do mesmo código.

## Consequences

- O `lubu fix resolve` só escolhe o alvo; a resolução é a do sync.
- Uma tabela nova que referencie `attempt` ganha a entrada no mapa na mesma
  task da migração.
- A avaliação movida passa a descrever uma tentativa com o mesmo código, mas
  o `input_sha256` dela inclui o id antigo: o `lubu eval` chama o agente de
  novo em vez de usar o cache.

## Rollback plan

Voltar as duas cópias locais em `sync.ts` e `reconcile.ts` com um commit
`revert(T19a)`. Nenhum dado gravado muda de formato.
