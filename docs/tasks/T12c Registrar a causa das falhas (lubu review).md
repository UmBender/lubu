---
id: T12c
title: Registrar a causa das falhas (lubu review)
status: todo
wave: 4
branch: task/T12c-review-causes
depends_on: [T12b]
adrs: []
feature:
tutorial:
tags: [task]
---

# T12c Registrar a causa das falhas (lubu review)

## Goal

`lubu review` percorre as pendências da T12b, uma pergunta por vez, e grava a
causa e a nota. Sem terminal, o mesmo se faz por flags.

Base: [[Captura local das tentativas]] (C4 e C5).

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Com terminal: para cada falha, mostra a linha da tentativa e pergunta a causa, depois uma nota opcional. Enter pula, `?` lista as causas, `q` para; o que já foi respondido fica gravado.
- **AC-2** — A causa aceita um código fixo, um id `pit-*`, o id sem o `pit-` ou um prefixo único. Um prefixo ambíguo lista as opções e pergunta de novo.
- **AC-3** — Uma pendência que não é falha (não capturada ou divergente com AC) só pede a nota, gravada em `attempt.note` sem apagar a que existe. `uncaptured` continua 1, porque o ADR-T06-2 usa essa marca para fundir depois.
- **AC-4** — `--attempt <id> --cause <causa> [--note <texto>]` grava uma causa sem perguntar; `--attempt` de uma tentativa que não é falha ou inexistente falha. Sem terminal e sem essas flags, falha e sugere `--list`.
- **AC-5** — No fim, um resumo: gravadas, puladas e restantes.
- **AC-6** — Propriedade: todo id e código volta igual do parser; um prefixo só é aceito quando é de uma causa só.
- **AC-7** — Ajuda com exemplos e o guia `contest` citam o `lubu review` depois do `contest stop`.

## Out of scope

- Perguntar o que consertou (T12d).
- Causa sugerida por agente (C7).
- Abrir o debrief sozinho no `contest stop`.

## Files owned

- `src/review/cause-input.ts`, `src/review/session.ts` e testes
- `src/cli/review.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T12c Registrar a causa das falhas (lubu review).md` e os ADRs `ADR-T12c-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** M.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
