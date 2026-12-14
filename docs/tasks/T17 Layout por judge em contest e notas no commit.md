---
id: T17
title: Layout por judge em contest e notas no commit
status: done
wave: 0
branch: task/T17-site-contest-layout
depends_on: [T02, T11]
adrs: [ADR-T17-1]
feature:
tutorial:
tags: [task]
---

# T17 Layout por judge em contest e notas no commit

## Goal

Permitir organizar contests no `~/comp` por judge e código do contest
(`contest/<site>/<contest>/<problema>.<ext>`, layout `L8`) — com identidade
exata direto do caminho, inclusive para códigos próprios como os do CodeChef —
e incluir automaticamente `writeup.md` e `*.draw` no `lubu commit`.

## Spec

Decisão: [[ADR-T17-1 Site-structured contest layout and commit notes]].

- **AC-1** — `classifyPath` reconhece `contest/<site>/<contest>/<problema>.<ext>`
  como layout `L8` (dentro de `CONTEST_LAYOUTS`), mantendo `L1`–`L7` intactos
  (inclusive `contest/USACO/a/main.cpp` como `L3`). Para `cf` e `atcoder`, só
  letras (`a`, `c1`) são mains; para `codechef` e outros sites de código
  próprio, códigos alfanuméricos (`INCMEX`, `HOSTLAMPS`) são mains.
  *Test:* `src/ingest/layout.test.ts` ›
  "layout classifier given L8 site contest paths extracts site, contest and problem";
  `src/ingest/layout.prop.test.ts` ›
  "layout classifier given any L8 codechef path assigns unit and uppercase problem".
- **AC-2** — `resolveIdentity` dá identidade Grade A (`exact`) direto do
  caminho `L8` para `cf` (`cf:<contest><LETTER>`), `atcoder`
  (`atcoder:<contest>_<letter>`), `codechef` (`codechef:<PROBLEM>` com contest
  `codechef:<CONTEST>`) e demais sites (`problemInContest`). Override e link
  de `README.md` continuam tendo precedência.
  *Test:* `src/ingest/identity.test.ts` ›
  "identity given an L8 path returns exact problem and contest ids";
  `src/ingest/identity.test.ts` ›
  "identity given an L8 path lets override and readme take precedence".
- **AC-3** — `pendingChanges` inclui `writeup.md` e arquivos `*.draw` da pasta
  da unidade (ou ao lado de um main pendente) em `unit.files`; sem solução
  pendente na unidade, eles ficam em `leftOut` com motivo
  `no pending solution next to it`.
  *Test:* `src/ingest/committer.test.ts` ›
  "pending changes includes writeup.md and draw files with their unit";
  `src/ingest/committer.test.ts` ›
  "pending changes leaves lone writeup.md and draw files out".
- **AC-4** — `lubu commit` em uma pasta `L8` (ex.: `contest/codechef/START268B`
  ou `contest/cf/2293` ou `contest/atcoder/abc488`) infere site, contest, nome
  e ids exatos dos problemas sem exigir `--site`, `--contest`, `--name` ou
  `--problem`, e commita junto `writeup.md` e `*.draw`. `--problem` continua
  vencendo o id inferido.
  *Test:* `src/cli/commit.test.ts` ›
  "commit given an L8 codechef contest with writeup and draw commits without flags";
  `src/cli/commit.test.ts` ›
  "commit given L8 cf and atcoder contests infers exact ids and contest trailers".
- **AC-5** — `lubu import comp` importa commits feitos no layout `L8` com
  identidade exata (Grade A) e ignora `writeup.md` e `*.draw` sem erro.
  *Test:* `src/ingest/comp-import.test.ts` ›
  "comp importer given an L8 contest with writeup and draw imports exact problems".

## Out of scope

- Alterar o schema do SQLite para extrair o campo `video:` do `writeup.md`.
- Migrar contests antigos (`contest/1..195`) para `L8`.
- Criar template automático de `writeup.md` no `lubu contest start`.

## Subtasks

- [x] Escrever spec e ADR-T17-1
- [x] Escrever testes falhando para AC-1..AC-5
- [x] Adicionar tipos/assinaturas do layout `L8`
- [x] Implementar `L8` em `layout`, `identity`, `committer` e `commit`
- [x] Passar `pnpm check` e `pnpm coverage`
- [x] Atualizar docs, Log e marcar `review`

## Files owned

- `src/ingest/**`
- `src/cli/commit.ts`
- `src/cli/commit.test.ts`
- `docs/tasks/T17 Layout por judge em contest e notas no commit.md`
- `docs/decisions/ADR-T17-1 Site-structured contest layout and commit notes.md`

## Log

- 2026-12-14: branch `task/T17-site-contest-layout` criada e spec/ADR escritos (`ab2d769`).
- 2026-12-14: testes vermelhos commitados para AC-1..AC-5 (`4338393`, ajuste do helper `createRepo` em `6d56b16`).
- 2026-12-14: tipos `LayoutId` (`"L8"`) e `SiteContestRef` adicionados (`f7444b6`).
- 2026-12-14: comportamento implementado em `layout.ts`, `identity.ts`, `config.ts`, `committer.ts` e `commit.ts` (`72b6686`).
  - Ajuste importante em `config.ts`: a regra `dir: atcoder` (cópias da ACL) passou a ignorar o segmento de site em `contest/atcoder/<contest>/...`, mantendo a exclusão de subpastas `atcoder/` dentro de contests (inclusive dentro de `L8`).
  - Ajuste de teste em `committer.test.ts` (`0561bcf`): `contest/189` já tinha soluções pendentes no fixture, trocado para `contest/999` no teste de `writeup.md`/`*.draw` órfãos.
- 2026-12-14: `chore(T17)` (`9b695b1`) — formatação Prettier, troca de URLs reais nos testes por `example.org`/fixture (`tests/network.test.ts`) e teste interativo de `lubu commit` em `L8` para manter 100% de cobertura em `src/cli/**`.
- 2026-12-14: `pnpm check` (113 arquivos, 788 testes, `tsc`, `eslint`, `prettier`, `build`) e `pnpm coverage` verdes. Status alterado para `review` e `ADR-T17-1` para `accepted`.
- 2026-12-14: integrada na `main` com `git merge --no-ff` e marcada como `done`.
