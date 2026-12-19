---
id: T22
title: Notas padrão fora do commit
status: done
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

- [x] spec — `docs(T22): specify default notes left out of lubu commit`
- [x] tests — `test(T22): give the companion commit test a written writeup`,
  `test(T22): add failing tests for default notes and the video warning` e
  `test(T22): guard --except on default notes and the writeup`
- [x] models — `feat(T22): add unit warnings and export the writeup template`
- [x] behaviour — `feat(T22): leave default notes out of lubu commit with warnings`
- [x] docs — `docs(T22): move T22 to review`

## Log

- 2026-12-19 — Nota criada. Decisões do dono: sem pergunta, só aviso
  ("arquivo padrão será removido <tipo>"); com `--yes` o mesmo; `writeup.md`
  sem vídeo só gera aviso.
- 2026-12-19 — Durante os testes: `--except writeup.md` com um writeup de
  modelo daria `no such file`, porque a nota sai de `files`. Acrescentado o
  AC-6 antes do código.
- 2026-12-19 — Teste da T18 ajustado em commit próprio, antes do código:
  "pending changes keeps sample files out while committing solution and
  writeup" commitava o `writeup.md` de modelo criado pelo listen, que agora
  fica de fora; ele passa a escrever um writeup com texto, mantendo o que
  testa (samples fora, writeup dentro).
- 2026-12-19 — Feito. Os testes novos falharam pela falta do comportamento;
  os do AC-3 e do AC-6 já passavam antes (guardas). O `PendingUnit` ganhou
  também `defaults` (as notas padrão), para o `--except` aceitá-las. Sem
  commit de qualidade. Gates: `pnpm check` verde (1088 testes),
  `pnpm coverage` verde sem mudança de limiar.
- 2026-12-19 — Integrada na `main` com `git merge --no-ff` e marcada como `done`. Conflitos em `src/cli/help.ts` e `src/cli/help.test.ts` com a T20/T21, resolvidos mantendo os dois lados. No merge, o teste "pending changes keeps sample files out while committing solution and writeup" (que a T21 fez esperar o `sketch.draw` vazio no commit) passou a esperá-lo em `left out` com `default draw: only the template`, como manda o ADR-T22-1; `pnpm check` verde (1098 testes).
