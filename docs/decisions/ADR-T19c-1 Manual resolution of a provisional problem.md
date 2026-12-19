---
id: ADR-T19c-1
title: Manual resolution of a provisional problem
status: accepted
kind: decision
date: 2026-12-16
task: T19c
builds_on: [ADR-T02-2, ADR-T04-2, ADR-T19a-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T19c-1 Manual resolution of a provisional problem

## Context

O `lubu sync judges` resolve um provisório (`local:`) quando a busca dá um
único candidato (ADR-T04-2). Os que sobram precisam de uma pessoa:
`lubu fix resolve <local-id> <alvo>` escolhe o alvo, e a resolução é a mesma
do sync (ADR-T19a-1). Faltam decidir o que conta como provisório, como o alvo
é lido e criado, e como o `--dry-run` mostra o que aconteceria.

## Decision

- **Provisório = linha em `problem_lookup`**, como no `lubu fix list`
  (T19b). Um `local:` sem essa linha é local de verdade e é recusado, com a
  dica de ver o `lubu fix list`.
- **Um alvo, lido pelo código que já existe.** O alvo passa por
  `problemFromText` (`src/ingest/capture-problem.ts`): `<site>:<code>`, `2154B`
  ou a URL de um problema. Uma letra sozinha, um id inválido e um `local:` são
  recusados. Se o id é um alias de `problem_alias`, vale o problema para o qual
  ele aponta (`followAlias`).
- **O alvo ausente é criado, nunca inventado.** Com uma linha em
  `catalog_problem` do mesmo `site` e `code`, a linha de `problem` leva nome,
  letra e contest do catálogo (`metadata_source = 'catalog'`); o contest só
  entra se já existe em `contest`. Sem catálogo, o mínimo do id, por
  `ensureProblemRows` (`metadata_source = 'lubu'`); o `sync judges` completa
  depois. Nenhum contest é criado a partir do catálogo.
- **A resolução é a do sync:** `resolveProvisional` com
  `aliasSource = 'lubu-fix'` e `raiseToExact = true`, numa transação só com a
  criação do alvo.
- **`--dry-run` roda a mesma transação e a desfaz.** O relatório (tentativas
  e rótulos movidos ou fundidos, itens do plano, aliases) é medido dentro da
  transação, então o texto do `--dry-run` e o da execução real saem da mesma
  conta, uma no condicional e a outra no passado.
- **Sem confirmação:** os dois ids são digitados por inteiro e existe
  `--dry-run`. Não há como desfazer; a ajuda diz isso.
- **Só o banco:** `data/comp-overrides.yaml` não é escrito (é a T19e).

## Alternatives considered

- **Contar antes, sem transação, no `--dry-run`** — repetiria a regra de
  duplicata de `resolveProvisional` e poderia divergir dela.
- **Aceitar um `local:` sem `problem_lookup`** — mudaria o que o
  `lubu fix list` chama de pendente e abriria um jeito de fundir problemas
  locais por engano.
- **Pedir confirmação** — o comando já exige os dois ids por extenso, e a
  T19 não tem terminal garantido.

## Consequences

- Reimportar o comp depois não recria o provisório: o alias `lubu-fix` leva o
  id antigo ao alvo (`followAlias`).
- A estimativa de dificuldade do provisório se perde, como na resolução do
  sync (`ON DELETE CASCADE`, visto na T19a).
- Um alvo criado só com o mínimo do id fica sem nome até o próximo
  `lubu sync judges`.

## Rollback plan

Remover o subcomando e o módulo `manual-resolve.ts` com um commit
`revert(T19c)`. As linhas de `problem_alias` com `source = 'lubu-fix'` são
dados válidos e ficam.
