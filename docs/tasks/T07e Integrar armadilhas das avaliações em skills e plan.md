---
id: T07e
title: Integrar armadilhas das avaliações em skills e plan
status: done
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
- [x] Escrever testes unitários e de propriedade falhando
- [x] Implementar leitura de `evaluation` em `src/skills/` e `src/plan/`
- [x] Atualizar `src/cli/help.ts`
- [x] Passar `pnpm check` e `pnpm coverage`
- [x] Atualizar docs, Log e marcar `review`

## Files owned

- `src/skills/**`
- `src/plan/**`
- `src/cli/help.ts`
- `src/cli/program.ts` (ampliado pelo plano do batch: só a ligação do
  `--dimension pitfall` e do rodapé do plano)
- `src/cli/program.test.ts` e `src/cli/help.test.ts` (ampliados: testes do
  CLI e da ajuda)
- `vitest.config.ts` (só o limiar de ramos de `src/skills/**`, 88 → 89)
- `AGENTS.md` (só os parágrafos de `lubu skills` e `lubu plan`)
- `docs/decisions/ADR-T07e-1 Recurring pitfalls from evaluations.md`
- `docs/tasks/T07e Integrar armadilhas das avaliações em skills e plan.md`

## Log

- 2026-12-14: nota criada como `ready` após integração de `T07a`, `T09` e `T10`.
- 2026-12-15 (batch): implementada em `task/T07e-pitfalls-in-skills-plan`.
  - `src/skills/pitfalls.ts`: `parsePitfallNodes`, `scorePitfalls`,
    `recurringPitfalls`, `computePitfalls`, `renderPitfalls`. Sem migração e
    sem escrita em `skill_estimate` (ADR-T07e-1). `subject`/`idea` intactos.
  - `lubu skills --dimension pitfall` imprime só a lista; `lubu plan` ganhou
    a linha final `recurring pitfalls` (até 3, contagem ≥ 2) em `--dry-run`,
    `--new` e na listagem de pendentes; sem armadilhas a saída é idêntica.
  - Passo `models`: só tipos e assinaturas em `src/skills/pitfalls.ts` e
    os campos `pitfalls?` dos renderizadores do plano.
  - Correção de teste, em commit próprio antes do comportamento: a tabela
    `evaluation` rejeita `result_json` que não é JSON válido (`CHECK
    json_valid`), então o caso "linha ilegível" do teste de `computePitfalls`
    passou a gravar um JSON válido sem o campo `pitfalls`. Caso, contagens
    e asserções iguais.
  - `src/cli/program.test.ts`: o caso de dimensão inválida usava
    `--dimension pitfall`, que agora é válida; passou a usar `--dimension
    bogus`. A asserção (sai com código ≠ 0) é a mesma.
  - `pnpm check` verde (836 testes); `pnpm coverage` verde, `src/cli/**`
    em 100%; limiar de ramos de `src/skills/**` subiu de 88 para 89.
  - Não rodei `pnpm test:fuzz` (comando fora da lista permitida do batch);
    os testes de propriedade rodam com a seed fixa em `check`/`coverage`.
  - `UNATTENDED CHOICE:` o rodapé do plano fica entre os itens e a linha de
    `candidates:`/`dry run`; uma avaliação mais nova ilegível de uma tentativa
    conta como `skipped` e a tentativa não cai para uma avaliação mais velha.
  - Para o dono conferir à mão: `lubu skills --dimension pitfall` e
    `lubu plan` no banco real depois de alguns `lubu eval`.
- 2026-12-16: integrada na `main` com `git merge --no-ff` e marcada como `done`.
