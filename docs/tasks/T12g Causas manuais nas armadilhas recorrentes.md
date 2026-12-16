---
id: T12g
title: Causas manuais nas armadilhas recorrentes
status: todo
wave: 3
branch: task/T12g-causes-in-pitfalls
depends_on: [T12a]
adrs: []
feature:
tutorial:
tags: [task]
---

# T12g Causas manuais nas armadilhas recorrentes

## Goal

As armadilhas que eu registrar no debrief contam em
`lubu skills --dimension pitfall` e no rodapé do `lubu plan`, junto com as do
`lubu eval`.

Base: [[ADR-T07e-1 Recurring pitfalls from evaluations]] e [[ADR-T03-3 Several labels per problem]]. Pede um ADR que emende o primeiro.

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Por tentativa vale a fonte mais forte: a causa `failure` mais nova substitui as armadilhas da avaliação. Um nó `pit-*` conta uma vez; `misread`, `wrong-idea` e `implementation` dizem que não foi armadilha e não contam nada; `unknown` deixa valer a avaliação.
- **AC-2** — Linhas `fix` não contam. Um nó que saiu da taxonomia é ignorado.
- **AC-3** — A lista mostra quantas tentativas vieram de causa manual e quantas de avaliação, e a mensagem de lista vazia cita também o `lubu review`.
- **AC-4** — Sem causas registradas, pontuação e ordem são iguais às de hoje.
- **AC-5** — Propriedades: cada tentativa conta no máximo uma vez por armadilha; a ordem de entrada não importa.

## Out of scope

- Mudar as estimativas de `subject` e `idea`.
- Mostrar as causas fixas em `lubu skills`.

## Files owned

- `src/skills/pitfalls.ts` e testes
- `src/cli/program.test.ts`, `src/cli/help.ts`
- `AGENTS.md` (só o parágrafo do `lubu skills`)
- `docs/tasks/T12g Causas manuais nas armadilhas recorrentes.md` e os ADRs `ADR-T12g-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** S/M.
- **Bloquear se:** `subject` ou `idea` tiverem de mudar.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
