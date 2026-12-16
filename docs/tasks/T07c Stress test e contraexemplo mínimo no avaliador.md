---
id: T07c
title: Stress test e contraexemplo mínimo no avaliador
status: done
wave: 2
branch: task/T07c-eval-stress-test
depends_on: [T07b]
adrs: [ADR-T07c-1]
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

## Spec

Decisões em [[ADR-T07c-1 Stress test and counterexample in lubu eval]].

- **AC-1** — Schema zod para proposta de stress test (`generator_cpp`,
  `brute_cpp`, `max_tests`) ou contraexemplo direto, com `unique_output`; saída
  inválida é rejeitada e nada do enunciado é guardado. Testes:
  - `src/agents/eval/stress-schema.test.ts`: `stress proposal accepts programs or
    a direct counterexample and rejects anything else`, `statement check finds a
    long quote whatever its spacing and ignores short ones`
  - `src/agents/eval/stress.test.ts`: `stress given an answer that quotes the
    statement rejects it and stores none of it`, `stress given a failing agent
    stores only the kind of failure`
- **AC-2** — Executor local compila gerador e brute, roda até `N` casos com seed
  do `Rng` e tamanho crescente, com timeout por caso, e para no primeiro caso em
  que a solução diverge ou falha (`RE`/`TLE`). Testes:
  - `src/agents/eval/programs.test.ts`: `program bench compiles each source in its
    own folder through the sandbox`, `program bench passes arguments and input to
    the program`, `program bench given a source that does not compile says why`,
    `program bench removes its folders even when the work fails`
  - `src/agents/eval/stress-run.test.ts`: `stress loop given a wrong answer
    reports the case, the seed and the size`, `stress loop given a crash or a
    timeout of the solution reports RE or TLE`, `stress loop without a unique
    output ignores a different answer`, `stress loop given a broken generator or
    brute force rejects the proposal`, `stress loop given a brute force that
    disagrees with a sample rejects the proposal`, `stress loop stops at the total
    time limit`, `direct counterexample counts only when the solution fails on it`
  - propriedades (`src/agents/eval/stress-run.prop.test.ts`): `stress loop given
    the same seed runs the same cases`, `stress loop stops at the first failing
    case, the smallest size tried that fails`, `stress loop never runs more cases
    than asked nor than the cap`
- **AC-3** — Quando um contraexemplo real é comprovado, ele é incluído no
  relatório de `lubu eval --stress` (e gravado em `evaluation`) acompanhado de
  perguntas socráticas sem spoiler do conserto. Testes:
  - `src/agents/eval/stress.test.ts`: `stress with a proven counterexample stores
    it with the questions and the programs`, `stress without a counterexample
    stores a normal result and asks no questions`, `stress question prompt has the
    counterexample, forbids code and leaves the statement out`, `stress given
    questions with code keeps the counterexample and fails`, `stress given a
    rejected proposal records invalid output and no evaluation`, `stress given the
    same inputs answers from the cache, and force runs again`
  - `src/cli/eval.test.ts`: `eval --stress prints the counterexample, where it
    comes from and the questions`, `eval --stress without a counterexample says so
    and succeeds`, `eval --stress prints the counterexample even when the questions
    fail`, `eval --stress on a problem with several answers shows one valid output`
- **AC-4** — `src/cli/help.ts` atualizado com `--stress` e exemplos. Teste
  (`src/cli/help.test.ts`): `help eval explains --stress and its limits`.
- **AC-5** — O que pode falhar sem agente falha antes dele: veredicto,
  linguagem, sandbox, enunciado, compilação da solução e opções incompatíveis.
  Testes:
  - `src/agents/eval/stress.test.ts`: `stress fails before the agent when it cannot
    run`, `stress on a dry run builds the prompt and compiles nothing`
  - `src/cli/eval.test.ts`: `eval --stress rejects --hint and --no-verify`, `eval
    --stress --dry-run asks no agent and writes nothing`, `eval --stress without a
    compiler, a statement or a failed attempt stops before the agent`
  - `tests/eval.test.ts`: `lubu eval --stress binary without bwrap fails before the
    agent`

