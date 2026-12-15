---
id: T07c
title: Stress test e contraexemplo mínimo no avaliador
status: todo
wave: 2
branch: task/T07c-eval-stress-test
depends_on: [T07b]
adrs: []
feature:
tutorial:
tags: [task]
---

# T07c Stress test e contraexemplo mínimo no avaliador

## Goal

Para tentativas com falha (`WA`, `RE`, `TLE`), permitir que `lubu eval --stress`
peça ao agente um gerador de casos pequenos + solução brute-force (ou
contraexemplo direto), compile e rode localmente em sandbox/diretório temporário
com limite de tempo/iterações até encontrar um **contraexemplo mínimo real**
que quebra a solução — e então devolva o contraexemplo + perguntas socráticas
(sem entregar o código corrigido pronto).

## Spec (rascunho — detalhar AC-n com nomes de testes antes de codar)

- **AC-1** — Schema zod para proposta de stress test (`generator_cpp`,
  `brute_cpp`, `max_tests`) ou contraexemplo direto; saída inválida é rejeitada.
- **AC-2** — Executor local compila gerador e brute, roda até `N` casos com
  seed determinística (`Rng` / seed explícita) e timeout por caso, e para no
  primeiro caso em que a solução diverge ou falha (`RE`/`TLE`).
- **AC-3** — Quando um contraexemplo real é comprovado, ele é incluído no
  relatório de `lubu eval --stress` (e gravado em `evaluation`) acompanhado de
  perguntas socráticas sem spoiler do conserto.
- **AC-4** — `src/cli/help.ts` atualizado com `--stress` e exemplos.

## Out of scope

- Modo socrático interativo multi-turn (`T07d`).
- Integração com `lubu skills` e `lubu plan` (`T07e`).

## Subtasks

- [ ] Fechar spec e ADR
- [ ] Escrever testes falhando (sem compilação real pesada; fixtures/fakes determinísticos)
- [ ] Implementar stress test em `src/agents/eval/` e flag `--stress` em `lubu eval`
- [ ] Atualizar `src/cli/help.ts`
- [ ] Passar `pnpm check` e `pnpm coverage`
- [ ] Atualizar docs, Log e marcar `review`

## Files owned

- `src/agents/eval/**`
- `src/cli/eval.ts`
- `src/cli/eval.test.ts`
- `src/cli/help.ts`
- `docs/tasks/T07c Stress test e contraexemplo mínimo no avaliador.md`

## Log

- 2026-12-14: nota criada como `todo` (depende de `T07b`).
