---
id: T12f
title: Responder uma releitura (lubu review --recall)
status: todo
wave: 7
branch: task/T12f-review-recall
depends_on: [T12e]
adrs: []
feature:
tutorial:
tags: [task]
---

# T12f Responder uma releitura (lubu review --recall)

## Goal

`lubu review --recall <id do item>` pergunta "lembrei da ideia?" para um item
`review` do `lubu plan`, grava a resposta e conclui o item.

Base: [[ADR-T10-1 Deterministic study plan and recommendation rules]].

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Com terminal, mostra o problema (nome, link, motivo do item) e pergunta se lembrei, com nota opcional. Enter cancela sem gravar.
- **AC-2** — `--remembered` ou `--forgot` respondem sem perguntar; as duas juntas falham. Sem terminal e sem elas, falha.
- **AC-3** — Grava em `problem_recall` e marca o item `done` com `completed_at` = agora e sem tentativa, numa transação só.
- **AC-4** — Item inexistente, já encerrado ou de outro tipo falha sem gravar. `--recall` não combina com alvo, `--list`, `--attempt`, `--cause` nem `--fix`.
- **AC-5** — `lubu plan` mostra, quando há item `review` pendente, a linha que ensina o comando. Integração: responder e gerar um plano novo respeita os intervalos da T12e.
- **AC-6** — Ajuda com exemplos e o guia `study` atualizados.

## Out of scope

- Percorrer todos os itens de uma vez.
- Desfazer uma releitura.

## Files owned

- `src/review/recalls.ts` e testes
- `src/plan/render.ts` e testes (só a linha de ajuda)
- `src/cli/review.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T12f Responder uma releitura (lubu review --recall).md` e os ADRs `ADR-T12f-*`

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

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
