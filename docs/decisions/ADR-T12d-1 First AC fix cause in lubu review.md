---
id: ADR-T12d-1
title: First AC fix cause in lubu review
status: accepted
kind: decision
date: 2026-12-20
task: T12d
builds_on: [ADR-T12a-1, ADR-T12b-1, ADR-T12c-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T12d-1 First AC fix cause in lubu review

## Context

Com a T12c, o `lubu review` já registra a causa das falhas (`role = failure`)
e a nota de tentativas não capturadas ou divergentes. Falta perguntar o que
consertou o problema quando ele terminou em `AC`, reusando a mesma lista de
causas e o papel `fix` já previsto em `attempt_cause` (ADR-T12a-1).

## Decision

- **Qual AC vira pendência (`findFixTargets` em `src/review/pending.ts`)**:
  para cada problema, ordenam-se as tentativas por data crescente e depois
  `id`. Só o **primeiro `AC`** pode virar pendência, e só se houver ao menos
  uma falha (`FAILURES` de `src/skills/outcomes.ts`) estritamente antes dele.
  Ele fica pendente com o motivo `fix` (`AC without fix`) enquanto não houver
  uma linha `fix` para esse `attempt_id` em `attempt_cause`
  (`currentCauses(db, "fix")`). CE e UNKNOWN não contam como falha. Um
  segundo AC não vira pendência.
- **Interação com o escopo (T12b)**:
  - Com alvo de problema (`scope.kind === "problem"`): todas as tentativas do
    problema já estão no escopo.
  - Com participação (`latest` ou `contest`): avalia-se a história completa
    dos problemas que têm tentativa no escopo. O primeiro AC entra se estiver
    na participação **ou** se for um upsolve posterior (`participation_id`
    nulo) de um problema que falhou na participação. Um AC feito em outra
    participação não entra. Um upsolve incluído apenas por causa do `fix` só
    carrega o motivo `fix` (não puxa `uncaptured`/`diverged` para o contest,
    preservando ADR-T12b-1).
- **Ordem e padrão na sessão (`src/review/session.ts`)**:
  - A ordem continua cronológica (`at`, depois `id`), então o AC aparece
    depois das falhas que o antecederam.
  - Para o `fix`, a causa padrão é a causa `failure` mais recentemente
    gravada para alguma falha do mesmo problema (lida via
    `currentCauses(db, "failure")`, maior `created_at` e depois `id`). Quando
    existe padrão, `=` o aceita; sem padrão, `=` avisa e pergunta de novo.
    `Enter`, `?`, `q` e entradas inválidas ou ambíguas seguem a T12c.
  - Se um AC tiver `uncaptured` ou `diverged` junto com `fix`, a sessão
    pergunta o `fix` primeiro e mantém o outro motivo pendente até receber a
    nota.
- **CLI (`src/cli/review.ts`)**:
  - `--attempt <id> --fix <causa> [--note <texto>]` grava com `role = "fix"`
    sem perguntar, usando `resolveCauseInput`.
  - `--cause` e `--fix` são mutuamente exclusivos e ambos não combinam com
    `--list` nem com alvo posicional.
  - `--cause` exige uma falha (`FAILURES`); `--fix` exige `verdict === "AC"`.
    Qualquer outra combinação falha sem gravar nada.

## Alternatives considered

- **Pedir `fix` para todo AC depois de qualquer falha (incluindo o segundo
  AC)** — recusado: o dono e o plano pedem só o primeiro AC depois da falha.
- **Usar como padrão a última causa gravada na sessão, mesmo de outro
  problema** — recusado: num contest com problemas intercalados, a causa do
  problema B não descreve o conserto do problema A.
- **Exigir falha antes do AC no flag `--attempt <id> --fix`** — não
  necessário: a regra de pendência filtra o fluxo automático e `--list`, e
  o flag só precisa impedir gravar `fix` fora de um `AC` ou `cause` fora de
  uma falha.

## Consequences

- `lubu review` e `lubu review --list` passam a mostrar o primeiro AC de um
  problema com falha prévia como `AC without fix` até receber uma linha `fix`.
- A causa padrão sobrevive entre execuções (por exemplo, registrar a falha
  com `--attempt --cause` e depois abrir `lubu review` para o AC).

## Rollback plan

Reverter a T12d: nenhuma tabela nem migração muda.
