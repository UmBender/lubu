---
id: T22
title: Notas padrão fora do commit
status: in-progress
wave: 0
branch: task/T22-default-notes-warning
depends_on: [T17, T18]
adrs: [ADR-T22-1]
feature:
tutorial:
tags: [task]
---

# T22 Notas padrão fora do commit

## Goal

O `lubu commit` deixa de fora, com um aviso, o `writeup.md` que só tem o
modelo e o `*.draw` vazio, e avisa quando o `writeup.md` commitado não tem
vídeo. Não há pergunta nova: para escrever as notas, basta recusar a
confirmação do commit.

## Spec

Decisão: [[ADR-T22-1 Default notes left out of lubu commit]].

- **AC-1** — `pendingChanges` põe em `leftOut` um `writeup.md` igual ao
  modelo (com espaços diferentes no fim das linhas) e um `*.draw` vazio ou só
  com espaços, com o motivo `default writeup: only the template` /
  `default draw: only the template`, tira-os de `files` e anota na unidade os
  avisos `default writeup left out: <caminho>` / `default draw left out:
  <caminho>`.
  *Test:* `src/ingest/committer.test.ts` ›
  "pending changes given a template writeup and an empty draw leaves them out with warnings"
- **AC-2** — Um `writeup.md` com texto e `video:` vazio, ou sem cabeçalho,
  fica em `files` e gera o aviso `<unidade> has no video (video: is empty in
  writeup.md)`; com `video:` preenchido não há aviso.
  *Test:* `src/ingest/committer.test.ts` ›
  "pending changes given a writeup without video keeps it and warns"
- **AC-3** — Um `writeup.md` de modelo sem solução pendente ao lado continua
  com o motivo `no pending solution next to it`.
  *Test:* `src/ingest/committer.test.ts` ›
  "pending changes given a lone template writeup keeps the lone reason"
- **AC-4** — `lubu commit` imprime cada aviso como `warning: …` na unidade,
  antes da confirmação, também com `--yes` e `--dry-run`, e o commit não
  contém os arquivos de modelo; recusar a confirmação não commita nada.
  *Test:* `src/cli/commit.test.ts` ›
  "commit given default notes warns before confirming and leaves them out" e
  "commit given a writeup without video warns and commits it"
- **AC-6** — `--except` aceita uma nota padrão da unidade (que já fica de
  fora) sem erro, e então não mostra o aviso dela; o aviso de vídeo some
  quando o `writeup.md` é deixado de fora com `--except`.
  *Test:* `src/cli/commit.test.ts` ›
  "commit given except on a default note or the writeup accepts it without warnings"
- **AC-5** — `lubu help commit` explica os avisos.
  *Test:* `src/cli/help.test.ts` › "help commit explains default notes and the video warning"

## Out of scope

- Apagar os arquivos de modelo; perguntar algo novo.

## Files owned

- `src/ingest/committer.ts`, `src/ingest/committer.test.ts`
- `src/ingest/companion.ts` (exportar o modelo), `src/ingest/companion.test.ts`
- `src/cli/commit.ts`, `src/cli/commit.test.ts`
- `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (linha do `lubu commit`)

## Subtasks (one commit each)

- [ ] spec — `docs(T22): …`
- [ ] tests — `test(T22): …`
- [ ] models — `feat(T22): …`
- [ ] behaviour — `feat(T22): …`
- [ ] docs — `docs(T22): …`

## Log

- 2026-12-19 — Nota criada. Decisões do dono: sem pergunta, só aviso
  ("arquivo padrão será removido <tipo>"); com `--yes` o mesmo; `writeup.md`
  sem vídeo só gera aviso.
- 2026-12-19 — Durante os testes: `--except writeup.md` com um writeup de
  modelo daria `no such file`, porque a nota sai de `files`. Acrescentado o
  AC-6 antes do código.
