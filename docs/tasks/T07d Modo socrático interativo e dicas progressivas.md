---
id: T07d
title: Modo socrático interativo e dicas progressivas
status: ready
wave: 1
branch: task/T07d-socratic-hints
depends_on: [T07a]
adrs: []
feature:
tutorial:
tags: [task]
---

# T07d Modo socrático interativo e dicas progressivas

## Goal

Adicionar um modo de tutoria socrática por níveis (ex.: `lubu eval <alvo> --hint <1|2|3>`
ou `lubu hint <alvo>`) para trabalhar falhas e upsolves sem entregar a solução
pronta:
- **Nível 1**: pergunta de direção (qual invariante/propriedade observar);
- **Nível 2**: aponta a região, caso de borda ou armadilha específica;
- **Nível 3**: esboço conceitual do ajuste (ainda sem código pronto), só quando
  explicitamente pedido.

## Spec (rascunho — detalhar AC-n com nomes de testes antes de codar)

- **AC-1** — Schema zod e prompt por nível (`1 | 2 | 3`) com restrição explícita
  de nunca devolver código pronto e cache separado por nível no `agent_run` /
  `evaluation`.
- **AC-2** — Suporte a responder a pergunta socrática anterior no modo
  interativo (ou passar `--hint 1|2|3` de forma não-interativa), registrando a
  progressão.
- **AC-3** — Funciona tanto com `agy` quanto com `claude` (`--agent claude
  --model opus --effort high` ou `agents.eval` no `config.yaml`).
- **AC-4** — `src/cli/help.ts` atualizado com exemplos claros de cada nível.

## Out of scope

- Compilação local e stress test (`T07b`, `T07c`).
- Crédito de `pitfall` em `lubu skills` (`T07e`).

## Subtasks

- [ ] Fechar spec e ADR
- [ ] Escrever testes falhando
- [ ] Implementar hints progressivos / modo socrático em `src/agents/eval/` e CLI
- [ ] Atualizar `src/cli/help.ts`
- [ ] Passar `pnpm check` e `pnpm coverage`
- [ ] Atualizar docs, Log e marcar `review`

## Files owned

- `src/agents/eval/**`
- `src/cli/eval.ts`
- `src/cli/eval.test.ts`
- `src/cli/help.ts`
- `docs/tasks/T07d Modo socrático interativo e dicas progressivas.md`

## Log

- 2026-12-14: nota criada como `ready` após integração de `T07a`.
