---
id: T29
title: Tempos do contest no avaliador
status: todo
wave: 0
branch: task/T29-contest-timing-in-eval
depends_on: [T07a, T10]
adrs: []
feature: ""
tutorial: ""
tags: [task]
---

# T29 Tempos do contest no avaliador

## Goal

Fazer o `lubu eval` enxergar o tempo gasto na tentativa dentro de um contest (intervalo desde o início do contest ou do AC anterior na mesma participação, mais a comparação com o p75 pessoal do `src/plan/slow.ts` quando houver pares suficientes), exibindo esse contexto na saída e incluindo-o no prompt do agente para que o feedback leve em conta demoras anômalas mesmo em ACs de primeira (como `atcoder:abc489_c`, 48 min).

## Spec

Acceptance criteria. Each one names the test(s) that prove it.

- **AC-1** — Quando a tentativa avaliada pertence a uma participação `live` ou `virtual` com horário exato, o contexto do `lubu eval` inclui os minutos desde o AC anterior (ou início da participação, se for o primeiro AC) e, quando o `slowSolves` do `src/plan/slow.ts` produzir um limiar para o problema, a comparação com o p75 pessoal. *Test:* `src/agents/eval/input.test.ts` › "eval context includes contest solve time and slow-solve threshold when available"
- **AC-2** — Tentativas fora de contest (`practice`) ou sem horário exato não recebem bloco de tempo no prompt e não quebram o `lubu eval`. *Test:* `src/agents/eval/input.test.ts` › "eval context omits contest timing for practice attempts or inexact timestamps"
- **AC-3** — A saída do `lubu eval` (e o `--dry-run`) mostra uma linha curta de tempo quando disponível (ex.: `time: 48 min (from previous AC)` ou `slow: 48 min, own p75 … min`). *Test:* `src/agents/eval/evaluate.test.ts` › "evaluate prints contest timing context when present"
- **AC-4** — Mudar o tempo calculado de uma tentativa invalida a chave de cache da avaliação (ou o campo faz parte do input que entra no hash do prompt). *Test:* `src/agents/eval/evaluate.test.ts` › "evaluate cache key includes contest timing context"

## Out of scope

- Benchmark de tempos de outros competidores por faixa de rating (separado em [[T30 Benchmark de pares nos contests]]).
- Criar um comando separado `lubu eval contest <id>` para avaliar todas as questões de uma vez (pode virar uma task própria depois).
- Alterar a fórmula de `slowSolves` em `src/plan/slow.ts`.

## Files owned

- `src/agents/eval/input.ts`
- `src/agents/eval/input.test.ts`
- `src/agents/eval/prompt.ts`
- `src/agents/eval/evaluate.ts`
- `src/agents/eval/evaluate.test.ts`
- `src/plan/slow.ts` (somente leitura/reúso)

## Subtasks (one commit each)

- [ ] spec — `docs(T29): spec contest timing context in lubu eval`
- [ ] tests — `test(T29): add failing tests for contest timing in eval`
- [ ] models — `feat(T29): compute contest timing context for eval input`
- [ ] behaviour — `feat(T29): pass contest timing to prompt and output`
- [ ] quality — `chore(T29): run typecheck, lint and full test suite`
- [ ] docs — `docs(T29): document contest timing in AGENTS.md`

## Notas para o batch

- **Tamanho:** S — reaproveita o cálculo de `src/plan/slow.ts` e só pluga o resumo no input/prompt/saída do `lubu eval`.
- **Bloquear se:** nenhuma dependência externa; só verificar se o `slowSolves` precisa expor o limiar p75 também para tempos abaixo do corte ou apenas marcar `slow`.
- **Fatia menor aceitável:** incluir o intervalo em minutos desde o AC anterior/início no prompt e na saída do `lubu eval`, mesmo sem o p75 quando não houver pares suficientes.

## Log

Motivação: avaliação do `atcoder:abc489` (2026-12-20), onde `abc489_c` levou 48 min e passou de primeira (AC); o `lubu eval` não informou o tempo ao agente apesar de o `writeup.md` explicar a demora.
