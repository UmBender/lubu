---
id: T10
title: Plano e recomendações
status: in-progress
wave: 0
branch: task/T10-study-plan
depends_on: [T09]
adrs: [ADR-T03-2, ADR-T09-1, ADR-T10-1]
feature:
tutorial:
tags: [task]
---

# T10 Plano e recomendações

## Goal

Existe o comando `lubu plan`. Ele monta um plano de estudos determinístico a
partir do modelo de habilidade (T09): **upsolve** dos contests, **tópicos
fracos**, **revisão espaçada** e **problemas novos**. Cada item vem com a
justificativa ("por quê este, agora") e fica em `plan_item`. O item é
marcado como feito sozinho quando aparece um AC no problema (pelo
`sync judges` ou pelo comp). O plano se ajusta quando o modelo muda.

## Decisões do dono (2026-11-27)

Registradas em [[ADR-T10-1 Deterministic study plan and recommendation rules]]:

1. **Tamanho e mistura:** plano padrão de **10 itens** (4 upsolve, 3 tópico
   fraco, 2 revisão, 1 problema novo), configurável em `config.yaml` como
   `plan: {size, mix, contestOffset}`.
2. **Dificuldade:** upsolve usa a **estimativa de contest = estimativa global
   de prática − Δ**, com **Δ = 120** fixo em config (`plan.contestOffset`);
   os demais tipos usam a estimativa de prática.
3. **Upsolve:** problemas com rating de contests do CF com participação
   (`live` ou `virtual`), nunca resolvidos, com `rating ≤ estimativa de
   contest + 300`. Ordem: **contest mais recente primeiro, depois letra do
   problema**.
4. **Tópico fraco:** nó (`subject`) com ≥ 10 problemas cuja estimativa fica
   ≥ 1 incerteza abaixo do pai (ou da global, para uma área); os mais fracos
   primeiro (3 na mistura padrão). Para cada um, 1 problema não tentado perto
   de `estimativa_nó + 100` com as regras da T09 (contest mais recente, cada
   problema uma vez). **CF primeiro; fallback CSES** (seção que mapeia para o
   nó, usando o rating CSES da T09) só quando não há problema do CF na faixa.
5. **Revisão:** opção (a) — refazer problemas resolvidos com falha antes do
   AC ou com rating acima da estimativa de prática, nos intervalos de **7,
   21, 60 e 180 dias** depois do AC. A opção (b) aguarda a T12.
6. **Ciclo de vida:** `lubu plan` reconcilia conclusões e mostra os itens
   `pending`; `--new` expira os pendentes (`expired`) e grava um plano novo;
   `--skip <id>` marca `skipped`; sem agenda diária. Conclusão: o primeiro AC
   depois de `created_at` marca `done` com `completed_by_attempt_id`.
7. **Problemas do catálogo:** um problema sugerido do catálogo ganha linha em
   `problem` (`metadata_source = 'codeforces'` ou `'cses'`) quando o item é
   criado, sem migração de banco.

Escolhas complementares (padrões do plano de batch):

- **Problema novo:** 1 problema do CF não tentado próximo de `estimativa
  global de prática + 100`, contest mais recente primeiro, fora do plano,
  preferindo um nó não coberto pelos itens de tópico fraco.
- **Sobra de vagas:** quando falta candidato de um tipo, a vaga passa para o
  próximo tipo na ordem `upsolve → weak-topic → review → new-problem` (com
  uma segunda passagem circular se ainda faltarem itens até `size`).
- **Desempate estável:** `problem_id` crescente. `generator_version = 1`.
- **Flags extras:** `--dry-run` imprime o plano sem gravar; `--report` mostra
  a contagem de candidatos por tipo.
- **Fora do plano:** problemas de `gempro`, `local:` e sem dificuldade (T13).

## Spec

### Números de partida (banco de desenvolvimento, 2026-11-27)

- 282 problemas perdidos em contests do CF (75 até 1900, 130 até 2200).
- 19 problemas tentados (WA/TLE/MLE/RE) e nunca resolvidos.
- 1 046 problemas resolvidos sem nenhum AC nos últimos 6 meses.
- A T09 dá estimativas para 183 nós; 42 têm sugestões do CF.

### Módulos

- `src/plan/types.ts` — constantes, tipos de candidatos, configuração e
  `resolvePlanSettings`.
- `src/plan/candidates.ts` — funções puras para candidatos de upsolve, tópico
  fraco (CF com fallback CSES), revisão espaçada e problema novo.
- `src/plan/reason.ts` — justificativa curta, determinística e com números do
  modelo para cada tipo de item.
- `src/plan/select.ts` — mistura configurável, repasse de vagas, preferência
  de tópico novo e unicidade de problemas.
- `src/plan/store.ts` — reconciliação de conclusões (`done` +
  `completed_by_attempt_id`), listagem de pendentes, `--skip`, criação de
  linhas em `problem` a partir do catálogo e gravação/expiração em transação.
- `src/plan/plan.ts` — orquestração sobre o banco + `computeSkills(..., {
  dryRun: true })`.
- `src/plan/render.ts` — formatação CLI de planos pendentes, gerados,
  `--dry-run` e `--report`.
- `src/skills/recommend.ts` — helpers compartilhados (`compareCatalogEntries`,
  `pickCatalogEntry`, `csesProblemUrl`).
