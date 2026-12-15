---
id: T07b
title: Verificação local no avaliador (compilador, sanitizers e samples)
status: ready
wave: 1
branch: task/T07b-eval-local-verify
depends_on: [T07a, T18]
adrs: []
feature:
tutorial:
tags: [task]
---

# T07b Verificação local no avaliador (compilador, sanitizers e samples)

## Goal

Enriquecer o `lubu eval` (`T07a`) com verificação local real antes de chamar o
agente: compilar a solução (C++ com `-Wall -Wextra -fsanitize=address,undefined`)
e executá-la contra os arquivos `samples/<problema>/*.in` e `*.out` gerados
pelo `lubu listen` (`T18`), entregando warnings do compilador, erros de
ASan/UBSan, diffs reais e tempos como evidência factual no prompt do agente.

## Spec (rascunho — detalhar AC-n com nomes de testes antes de codar)

- **AC-1** — Runner local de compilação e execução (em diretório temporário,
  com timeout e sem rede) compila C++ com `-Wall -Wextra -fsanitize=address,undefined`
  e captura warnings/erros de compilação e diagnóstico de sanitizer.
- **AC-2** — Quando existem `samples/<problema>/<k>.in|.out` na pasta da
  unidade, executa o binário contra cada sample, compara a saída (ignorando
  espaços finais por linha) e registra status (`PASS`/`WA`/`RE`/`TLE`), tempo e
  diff curto.
- **AC-3** — `evaluateAttempt` inclui o relatório de verificação local no
  prompt (e no `input_sha256` do cache) e o `lubu eval` aceita `--no-verify`
  para pular compilação/execução quando desejado.
- **AC-4** — `src/cli/help.ts` atualizado com `--no-verify` e comportamento de
  verificação local (coberto por `src/cli/help.test.ts`).

## Out of scope

- Stress test com gerador + brute-force (`T07c`).
- Modo socrático interativo (`T07d`).
- Crédito de `pitfall` em `lubu skills` (`T07e`).

## Subtasks

- [ ] Fechar spec (AC-n com testes) e ADR se necessário
- [ ] Escrever testes falhando (com compilador/runner fake nos testes unitários)
- [ ] Implementar verificação local e integrar em `evaluateAttempt` e `lubu eval`
- [ ] Atualizar `src/cli/help.ts`
- [ ] Passar `pnpm check` e `pnpm coverage`
- [ ] Atualizar docs, Log e marcar `review`

## Files owned

- `src/agents/eval/**`
- `src/cli/eval.ts`
- `src/cli/eval.test.ts`
- `src/cli/help.ts`
- `docs/tasks/T07b Verificação local no avaliador (compilador, sanitizers e samples).md`

## Log

- 2026-12-14: nota criada como `ready` após integração de `T07a` e `T18`.
