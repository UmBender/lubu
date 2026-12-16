---
id: T07d
title: Modo socrático interativo e dicas progressivas
status: done
wave: 1
branch: task/T07d-socratic-hints
depends_on: [T07a]
adrs: [ADR-T07d-1]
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

## Spec

Decisões em [[ADR-T07d-1 Progressive Socratic hints in lubu eval]]: interface
`lubu eval <alvo> --hint <1|2|3>`, schema `attempt-hint` v1, sem migração.

- **AC-1** — Schema zod e prompt por nível (`1 | 2 | 3`) com restrição explícita
  de nunca devolver código pronto e cache separado por nível no `agent_run` /
  `evaluation`. Testes (`src/agents/eval/hint.test.ts`):
  - `hint prompt for each level states the level goal and forbids code`
  - `hint answer with a fenced code block is rejected as invalid output`
  - `hint answer with a different level is rejected as invalid output`
  - `hint stores attempt-hint rows and leaves attempt-eval cache untouched`
  - `hint caches per level, previous question and answer`
  - `hint force and dry run behave like the static evaluation`
  - `hint failure and quota outcomes are recorded without evaluation row`
  - propriedade (`src/agents/eval/hint.prop.test.ts`): `hint answer check
    accepts exactly the answers without fenced code and with the right level`
- **AC-2** — Suporte a responder a pergunta socrática anterior no modo
  interativo (ou passar `--hint 1|2|3` de forma não-interativa), registrando a
  progressão. Testes (`src/cli/eval.test.ts`):
  - `eval --hint without a terminal prints only the requested level`
  - `eval --hint rejects a level outside 1 to 3`
  - `eval --hint with a terminal asks the answer and offers the next level`
  - `eval --hint with a terminal ends when the next level is declined`
  - `eval --hint with an empty answer skips to the next level offer`
  - `eval --hint at level 3 ends without offering another level`
  - `eval --hint --dry-run prints once and asks nothing`
  - `eval --hint prints the failure of the agent as an error`
- **AC-3** — Funciona tanto com `agy` quanto com `claude` (`--agent claude
  --model opus --effort high` ou `agents.eval` no `config.yaml`). Teste:
  `eval --hint uses the claude runner and the agents.eval defaults`.
- **AC-4** — `src/cli/help.ts` atualizado com exemplos claros de cada nível.
  Teste: `help eval lists an example for each hint level`
  (`src/cli/help.test.ts`).

## Out of scope

- Compilação local e stress test (`T07b`, `T07c`).
- Crédito de `pitfall` em `lubu skills` (`T07e`).

## Subtasks

- [x] Fechar spec e ADR
- [x] Escrever testes falhando
- [x] Implementar hints progressivos / modo socrático em `src/agents/eval/` e CLI
- [x] Atualizar `src/cli/help.ts`
- [x] Passar `pnpm check` e `pnpm coverage`
- [x] Atualizar docs, Log e marcar `review`

## Files owned

- `src/agents/eval/**`
- `src/cli/eval.ts`
- `src/cli/eval.test.ts`
- `src/cli/help.ts`
- `src/cli/help.test.ts` (teste do help, política do plano)
- `src/cli/program.ts` (só a opção `--hint` do `eval`, política do plano)
- `AGENTS.md` (só o parágrafo do `lubu eval`, política do plano)
- `docs/decisions/ADR-T07d-1 Progressive Socratic hints in lubu eval.md`
- `docs/tasks/T07d Modo socrático interativo e dicas progressivas.md`

## Log

- 2026-12-14: nota criada como `ready` após integração de `T07a`.
- 2026-12-15: spec fechada e ADR-T07d-1 aceito (`--hint <1|2|3>` em `lubu eval`,
  schema `attempt-hint` v1, sem migração e sem dependência nova).
- 2026-12-15: testes vermelhos commitados antes do código. Um deles esperava
  uma pergunta de resposta depois do nível 3, que seria descartada; corrigi a
  expectativa em commit próprio (`test(T07d): do not ask for an answer after
  level 3`), sem remover casos. Depois do nível 3 não há mais pergunta.
- 2026-12-15: `loadAttemptSource` saiu de `evaluateAttempt` e é compartilhada
  com `hintAttempt` (refatoração sem mudar comportamento; os testes de T07a
  seguem verdes). `--force` vale para todos os níveis da sessão.
- 2026-12-15: widened *Files owned* (política do plano): `src/cli/help.test.ts`,
  `src/cli/program.ts` (só a opção) e `AGENTS.md` (só o parágrafo do `eval`).
- 2026-12-15: gates: `pnpm check` verde (828 testes) e `pnpm coverage` sem
  `ERROR:`; nenhum limiar alterado. `pnpm test:fuzz` não é permitido na sessão
  sem teclado, então a propriedade `hint.prop.test.ts` só rodou com a seed fixa.
- Para o dono conferir à mão: uma sessão interativa real com cada agente
  (`agy` e `claude`) e se o nível 1 evita spoilers. Só um bloco de código
  cercado é barrado por código; o resto depende do prompt.
- 2026-12-16: integrada na `main` com `git merge --no-ff` e marcada como `done`.
