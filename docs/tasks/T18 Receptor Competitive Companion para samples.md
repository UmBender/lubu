---
id: T18
title: Receptor Competitive Companion para samples
status: done
wave: 0
branch: task/T18-companion-listener
depends_on: [T17]
adrs: [ADR-T18-1]
feature:
tutorial:
tags: [task]
---

# T18 Receptor Competitive Companion para samples

## Goal

Adicionar `lubu listen [--port <n>] [--path <dir>] [--once]` para receber
problemas e contests do **Competitive Companion** via HTTP local
(`127.0.0.1`), criando a pasta no layout `L8` (`contest/<site>/<contest>/`),
gravando os casos de teste em `samples/<problema>/1.in` e `1.out` e criando o
template de `writeup.md` (com campo `video:`) sem nunca sobrescrever um
`writeup.md` ou arquivo de solução já existente.

## Spec

Decisão: [[ADR-T18-1 Competitive Companion local listener and sample files]].

- **AC-1** — `targetForCompanion(url, name)` mapeia URLs de Codeforces
  (`contest`, `problemset`, `gym`), AtCoder (`contests/.../tasks/...`),
  CodeChef (`/<contest>/problems/<problem>` e `/problems/<problem>`) e fallback
  genérico para `{ unit, problem }` compatível com `L8`/`L4`.
  *Test:* `src/ingest/companion.test.ts` ›
  "companion target given judge URLs maps to L8 contest or question folders";
  `src/ingest/companion.prop.test.ts` ›
  "companion target given any codechef contest and problem maps to uppercase L8".
- **AC-2** — `writeCompanionProblem(repo, payload)` grava
  `<unit>/samples/<problem>/<k>.in` e `<k>.out` (1-indexado), cria
  `<unit>/writeup.md` com frontmatter `video:` quando ausente, e **nunca**
  sobrescreve um `writeup.md` existente nem arquivos `.cpp`.
  *Test:* `src/ingest/companion.test.ts` ›
  "companion writer saves numbered samples and creates writeup template once";
  `src/ingest/companion.test.ts` ›
  "companion writer keeps existing writeup.md and solution files untouched".
- **AC-3** — `parseCompanionPayload(body)` valida JSON com zod
  (`CompanionPayloadSchema`) e rejeita JSON malformado ou payload inválido sem
  lançar exceção não tratada no handler (`handleCompanionRequest`).
  *Test:* `src/ingest/companion.test.ts` ›
  "companion request handler rejects invalid JSON and schema violations with 400".
- **AC-4** — `lubu listen [--port <n>] [--path <dir>] [--once]` valida `--port`,
  processa payloads recebidos pelo servidor injetado (`listenCompanion`),
  imprime cada problema salvo, e com `--once` encerra ao completar o primeiro
  lote (`batch.size` ou 1 problema).
  *Test:* `src/cli/listen.test.ts` ›
  "listen command writes received batch and stops after batch completes with once";
  `src/cli/listen.test.ts` ›
  "listen command given invalid port or missing listener fails cleanly".
- **AC-5** — Arquivos em `samples/<problema>/*.in` e `*.out` não são incluídos
  como soluções nem companion files pelo `lubu commit` (`pendingChanges`).
  *Test:* `src/ingest/companion.test.ts` ›
  "pending changes keeps sample files out while committing solution and writeup".

## Out of scope

- Comando `lubu test` (o usuário já tem seu próprio fluxo para rodar `.in`).
- Criar arquivos `.cpp` de template automaticamente.
- Extrair o campo `video:` do `writeup.md` para o `lubu.db`.

## Subtasks

- [x] Escrever spec e ADR-T18-1
- [x] Escrever testes falhando para AC-1..AC-5
- [x] Adicionar schemas e assinaturas em `companion.ts` e `listen.ts`
- [x] Implementar `companion.ts`, `listen.ts`, `program.ts` e `main.ts`
- [x] Passar `pnpm check` e `pnpm coverage`
- [x] Atualizar docs, Log e marcar `review`

## Files owned

- `src/ingest/companion.ts`
- `src/ingest/companion.test.ts`
- `src/ingest/companion.prop.test.ts`
- `src/cli/listen.ts`
- `src/cli/listen.test.ts`
- `src/cli/program.ts`
- `src/cli/main.ts`
- `tests/fixtures/companion.ts`
- `docs/tasks/T18 Receptor Competitive Companion para samples.md`
- `docs/decisions/ADR-T18-1 Competitive Companion local listener and sample files.md`

## Log

- 2026-12-14: branch `task/T18-companion-listener` criada e spec/ADR escritos (`ce5d8a1`).
- 2026-12-14: testes vermelhos commitados para AC-1..AC-5 (`34e55b9`), com URLs reais isoladas em `tests/fixtures/companion.ts` (`tests/network.test.ts`).
- 2026-12-14: schemas zod (`CompanionPayloadSchema`) e interfaces de `companion.ts`/`listen.ts`/`ProgramDeps` adicionados (`580ff80`).
- 2026-12-14: comportamento implementado em `src/ingest/companion.ts`, `src/cli/listen.ts`, `src/cli/program.ts` e `src/cli/main.ts` (`ccd3314`).
- 2026-12-14: `chore(T18)` (`d19c6f1`) — ajuste de `@typescript-eslint/require-await` no teste e formatação Prettier.
- 2026-12-14: `pnpm check` (116 arquivos, 797 testes, `tsc`, `eslint --max-warnings 0`, `prettier`, `build`) e `pnpm coverage` (100% em `src/cli/**` e todos os limiares verdes) passaram. Status alterado para `review` e `ADR-T18-1` para `accepted`.
- 2026-12-14: integrada na `main` com `git merge --no-ff` e marcada como `done`.
