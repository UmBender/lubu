---
id: T19e
title: Gravar o override ao resolver (lubu fix resolve --write-override)
status: todo
wave: 5
branch: task/T19e-fix-write-override
depends_on: [T19d]
adrs: []
feature:
tutorial:
tags: [task]
---

# T19e Gravar o override ao resolver (lubu fix resolve --write-override)

## Goal

`lubu fix resolve … --write-override` também registra a identidade em
`data/comp-overrides.yaml`, para que ela sobreviva a um banco recriado do zero.

Base: [[ADR-T02-1 Comp import pipeline]] e [[ADR-T02-2 Provisional problems for comp solutions]].

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Acrescenta uma entrada por arquivo do `~/comp` ligado ao provisório (`source_ref` das tentativas `comp`, `commit` e `submit` com caminho relativo), com `path`, `problem` e `reason` (`--reason <texto>`, com um padrão que cita o id provisório).
- **AC-2** — Preserva comentários, ordem e entradas existentes; o resultado passa por `parseOverrides` antes de ser gravado. Arquivo escrito por arquivo temporário e `rename`.
- **AC-3** — Entrada igual já existente não é duplicada. Entrada do mesmo `path` com outra identidade falha antes de alterar banco ou arquivo.
- **AC-4** — Banco e arquivo andam juntos: se a escrita do arquivo falha, a transação do banco volta atrás.
- **AC-5** — Sem nenhum arquivo do comp ligado ao provisório, falha e explica. `--overrides <arquivo>` troca o arquivo, como no `import comp`; `--dry-run` mostra as entradas sem gravar.
- **AC-6** — Propriedade: acrescentar e reler devolve as entradas antigas intactas mais as novas. Integração: um banco novo importado com o arquivo resultante já nasce com a identidade certa.
- **AC-7** — Ajuda com exemplos em `src/cli/help.ts`.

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

- [ ] spec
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
