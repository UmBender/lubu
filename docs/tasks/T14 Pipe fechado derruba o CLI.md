---
id: T14
title: Pipe fechado derruba o CLI
status: in-progress
wave: 0
branch: fix/cli-epipe
depends_on: []
adrs: []
feature:
tutorial:
tags: [task, bug]
---

# T14 Pipe fechado derruba o CLI

## Goal

O `lubu` termina em silêncio quando quem lê a saída fecha o pipe antes do
fim (ex.: `| head`). Hoje ele morre com um `Error: write EPIPE` não
tratado, a pilha do Node no stderr e código de saída 1.

## Reprodução

Em 2026-12-03, na `main` (`75b99d3`), com o banco de desenvolvimento:

```
LUBU_HOME=$PWD/.lubu node bin/lubu.js skills --dry-run | head -1
```

A primeira linha sai normalmente; depois vem `Error: write EPIPE`, com a
origem em `Object.out` (`src/cli/main.ts:11`).

## Spec

- **AC-1** — Quando o leitor do stdout fecha o pipe, o `lubu` encerra com
  código 0 e não escreve nada no stderr.
  *Test:* `tests/regressions/T14-closed-pipe.test.ts` ›
  "lubu given a closed stdout pipe exits quietly"
- **AC-2** — Outros erros de escrita no stdout continuam falhando.
  *Test:* `tests/regressions/T14-closed-pipe.test.ts` ›
  "lubu given another stdout write error still fails"

O comando não é interrompido no meio: a saída que sobra é descartada e o
trabalho em curso (ex.: gravações no banco) termina. O código de saída é o
do próprio comando, 0 quando ele dá certo.

Os dois testes rodam o `bin/lubu.js` de verdade. O AC-2 usa o `/dev/full`
como stdout (erro `ENOSPC`); ele descreve um comportamento que deve ser
mantido e por isso já passa antes da correção.

## Out of scope

- Mudar o formato ou o volume da saída dos comandos.

## Files owned

- `src/cli/**`
- `tests/regressions/T14-closed-pipe.test.ts`

## Subtasks (one commit each)

- [ ] spec — `docs(T14): …`
- [ ] tests — `test(T14): add regression test for the closed pipe crash`
- [ ] behaviour — `fix(T14): …`
- [ ] quality — `chore(T14): …`
- [ ] docs — `docs(T14): …`

## Notas para o batch

- **Tamanho:** S.
- **Bloquear se:** nada previsto.
- **Fatia menor aceitável:** AC-1.

## Log

- 2026-12-03 — Bug achado ao integrar a T13. Nota criada; nenhum código
  mudado.
