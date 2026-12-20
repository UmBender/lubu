---
id: ADR-T12c-1
title: Interactive review and cause input
status: accepted
kind: decision
date: 2026-12-20
task: T12c
builds_on: [ADR-T06-2, ADR-T12a-1, ADR-T12b-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T12c-1 Interactive review and cause input

## Context

Com a T12a (tabelas append-only `attempt_cause` e `problem_recall`) e a T12b
(`lubu review --list` e o cálculo de escopo e pendências em
`src/review/pending.ts`), falta o caminho para registrar a causa das falhas e
a nota das tentativas não capturadas ou divergentes, tanto no terminal quanto
por flags sem terminal.

## Decision

- **Leitura da causa (`src/review/cause-input.ts`)**: `resolveCauseInput`
  reaproveita `parseCause` (T12a) para os valores exatos e aceita, nesta
  ordem:
  1. Um código fixo exato (`misread`, `wrong-idea`, `implementation`,
     `unknown`).
  2. Um id `pit-*` exato da taxonomia (se estiver obsoleto, devolve a mensagem
     do `parseCause` nomeando o substituto).
  3. Um id `pit-*` sem o prefixo `pit-` (se estiver obsoleto, idem).
  4. Um prefixo único entre os candidatos ativos (códigos fixos, ids `pit-*` e
     ids sem o prefixo `pit-`). Um prefixo que bate em mais de uma causa é
     recusado como ambíguo, listando as causas canônicas em ordem estável; um
     que não bate em nenhuma é recusado como desconhecido.
  Nós obsoletos não entram na busca por prefixo nem na listagem do `?`.
- **Sessão interativa (`src/review/session.ts`)**: `runReviewSession` percorre
  as pendências da T12b uma por vez, gravando cada resposta assim que é dada:
  - Falha (com ou sem os outros motivos): pergunta a causa; Enter pula (nada é
    gravado), `?` lista as causas e pergunta de novo, `q` encerra mantendo o
    que já foi gravado, entrada inválida ou ambígua explica e pergunta de
    novo. Aceita a causa, pergunta a nota opcional (Enter grava `null`) e
    chama `recordCause` com papel `failure`.
  - Pendência que não é falha (`uncaptured` ou `diverged` sem nota): pergunta
    só a nota. Enter pula, `q` encerra; uma nota não vazia é gravada em
    `attempt.note` sem apagar uma nota já existente (junta com `; `) e sem
    alterar `uncaptured`, que continua `1` para o merge do ADR-T06-2.
  - Resumo final: `saved`, `skipped` e `remaining` (`pending.length - saved`,
    pois uma tentativa pulada ou ainda não respondida após `q` continua
    pendente).
- **CLI (`src/cli/review.ts`)**:
  - `--attempt <id> --cause <causa> [--note <texto>]` grava uma causa de falha
    sem perguntar. Não combina com `--list`; `--attempt`, `--cause` e `--note`
    exigem o par `--attempt` e `--cause`. Recusa tentativa inexistente, que
    não é falha (segundo `FAILURES` de `src/skills/outcomes.ts`), ou causa
    inválida ou ambígua, sem gravar nada.
  - Sem `--list` e sem `--attempt`/`--cause`: sem terminal (`deps.ask`
    ausente), falha sugerindo `--list`. Com terminal, resolve o escopo da T12b
    e roda `runReviewSession`; se não há participação ou não há pendências,
    imprime a saída de `renderReview` sem perguntar nada.
- **Ajuda**: `lubu help review` documenta os dois modos e mantém o trecho
  `--list only reads`; `lubu help contest` inclui `lubu review` logo depois de
  `lubu contest stop`.

## Alternatives considered

- **Gravar todas as respostas só no fim da sessão** — perderia o que já foi
  respondido se eu interrompesse ou saísse com `q`.
- **Zerar `uncaptured` ao anotar a tentativa** — quebraria a marca usada pelo
  ADR-T06-2 ao fundir submissões no `sync judges`.
- **Aceitar nós obsoletos por prefixo** — poderia gravar um nó aposentado por
  engano; só o id completo ou sem `pit-` responde com o nome do substituto.

## Consequences

- `lubu review` sem flags deixa de recusar quando há terminal; sem terminal
  continua recusando e sugere `--list`.
- Uma tentativa de falha que já tem causa pode ser corrigida com
  `--attempt <id> --cause <nova>`: o banco é append-only (ADR-T12a-1) e a
  mais nova vence.

## Rollback plan

Reverter a T12c: nenhuma tabela nem migração muda.
