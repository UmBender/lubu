---
id: ADR-T04-2
title: Resolving provisional problems and judge attempts
status: accepted
kind: decision
date: 2026-11-26
task: T04
builds_on: [ADR-T02-2, ADR-T03-2]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T04-2 Resolving provisional problems and judge attempts

## Context

A T02 deixou 761 problemas provisórios `local:` com a pendência em
`problem_lookup` (ADR-T02-2). Os maiores grupos são `cf-round` (288),
`cses-name` (158), `problem-name` (71 no CF, 39 no AtCoder) e
`contest-name` (69). Ao mesmo tempo, as minhas submissões antigas no CF
(930) e no AtCoder (494) trazem veredictos que o comp não tem.

## Decision

O dono escolheu, em 2026-11-26:

- **Só match único.** `cf-round`: o nome do contest escrito no comp é
  lido como série (Codeforces, Educational, Global ou outra com nome) +
  número + divisão e comparado com o `contest.list`; nomes sem número
  ("good bye 2025") batem quando todas as palavras aparecem num único
  contest. A letra dá o problema, que precisa existir no `problemset`.
  `cses-name`: nome exato (normalizado) na lista do CSES.
  `problem-name` (CF e AtCoder): nome normalizado (minúsculas, sem
  pontuação) igual a um único problema; se houver vários, vale o único
  em que eu submeti. Sem match ou ambíguo: fica pendente, com o motivo.
- **Normalização:** minúsculas, apóstrofos removidos, todo resto que não
  é letra ou dígito vira espaço, espaços colapsados.
- **Resolver** = criar o problema real se preciso, mover as tentativas
  (se o mesmo código já está no problema real, a do provisório é
  apagada), gravar `problem_alias` (`source` = `sync-judges`), apagar a
  pendência e o problema `local:`. As tentativas de `cf-round` sobem
  para `exact`; as outras mantêm a confiança (o grau não fica no banco).
- **Submissões → tentativas** com origem `cf-api` ou `atcoder-api`,
  `external_id` = id da submissão (idempotente pelo índice único), data
  `exact`, sem código. Veredictos: `OK`→AC, `WRONG_ANSWER`/`CHALLENGED`
  →WA, `TIME_LIMIT_EXCEEDED`→TLE, `MEMORY_LIMIT_EXCEEDED`→MLE,
  `RUNTIME_ERROR`→RE, `COMPILATION_ERROR`→CE, `PRESENTATION_ERROR`→PE;
  no AtCoder `AC`, `WA`, `TLE`, `MLE`, `RE`, `CE` iguais. Os demais
  (ex.: `IDLENESS_LIMIT_EXCEEDED`, `OLE`, `IE`) viram `UNKNOWN` com o
  original em `message`; os que ainda estão julgando são ignorados. No
  CF, o teste que falhou é `passedTestCount + 1` (exceto AC e CE).
- **Problema fora do banco:** criado com os metadados do judge (para um
  gym, os da própria submissão).
- **Participações do CF:** `CONTESTANT` e `OUT_OF_COMPETITION` → `live`,
  `VIRTUAL` → `virtual`, `started_at` = início da participação; o
  `user.rating` completa a `live` com colocação e rating antes e depois
  (e a cria se não houver submissão). `PRACTICE` não tem participação.
  `source` = `cf-api`, `external_id` = id do contest.

## Alternatives considered

- **Match aproximado de nome** — resolveria mais, com risco de ligar a
  solução ao problema errado; fica para o `lubu fix`.
- **Importar só as submissões dos problemas do comp** — perderia os
  problemas tentados e nunca resolvidos, que são os mais úteis para o
  plano.

## Consequences

- Um AC do comp e o AC do judge do mesmo problema ficam como duas
  tentativas; quem conta (T09) decide como juntar.
- O `lubu fix` (futuro) segue o mesmo caminho de resolução.
- As tentativas da API valem como **histórico**. Depois que a captura
  local começar (T06), a tentativa registrada pelo dono passa a ser a
  fonte da verdade, e a API só a completa e confirma; isso está em
  [[Captura local das tentativas]] e entra por um ADR que emenda este.

## Rollback plan

Os aliases com `source = 'sync-judges'` dizem o que foi resolvido; um
comando de desfazer moveria as tentativas de volta e recriaria as
pendências. As tentativas `cf-api`/`atcoder-api` e as participações
`cf-api` são apagáveis por origem.
