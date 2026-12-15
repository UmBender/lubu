---
id: T07a
title: Avaliador estático de tentativas e runner do Claude
status: done
wave: 0
branch: task/T07a-static-evaluator
depends_on: [T03, T08, T17]
adrs: [ADR-T07a-1]
feature:
tutorial:
tags: [task]
---

# T07a Avaliador estático de tentativas e runner do Claude

## Goal

Construir a primeira fatia do avaliador de soluções (`lubu eval`):
1. Adicionar `claudeRunner` (`claude -p`) ao lado de `agyRunner` para suportar
   Claude Opus High diretamente pelo CLI `claude` (independente da cota do
   `agy`).
2. Avaliar estaticamente uma tentativa salva no banco (com seu código e
   `writeup.md` opcional), identificando complexidade, armadilhas (`pitfall`)
   da taxonomia, brechas lógicas no `writeup.md` e **perguntas socráticas**
   (sem entregar código pronto), gravando em `evaluation` + `agent_run` com
   cache.

## Spec

Decisão: [[ADR-T07a-1 Static attempt evaluator with socratic feedback and claude runner]].

- **AC-1** — `claudeRunner` executa o binário configurado com `-p`, `--model`,
  `--effort`, `--output-format json`, `--json-schema`, `--tools ""` e
  `--no-session-persistence`, interpreta o envelope JSON do Claude Code
  (`structured_output` ou `result`, `is_error`, `usage`), detecta erro de cota
  e valida a saída contra o schema zod.
  *Test:* `src/agents/runner.test.ts` ›
  "claude runner passes model, effort and json schema and validates structured output";
  `src/agents/runner.test.ts` ›
  "claude runner reports quota, error envelopes and invalid schema outputs".
- **AC-2** — `validateEval` aceita apenas armadilhas (`pitfall`) que existam na
  dimensão `pitfall` da taxonomia e rejeita nós inexistentes ou de outra
  dimensão (`subject`/`idea`).
  *Test:* `src/agents/eval/validate.test.ts` ›
  "eval validator accepts taxonomy pitfalls and rejects unknown or non-pitfall nodes";
  `src/agents/eval/validate.prop.test.ts` ›
  "eval validator rejects any pitfall id outside the taxonomy pitfall dimension".
- **AC-3** — `evaluateAttempt` monta o prompt (incluindo código, tentativas
  anteriores do mesmo problema e `writeup.md` quando fornecido, com regra
  socrática explícita de não entregar código pronto), valida a resposta, grava
  em `agent_run` e `evaluation`, e reutiliza o cache na segunda execução (salvo
  com `--force` ou `--dry-run`).
  *Test:* `src/agents/eval/evaluate.test.ts` ›
  "evaluate records evaluation in sqlite and reuses cache on second run";
  `src/agents/eval/evaluate.test.ts` ›
  "evaluate includes writeup review and respects dry-run and force".
- **AC-4** — `config.yaml` aceita `agents.eval` (`{ agent, model, effort }`),
  e `lubu eval <target> [--writeup <file>] [--agent agy|claude] [--model <id>]
  [--effort low|medium|high] [--dry-run] [--force]` resolve `<target>` por
  `attempt_id`, `problem_id` ou caminho de arquivo, seleciona o runner certo
  (`agy` ou `claude`) e renderiza o relatório no terminal.
  *Test:* `src/store/config.test.ts` ›
  "user config parses agents.eval with agent, model and effort";
  `src/cli/eval.test.ts` ›
  "eval command evaluates by problem id, attempt id and path using selected agent";
  `src/cli/eval.test.ts` ›
  "eval command fails cleanly on unknown target or invalid agent options".

## Out of scope

- Compilação local com sanitizers e execução nos `samples/` (`T07b`).
- Stress test / contraexemplo mínimo (`T07c`).
- Modo socrático interativo multi-turn (`T07d`).
- Crédito de `pitfall` em `lubu skills` e `lubu plan` (`T07e`).

## Subtasks

- [x] Escrever spec e ADR-T07a-1
- [x] Escrever testes falhando para AC-1..AC-4
- [x] Adicionar schemas, assinaturas e tipos (`claudeRunner`, `src/agents/eval/`, `src/cli/eval.ts`, `config.ts`)
- [x] Implementar `claudeRunner`, `src/agents/eval/`, `src/cli/eval.ts`, `program.ts` e `main.ts`
- [x] Passar `pnpm check` e `pnpm coverage`
- [x] Atualizar docs, Log e marcar `review`

## Files owned

- `src/agents/runner.ts`
- `src/agents/runner.test.ts`
- `src/agents/eval/**`
- `src/store/config.ts`
- `src/store/config.test.ts`
- `src/cli/eval.ts`
- `src/cli/eval.test.ts`
- `src/cli/program.ts`
- `src/cli/main.ts`
- `docs/tasks/T07a Avaliador estático de tentativas e runner do Claude.md`
- `docs/decisions/ADR-T07a-1 Static attempt evaluator with socratic feedback and claude runner.md`

## Log

- 2026-12-14: branch `task/T07a-static-evaluator` criada e spec/ADR escritos (`45bc499`).
- 2026-12-14: testes vermelhos commitados para AC-1..AC-4 (`1784b52`; ajuste de iteração do mapa `TAXONOMY.nodes` em `15eb181`).
- 2026-12-14: schemas zod (`EvalAnswerSchema`), `claudeRunner` stub e `agents.eval` no config adicionados (`b4b378c`).
- 2026-12-14: implementação de `claudeRunner`, `src/agents/eval/`, `src/cli/eval.ts`, `program.ts` e `main.ts` (`5b79e32`).
- 2026-12-14: `refactor(T07a)` (`cd2bdb0`) — narrowing limpo (`"error" in outcome`) e cobertura de 100% em `src/cli/**`.
- 2026-12-14: `pnpm check` (120 arquivos, 807 testes, `tsc`, `eslint --max-warnings 0`, `prettier`, `build`) e `pnpm coverage` verdes. Status alterado para `review` e `ADR-T07a-1` para `accepted`.
- 2026-12-14: help de `eval` e `listen` adicionado em `src/cli/help.ts`, teste automático de cobertura de help para todos os comandos do CLI adicionado em `src/cli/help.test.ts` e regra adicionada na Definition of Done do `AGENTS.md` (`c8be41e`).
- 2026-12-14: integrada na `main` com `git merge --no-ff` e marcada como `done`.
