---
id: T19b
title: Listar problemas provisórios (lubu fix list)
status: todo
wave: 2
branch: task/T19b-fix-list
depends_on: [T19a]
adrs: []
feature:
tutorial:
tags: [task]
---

# T19b Listar problemas provisórios (lubu fix list)

## Goal

Criar o grupo de comandos `lubu fix` com o primeiro subcomando, só de leitura:
`lubu fix list` mostra os problemas provisórios (`local:`) que ainda esperam
identidade.

Base: [[ADR-T02-2 Provisional problems for comp solutions]].

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — `lubu fix list` imprime cada problema com linha em `problem_lookup`: id, método, site alvo, nome do contest, letra, nome e os `source_ref` das tentativas. Ordem estável (site, método, id).
- **AC-2** — `--site <site>` e `--method <método>` filtram; um valor desconhecido falha com a lista dos válidos. O total por site e método aparece no fim.
- **AC-3** — Sem pendências, diz isso e sai com 0. O comando não altera nenhuma linha.
- **AC-4** — Ajuda com exemplos em `src/cli/help.ts`.

## Out of scope

- Resolver, rotular ou sugerir candidatos.
- Guardar no banco o motivo por que o `sync` não resolveu.

## Files owned

- `src/ingest/pending-problems.ts` e testes
- `src/cli/fix.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T19b Listar problemas provisórios (lubu fix list).md` e os ADRs `ADR-T19b-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** S.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T19 em tasks menores.