- `src/store/config.ts` — bloco opcional `plan: { size, mix, contestOffset }`
  em `config.yaml`.
- `src/cli/program.ts` — subcomando `lubu plan [--new] [--skip <id>]
  [--dry-run] [--report]`.

### Critérios de aceitação

- **AC-1** — Candidatos de upsolve: só problemas com rating de contests do CF
  com participação (`live`/`virtual`), nunca resolvidos, até `estimativa de
  contest + 300`, ordenados por participação mais recente e letra.
  - Testes: `src/plan/candidates.test.ts` (*upsolve candidates include only
    rated unsolved problems of participated CF contests up to contest
    estimate + 300*, *upsolve candidates order by newest participation first
    then problem letter*, *upsolve candidates exclude practice participations
    and solved problems*).
- **AC-2** — Tópicos fracos: nós `subject` com ≥ 10 problemas e ≥ 1 incerteza
  abaixo do pai (ou global), mais fracos primeiro, com 1 problema não tentado
  perto de `estimativa + 100` (CF primeiro pelas regras da T09; fallback CSES
  só sem CF na faixa; sem repetir problema).
  - Testes: `src/plan/candidates.test.ts` (*weak topic candidates require at
    least 10 problems and 1 uncertainty below parent or global*, *weak topic
    candidates pick unattempted CF problem near estimate + 100 using newest
    contest first*, *weak topic candidates fall back to CSES only when no CF
    problem is in range*, *weak topic candidates never reuse the same problem
    across two weak nodes*).
- **AC-3** — Revisão espaçada: problemas resolvidos com falha antes do AC ou
  rating acima da estimativa de prática, nos intervalos de 7, 21, 60 e 180
  dias após cada AC, sem `gempro`/`local:`/sem dificuldade.
  - Testes: `src/plan/candidates.test.ts` (*review candidates include solved
    problems with failure before AC or rated above practice estimate*,
    *review candidates follow 7 21 60 and 180 day intervals after each AC and
    graduate after 180d*, *review candidates exclude gempro local and unrated
    problems*).
- **AC-4** — Mistura configurável (`size`, `mix`), repasse de vagas para o
  tipo seguinte, preferência de `new-problem` por nó fora dos tópicos fracos
  e unicidade de problemas.
  - Testes: `src/plan/select.test.ts`, `src/plan/select.prop.test.ts`,
    `src/store/config.test.ts`.
- **AC-5** — Toda linha tem `reason` não vazio, determinístico e com os
  números do modelo.
  - Testes: `src/plan/reason.test.ts`, `src/plan/reason.prop.test.ts`.
- **AC-6** — `--new` expira pendentes, cria linhas em `problem` para
  problemas do catálogo e grava o novo plano; o primeiro AC depois de
  `created_at` marca `done` com `completed_by_attempt_id`; `--skip <id>`
  marca `skipped`.
  - Testes: `src/plan/store.test.ts`.
- **AC-7** — Determinismo: o mesmo banco e o mesmo relógio geram o mesmo
  plano; `--dry-run` não altera o banco.
  - Testes: `src/plan/plan.test.ts`, `src/plan/plan.prop.test.ts`.
- **AC-8** — `lubu plan` liga tudo no CLI e no binário; execução real na
  cópia `.lubu/t10` registrada no *Log* para conferência do dono.
  - Testes: `src/cli/program.test.ts`, `tests/plan.test.ts`.

## Out of scope

- Agente escrevendo justificativas ou escolhendo problemas: a T10 é
  determinística.
- Agenda diária e lembretes.
- Recalibração automática de Δ (proposta de calibração).
- Dificuldade de `gempro` e `local:` (T13); até lá eles não entram no plano.
- "Reler e lembrar a ideia" (depende da T12).

## Files owned

- `src/plan/**` (o `src/plan/index.ts` vazio da fundação sai)
- `src/skills/recommend.ts`, `src/skills/recommend.test.ts`
- `src/store/config.ts`, `src/store/config.test.ts`
- `src/cli/program.ts`, `src/cli/program.test.ts`
- `tests/plan.test.ts`
- `vitest.config.ts` (limiar de `src/plan/**`)
- `AGENTS.md` (o comando `lubu plan`)
- `docs/decisions/ADR-T10-1 Deterministic study plan and recommendation rules.md`
- `docs/tasks/T10 Plano e recomendações.md`

## Subtasks (one commit each)

- [ ] spec — `docs(T10): specify study plan acceptance criteria`
- [ ] tests — `test(T10): add failing tests for the study plan`
- [ ] models — `feat(T10): add plan types and signatures`
- [ ] behaviour — `feat(T10): implement lubu plan`
- [ ] quality — `chore(T10): pass lint, format and coverage ratchet`
- [ ] docs — `docs(T10): record study plan log`

## Notas para o batch

- **Tamanho:** M. O grosso é a seleção e a marcação de feitos.
- **Bloquear se:** uma decisão contradisser o modelo de dados exigindo
  migração ou se uma dependência nova for necessária.
- **Fatia menor aceitável:** só upsolve e tópicos fracos (AC-1, AC-2,
  AC-4 a AC-8).

## Log

- 2026-11-27 — Rascunho escrito durante a revisão da T09, com as
  perguntas para o dono e as recomendações.
- 2026-11-27 — Spec fechada com as decisões do dono e registrada em
  [[ADR-T10-1 Deterministic study plan and recommendation rules]].
