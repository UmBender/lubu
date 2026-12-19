---
id: ADR-T24-1
title: lubu commit deletes untracked default notes
status: accepted
kind: decision
date: 2026-12-19
task: T24
builds_on: [ADR-T11-1, ADR-T22-1]
amends: [ADR-T11-1, ADR-T22-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T24-1 lubu commit deletes untracked default notes

## Context

O [[ADR-T22-1 Default notes left out of lubu commit]] deixa fora do commit o
`writeup.md` que só tem o modelo e o `*.draw` vazio, mas não os apaga: o
[[ADR-T11-1 Only lubu commit writes to comp]] só permite ao `lubu commit`
`git add` e `git commit`. Esses arquivos ficam como untracked para sempre e
enchem o `git status` do `~/comp`.

## Decision

Decisão do dono (2026-12-19): o `lubu commit` apaga essas notas padrão.

1. **Quando**: só depois que o commit da unidade é feito. Recusar a
   confirmação, `--dry-run` ou uma falha antes do commit não apagam nada.
2. **O quê**: as notas padrão da unidade (ADR-T22-1) que **não estão no git**
   (untracked) e que, relidas na hora, **ainda** são só o modelo. Uma nota
   versionada nunca é apagada (seria uma deleção pendente), e uma nota citada
   em `--except` é mantida.
3. **Como**: `unlink` do arquivo, nada mais (nenhuma pasta é removida). O
   `lubu commit` imprime `deleted default <writeup|draw>: <caminho>` para cada
   um. O aviso antes da confirmação continua o mesmo.
4. **Emenda ao ADR-T11-1**: além de `git add -- <arquivos listados>` e
   `git commit`, o `lubu commit` pode apagar essas notas padrão, e nada mais.

## Alternatives considered

- **Manter os arquivos** (ADR-T22-1) — o `git status` fica cheio de untracked.
- **Apagar antes do commit ou no `--dry-run`** — perde-se o arquivo mesmo
  quando o commit não acontece.
- **Apagar também notas versionadas** — deixaria uma deleção no `git status`,
  o oposto do objetivo.

## Consequences

- Depois de um commit, a pasta só guarda o que foi commitado e o que não é
  nota (ex.: `samples/`, que continua untracked; ignorá-la é decisão do
  `.gitignore` do `~/comp`).
- Uma nota padrão apagada pode ser recriada pelo `lubu listen`.

## Rollback plan

Reverter os commits da `T24` e registrar um ADR de rollback apontando para
`ADR-T24-1`.
