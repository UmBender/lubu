---
id: T07b
title: Verificação local no avaliador (compilador, sanitizers e samples)
status: in-progress
wave: 1
branch: task/T07b-eval-local-verify
depends_on: [T07a, T18]
adrs: [ADR-T07b-1]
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

## Spec

Decisões em [[ADR-T07b-1 Sandboxed local verification in lubu eval]]: `bwrap`
obrigatório, limites, flags, chave de cache e interface.

- **AC-1** — Runner local de compilação e execução (em diretório temporário,
  com timeout e sem rede) compila C++ com `-Wall -Wextra -fsanitize=address,undefined`
  e captura warnings/erros de compilação e diagnóstico de sanitizer. Testes
  (`src/agents/eval/verify.test.ts`, com executáveis falsos):
  - `verifier compiles the code with the warning and sanitizer flags`
  - `verifier given compiler warnings keeps them and still runs`
  - `verifier given a compile error reports it and runs nothing`
  - `verifier given a compiler over the time limit reports a compile error`
  - `verifier given a sanitizer report marks the sample RE with the diagnostic`
  - `verifier removes its temporary folder`
- **AC-2** — Quando existem `samples/<problema>/<k>.in|.out` na pasta da
  unidade, executa o binário contra cada sample, compara a saída (ignorando
  espaços finais por linha) e registra status (`PASS`/`WA`/`RE`/`TLE`), tempo e
  diff curto. Testes:
  - `src/agents/eval/verify.test.ts`: `verifier runs each sample and reports PASS,
    WA with a short diff and the time`, `verifier given a program over the time
    limit kills its process group and reports TLE`, `verifier given too much
    output caps it and never passes the sample`, `verifier given no samples only
    compiles`
  - `src/agents/eval/samples.test.ts`: `sample reader finds the samples of L8,
    letter and question layouts`, `sample reader ignores an input without
    output and orders by number`, `sample reader given no unit or no folder
    returns nothing`
  - propriedades (`src/agents/eval/samples.prop.test.ts`): `output comparison
    ignores trailing whitespace and blank lines at the end`, `output comparison
    reports a difference exactly when the trimmed lines differ`
- **AC-3** — `evaluateAttempt` inclui o relatório de verificação local no
  prompt (e as entradas dela no `input_sha256` do cache) e o `lubu eval` aceita
  `--no-verify` para pular compilação/execução quando desejado. Testes:
  - `src/agents/eval/evaluate.test.ts`: `evaluate puts the local report and its
    caveats in the prompt`, `evaluate reuses the cache without compiling even
    when times would differ`, `evaluate given new samples or another compiler
    misses the cache`, `evaluate without a verifier, on a dry run or for another
    language does not compile`
  - `src/cli/eval.test.ts`: `eval prints the local check and reads the samples of
    the unit`, `eval --no-verify skips the local check`, `eval without the
    sandbox warns and still evaluates`, `eval prints every kind of local report`
- **AC-4** — `src/cli/help.ts` atualizado com `--no-verify` e comportamento de
  verificação local. Teste (`src/cli/help.test.ts`): `help eval explains the
  local check and --no-verify`.
- **AC-5** — Compilação, execução e consulta da versão só acontecem dentro do
  `bwrap`; sem ele, nada roda, e a avaliação segue com um aviso claro. Testes:
  - `src/agents/eval/sandbox.test.ts`: `sandbox arguments isolate network, home
    and environment`, `sandbox passes only PATH to the sandbox process`
  - `src/agents/eval/verify.test.ts`: `verifier runs the version check, the
    compiler and the program only through the sandbox`, `verifier probe without
    the sandbox or the compiler says why`
  - `tests/eval.test.ts`: `lubu eval binary without bwrap warns and goes on to
    the agent`

## Out of scope

- Stress test com gerador + brute-force (`T07c`).
- Modo socrático interativo (`T07d`).
- Crédito de `pitfall` em `lubu skills` (`T07e`).

## Subtasks

- [x] Fechar spec (AC-n com testes) e ADR se necessário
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
- `src/cli/help.test.ts` (teste do help, política do plano)
- `src/cli/program.ts` (opção `--no-verify` e `ProgramDeps`, política do plano)
- `src/cli/main.ts` (só a ligação do verificador real, política do plano)
- `tests/eval.test.ts` (o `lubu eval` de verdade sem `bwrap`, política do plano)
- `AGENTS.md` (só o parágrafo do `lubu eval`, política do plano)
- `docs/decisions/ADR-T07b-1 Sandboxed local verification in lubu eval.md`
- `docs/tasks/T07b Verificação local no avaliador (compilador, sanitizers e samples).md`

## Log

- 2026-12-14: nota criada como `ready` após integração de `T07a` e `T18`.
- 2026-12-15: spec fechada e ADR-T07b-1 aceito. Branch a partir da
  `task/T07d-socratic-hints` (ainda em `review`), como manda o plano.
  `UNATTENDED CHOICE:` `detect_leaks=0` no ASan, porque memória não liberada é
  normal em contest e faria um AC virar `RE`.
  `UNATTENDED CHOICE:` o `g++ --version` também roda no sandbox, e o `bwrap` só
  recebe o `PATH` do meu ambiente.
