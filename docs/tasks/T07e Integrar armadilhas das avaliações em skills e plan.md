---
id: T07e
title: Integrar armadilhas das avaliações em skills e plan
status: in-progress
wave: 2
branch: task/T07e-pitfalls-in-skills-plan
depends_on: [T07a, T09, T10]
adrs: [ADR-T07e-1]
feature:
tutorial:
tags: [task]
---

# T07e Integrar armadilhas das avaliações em skills e plan

## Goal

Fechar o ciclo previsto no [[ADR-T09-1 Skill model on the Codeforces rating scale]]:
usar os `pitfall` gravados na tabela `evaluation` (`T07a`) para contabilizar
armadilhas recorrentes em `lubu skills --dimension pitfall` e destacar alertas
de armadilhas no `lubu plan`.

## Spec

Decisões em [[ADR-T07e-1 Recurring pitfalls from evaluations]]: frequência
ponderada pela recência, calculada na hora, sem `skill_estimate` e sem migração.

- **AC-1** — `src/skills/pitfalls.ts` lê os `pitfalls` de `evaluation`
  (`schema_id = 'attempt-eval'`) e calcula, por nó `pit-*` da taxonomia,
  contagem bruta, pontuação com meia-vida de 6 meses (data da tentativa) e
  última data; só a avaliação mais nova de cada tentativa, no máximo uma
  contagem por tentativa e armadilha, nós desconhecidos ignorados, linhas que
  não leem contadas como `skipped`. Testes (`src/skills/pitfalls.test.ts`):
  - `parsePitfallNodes given an evaluation result extracts unique node ids`
  - `parsePitfallNodes given malformed or foreign json returns null`
  - `scorePitfalls weights each attempt by recency and counts it once per pitfall`
  - `scorePitfalls ignores nodes outside the taxonomy or the pitfall dimension`
  - `scorePitfalls halves an undated attempt and orders by score then id`
  - `computePitfalls uses only the newest evaluation of each attempt`
  - `computePitfalls skips and counts rows that do not parse`
  - `computePitfalls reads evaluations of any schema version and ignores other schemas`
  - `computePitfalls on an empty database returns no pitfalls`
- **AC-2** — `lubu skills --dimension pitfall` imprime só a lista de armadilhas
  (sem rating global, sem snapshot, sem escrita; `--min-evidence` pela contagem
  bruta) e diz como obter dados quando está vazia. Testes:
  - `src/skills/pitfalls.test.ts`: `renderPitfalls lists count, score and last date`,
    `renderPitfalls filters by minimum evidence`,
    `renderPitfalls on no data says to run lubu eval`,
    `renderPitfalls mentions skipped evaluations`
  - `src/cli/program.test.ts`: `skills given the pitfall dimension prints recurring pitfalls and saves no snapshot`,
    `skills given a bad dimension or minimum evidence exits non-zero`
- **AC-3** — `lubu plan` acrescenta uma linha final `recurring pitfalls: …` com
  até 3 armadilhas de contagem bruta ≥ 2; sem elas, saída idêntica à atual.
  Testes:
  - `src/skills/pitfalls.test.ts`: `recurringPitfalls keeps at most three pitfalls with at least two occurrences`
  - `src/plan/render.test.ts`: `renderPendingPlan with recurring pitfalls appends the footer`,
    `renderGeneratedPlan with recurring pitfalls appends the footer`,
    `renderPendingPlan without pitfalls is unchanged`
  - `src/cli/program.test.ts`: `plan command shows recurring pitfalls from evaluations in every listing`
- **AC-4** — Propriedades e ajuda. Testes:
  - `src/skills/pitfalls.prop.test.ts`: uma ocorrência a mais nunca baixa a
    pontuação; a ordem de entrada não importa; uma data mais antiga nunca sobe
    a pontuação; o resultado é determinístico
  - `src/cli/help.test.ts` (já exige exemplos para todo comando) e o guia
    `study` com o exemplo `lubu skills --dimension pitfall`

## Out of scope

- Alterar o cálculo atual de `subject` e `idea` em `lubu skills`.

## Subtasks

- [x] Fechar spec e ADR (ADR-T07e-1: sem `skill_estimate`)
- [ ] Escrever testes unitários e de propriedade falhando
- [ ] Implementar leitura de `evaluation` em `src/skills/` e `src/plan/`
- [ ] Atualizar `src/cli/help.ts`
- [ ] Passar `pnpm check` e `pnpm coverage`
- [ ] Atualizar docs, Log e marcar `review`

## Files owned

- `src/skills/**`
- `src/plan/**`
- `src/cli/help.ts`
- `src/cli/program.ts` (ampliado pelo plano do batch: só a ligação do
  `--dimension pitfall` e do rodapé do plano)
- `src/cli/program.test.ts` (ampliado: testes do CLI)
- `docs/decisions/ADR-T07e-1 Recurring pitfalls from evaluations.md`
- `docs/tasks/T07e Integrar armadilhas das avaliações em skills e plan.md`

## Log

- 2026-12-14: nota criada como `ready` após integração de `T07a`, `T09` e `T10`.
