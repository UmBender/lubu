---
id: T19e
title: Gravar o override ao resolver (lubu fix resolve --write-override)
status: in-progress
wave: 5
branch: task/T19e-fix-write-override
depends_on: [T19d]
adrs: [ADR-T19e-1]
feature:
tutorial:
tags: [task]
---

# T19e Gravar o override ao resolver (lubu fix resolve --write-override)

## Goal

`lubu fix resolve … --write-override` também registra a identidade em
`data/comp-overrides.yaml`, para que ela sobreviva a um banco recriado do zero.

Base: [[ADR-T02-1 Comp import pipeline]], [[ADR-T02-2 Provisional problems for comp solutions]]
e [[ADR-T19e-1 Writing the identity override when resolving]].

## Spec

Módulo novo `src/ingest/overrides-edit.ts` (testes ao lado). Os testes de
`manualResolve` ficam em `src/ingest/manual-resolve.test.ts`, os do comando em
`src/cli/fix.test.ts`.

- **AC-1** — Acrescenta uma entrada por arquivo do `~/comp` ligado ao provisório (`source_ref` das tentativas `comp`, `commit` e `submit` com caminho relativo), com `path`, `problem` e `reason` (`--reason <texto>`, com um padrão que cita o id provisório).
  - `overrides-edit.test.ts`: "compPathsOf keeps relative source refs of comp, commit and submit attempts, sorted and distinct"; "compPathsOf ignores absolute source refs and other origins".
  - `manual-resolve.test.ts`: "manualResolve with an overrides file appends one entry per comp file of the attempts"; "manualResolve entry reason defaults to a text that cites the provisional id"; "manualResolve entry uses the given reason".
  - `fix.test.ts`: "fix resolve --write-override writes the entries and prints them"; "fix resolve --write-override --reason writes that reason".
- **AC-2** — Preserva comentários, ordem e entradas existentes; o resultado passa por `parseOverrides` antes de ser gravado. Arquivo escrito por arquivo temporário e `rename`.
  - `overrides-edit.test.ts`: "appendOverrides keeps comments, order and existing entries and adds the new ones at the end"; "appendOverrides creates the list when overrides is empty or null"; "appendOverrides given a document that parseOverrides refuses throws and returns nothing"; "writeOverridesFile replaces the file and leaves no temporary file"; "writeOverridesFile given a folder that does not exist throws and leaves nothing".
- **AC-3** — Entrada igual já existente não é duplicada. Entrada do mesmo `path` com outra identidade falha antes de alterar banco ou arquivo.
  - `overrides-edit.test.ts`: "planOverrideEntries skips an entry equal to an existing one"; "planOverrideEntries given the same path with another problem throws"; "planOverrideEntries given the same path with ignore throws"; "planOverrideEntries accepts a path covered by a folder override".
  - `manual-resolve.test.ts`: "manualResolve with a conflicting override entry fails and changes neither database nor file"; "manualResolve with an equal override entry resolves and does not duplicate it".
- **AC-4** — Banco e arquivo andam juntos: se a escrita do arquivo falha, a transação do banco volta atrás.
  - `manual-resolve.test.ts`: "manualResolve rolls the database back when the overrides file cannot be written".
  - `fix.test.ts`: "fix resolve --write-override with an unwritable folder fails and leaves the provisional problem".
- **AC-5** — Sem nenhum arquivo do comp ligado ao provisório, falha e explica. `--overrides <arquivo>` troca o arquivo, como no `import comp`; `--dry-run` mostra as entradas sem gravar.
  - `manual-resolve.test.ts`: "manualResolve with no comp file tied to the problem fails and explains"; "manualResolve dry run reports the entries and writes neither database nor file".
  - `fix.test.ts`: "fix resolve --write-override with no comp file fails"; "fix resolve --write-override --dry-run shows the entries and writes nothing"; "fix resolve --overrides without --write-override fails"; "fix resolve --reason without --write-override fails"; "fix resolve --write-override --overrides writes the given file".
- **AC-6** — Propriedade: acrescentar e reler devolve as entradas antigas intactas mais as novas. Integração: um banco novo importado com o arquivo resultante já nasce com a identidade certa.
  - `overrides-edit.prop.test.ts`: "appendOverrides then parseOverrides returns the old entries intact plus the new ones"; "appending the same entries twice adds them once".
  - `manual-resolve.test.ts`: "a fresh database imported with the written overrides file has the identity and no provisional problem".
- **AC-7** — Ajuda com exemplos em `src/cli/help.ts`.
  - `help.test.ts`: "help fix resolve shows --write-override, --reason and --overrides".

## Out of scope

- Editar ou remover overrides existentes.
- Fazer commit do arquivo.

## Files owned

- `src/ingest/overrides-edit.ts` e testes
- `src/ingest/manual-resolve.ts` e testes
- `src/cli/fix.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T19e Gravar o override ao resolver (lubu fix resolve --write-override).md` e os ADRs `ADR-T19e-*`

## Subtasks (one commit each)

- [x] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** M; o cuidado é o YAML e a atomicidade.
- **Bloquear se:** a biblioteca `yaml` já instalada não preservar os comentários.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T19 em tasks menores.
- 2026-12-16: spec detalhada, ADR-T19e-1 aceito. Ramificada de `task/T19d-fix-label` (batch).
