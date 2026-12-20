---
id: T12g
title: Causas manuais nas armadilhas recorrentes
status: done
wave: 3
branch: task/T12g-causes-in-pitfalls
depends_on: [T12a]
adrs: [ADR-T12g-1]
feature:
tutorial:
tags: [task]
---

# T12g Causas manuais nas armadilhas recorrentes

## Goal

As armadilhas que eu registrar no debrief contam em
`lubu skills --dimension pitfall` e no rodapé do `lubu plan`, junto com as do
`lubu eval`.

Base: [[ADR-T07e-1 Recurring pitfalls from evaluations]] e [[ADR-T03-3 Several labels per problem]], emendados pelo [[ADR-T12g-1 Manual causes in recurring pitfalls]].

## Spec

Testes em `src/skills/pitfalls.test.ts` (P), `src/skills/pitfalls.prop.test.ts`
(R), `src/cli/program.test.ts` (C) e `src/cli/help.test.ts` (H).

- **AC-1** — Por tentativa vale a fonte mais forte: a causa `failure` mais
  nova substitui as armadilhas da avaliação. Um nó `pit-*` conta uma vez;
  `misread`, `wrong-idea` e `implementation` dizem que não foi armadilha e não
  contam nada; `unknown` deixa valer a avaliação. A data e o peso são os da
  tentativa, e uma tentativa com causa conta mesmo sem avaliação.
  - P: `applyCauses given a pitfall cause replaces the evaluation pitfalls`
  - P: `applyCauses given a not-a-pitfall code drops the attempt`
  - P: `applyCauses given an unknown cause keeps the evaluation`
  - P: `computePitfalls lets the newest failure cause replace the evaluation`
  - P: `computePitfalls counts a cause on an attempt without evaluation at the attempt date`
  - C: `skills and plan count manual causes with the evaluations`
- **AC-2** — Linhas `fix` não contam. Um nó que saiu da taxonomia é ignorado
  (a causa que o aponta continua substituindo a avaliação).
  - P: `computePitfalls ignores fix causes`
  - P: `computePitfalls ignores a cause node that left the taxonomy`
- **AC-3** — A lista mostra quantas tentativas vieram de causa manual e
  quantas de avaliação, e a mensagem de lista vazia cita também o
  `lubu review`. A ajuda cita as duas fontes.
  - P: `scorePitfalls counts the attempts that came from a manual cause`
  - P: `renderPitfalls splits manual and eval attempts when any line has a manual cause`
  - P: `renderPitfalls on no data also points to lubu review`
  - C: `skills and plan count manual causes with the evaluations`
  - H: `help skills, plan and study say that causes from lubu review count too`
- **AC-4** — Sem causas registradas, pontuação, ordem e texto são iguais aos
  de hoje.
  - R: `applyCauses without causes leaves every score as before`
  - P: os testes do T07e, sem mudança (`scorePitfalls …`,
    `computePitfalls …`, `renderPitfalls lists count, score and last date`)
  - C: os testes do T07e, sem mudança (`skills given the pitfall dimension …`,
    `plan command shows recurring pitfalls …`)
- **AC-5** — Propriedades: cada tentativa conta no máximo uma vez por
  armadilha; a ordem de entrada não importa.
  - R: `applyCauses counts each attempt at most once per pitfall`
  - R: `applyCauses does not depend on the order of evaluations or causes`

## Out of scope

- Mudar as estimativas de `subject` e `idea`.
- Mostrar as causas fixas em `lubu skills`.

## Files owned

- `src/skills/pitfalls.ts` e testes
- `src/cli/program.test.ts`, `src/cli/help.ts`
- `src/cli/help.test.ts` (ampliação permitida pelo plano do batch: o teste da
  ajuda do AC-3)
- `AGENTS.md` (só o parágrafo do `lubu skills`)
- `docs/tasks/T12g Causas manuais nas armadilhas recorrentes.md` e os ADRs `ADR-T12g-*`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** S/M.
- **Bloquear se:** `subject` ou `idea` tiverem de mudar.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
- 2026-12-19: spec detalhado; ADR-T12g-1 escrito (emenda o ADR-T07e-1).
- 2026-12-19: UNATTENDED CHOICE: a lista só separa `manual` e `eval` quando
  alguma armadilha dela veio de causa manual (sem causas, a saída não muda); a
  separação é por linha, não no cabeçalho.
- 2026-12-19: UNATTENDED CHOICE: a causa cujo nó saiu da taxonomia continua
  substituindo a avaliação (manual vence), e o nó é ignorado.
- 2026-12-19: implementado em `src/skills/pitfalls.ts` (`applyCauses` e as
  causas lidas com `currentCauses`); `src/plan/**`, `program.ts`, `subject` e
  `idea` não mudaram, e nenhuma expectativa de teste existente mudou.
- 2026-12-19: no commit de testes, `computePitfalls ignores fix causes` já
  passava (é uma guarda); os outros 16 novos falhavam. No passo de qualidade
  entrou mais um caso, `computePitfalls halves a cause on an undated attempt`,
  que cobre o único ramo novo sem teste.
- 2026-12-19: gates: `pnpm check` verde (1147 testes), `pnpm coverage` verde
  (limiares mantidos; `src/skills` com 89,54% de ramos) e `pnpm test:fuzz`
  verde.
- 2026-12-19: para conferir no review: (1) a lista vazia e a ajuda citam o
  `lubu review`, que só passa a existir com T12b/T12c; (2) o parágrafo do
  `lubu plan` no `AGENTS.md` ainda diz "tentativas avaliadas" (fora dos
  *Files owned*; o do `lubu skills` já diz que o rodapé usa as causas); (3) a
  ajuda da opção `--min-evidence` em `program.ts` ainda diz "evaluated
  attempts" (fora dos *Files owned*).
- 2026-12-20 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
