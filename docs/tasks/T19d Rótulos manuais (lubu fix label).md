---
id: T19d
title: Rótulos manuais (lubu fix label)
status: todo
wave: 4
branch: task/T19d-fix-label
depends_on: [T19c]
adrs: []
feature:
tutorial:
tags: [task]
---

# T19d Rótulos manuais (lubu fix label)

## Goal

`lubu fix label <problem-id> <node-id...>` grava os rótulos de um problema com
`source = 'manual'`, que vencem os de agente e de judge no conjunto efetivo.

Base: [[ADR-T03-3 Several labels per problem]].

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Os nós posicionais viram rótulos `primary` e os de `--secondary <nó...>` viram `secondary`, com confiança 1 e a versão atual da taxonomia. O comando substitui todos os rótulos manuais do problema e não toca nos de outras fontes.
- **AC-2** — Valida antes de gravar: nó existente na taxonomia, até 3 primárias por dimensão, sem ancestral e descendente juntos como primários na mesma dimensão, sem nó repetido. Erro nomeia o nó e nada é gravado.
- **AC-3** — `--clear` apaga só os manuais. Sem nós e sem `--clear`, imprime os rótulos atuais por fonte, sem gravar.
- **AC-4** — Um id antigo segue o `problem_alias`; problema inexistente falha.
- **AC-5** — Propriedades: aplicar duas vezes é igual a aplicar uma; rótulos de outras fontes nunca mudam.
- **AC-6** — Ajuda com exemplos em `src/cli/help.ts`.

## Out of scope

- Papel `rejected` (negar rótulo).
- Mudar o cálculo do conjunto efetivo.

## Files owned

- `src/store/manual-labels.ts` e testes
- `src/cli/fix.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T19d Rótulos manuais (lubu fix label).md` e os ADRs `ADR-T19d-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** S/M.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T19 em tasks menores.