## Out of scope

- Modo socrático interativo multi-turn (`T07d`).
- Integração com `lubu skills` e `lubu plan` (`T07e`).
- Checker para problemas com várias respostas e redutor de casos.

## Subtasks

- [x] Fechar spec e ADR
- [x] Escrever testes falhando (sem compilação real pesada; fixtures/fakes determinísticos)
- [x] Implementar stress test em `src/agents/eval/` e flag `--stress` em `lubu eval`
- [x] Atualizar `src/cli/help.ts`
- [x] Passar `pnpm check` e `pnpm coverage`
- [x] Atualizar docs, Log e marcar `review`

## Files owned

- `src/agents/eval/**`
- `src/cli/eval.ts`
- `src/cli/eval.test.ts`
- `src/cli/help.ts`
- `src/cli/help.test.ts` (teste do help, política do plano)
- `src/cli/program.ts` (opção `--stress` e `ProgramDeps`, política do plano)
- `src/cli/main.ts` (só a ligação do compilador e do `Rng` reais, política do plano)
- `tests/eval.test.ts` (o `lubu eval --stress` de verdade sem `bwrap`, política do plano)
- `vitest.config.ts` (só subir limiar, política do plano)
- `AGENTS.md` (só o parágrafo do `lubu eval`, política do plano)
- `docs/decisions/ADR-T07c-1 Stress test and counterexample in lubu eval.md`
- `docs/tasks/T07c Stress test e contraexemplo mínimo no avaliador.md`

## Log

- 2026-12-14: nota criada como `todo` (depende de `T07b`).
- 2026-12-15: spec fechada e ADR-T07c-1 aceito. Branch a partir da
  `task/T07b-eval-local-verify` (ainda em `review`), como manda o plano.
  `UNATTENDED CHOICE:` a minha solução é compilada antes da primeira chamada,
  para não gastar o agente com código que não compila aqui.
  `UNATTENDED CHOICE:` tamanhos de 1 a 20, e o `raw_output` fica vazio quando a
  chamada falha, para o enunciado não ir parar no banco.
- 2026-12-15: testes vermelhos antes do código, pelo motivo certo (módulos e
  opção ausentes). O passo dos modelos saiu em dois commits, porque o primeiro
  deixou de fora os arquivos novos (só ele não passa no typecheck). Depois da
  implementação entrou, em commit próprio, um teste que a cobertura pediu
  (várias respostas com `RE`), que já nasceu verde, e um tipo nos matchers para
  o lint; nenhuma expectativa mudou.
- 2026-12-15: `verify.ts` (da `T07b`) passou a exportar a compilação e o
  julgamento de uma execução, reusados pelo stress test; o comportamento dele e
  os testes não mudaram.
- 2026-12-15: teste de fumaça do laço com `g++` 16.2.1 e `bwrap` reais, em
  programas inline (soma máxima de subvetor): solução certa, 500 casos em 21 s
  sem contraexemplo; erro com todos negativos, `WA` no tamanho 1; leitura fora
  do vetor, `RE` com o relatório do ASan; laço infinito, `TLE` no tamanho 3;
  brute force que discorda do sample ou não termina, proposta rejeitada. O
  agente real não foi chamado.
- 2026-12-15: gates: `pnpm check` verde (895 testes), `pnpm coverage` sem
  `ERROR:` e `pnpm test:fuzz` verde. O limiar de branches de `src/agents` subiu
  de 87 para 89.
- Para o dono conferir à mão: `lubu eval --stress` em um `WA` real com cada
  agente; ver se o contraexemplo está certo (a entrada respeita o enunciado e a
  resposta esperada é a correta) e se as perguntas não entregam o conserto.
- 2026-12-16: integrada na `main` com `git merge --no-ff` e marcada como `done`.
