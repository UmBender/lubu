---
id: T07e
title: Integrar armadilhas das avaliações em skills e plan
status: ready
wave: 2
branch: task/T07e-pitfalls-in-skills-plan
depends_on: [T07a, T09, T10]
adrs: []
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

## Spec (rascunho — detalhar AC-n com nomes de testes antes de codar)

- **AC-1** — `src/skills/` lê os `pitfall` de `evaluation` (`schema_id = 'attempt-eval'`)
  associados às tentativas e calcula frequência/recência (meia-vida de 6 meses)
  por nó `pit-*` da taxonomia.
- **AC-2** — `lubu skills --dimension pitfall` exibe as armadilhas com evidência
  (sem misturar com a escala de rating de `subject`/`idea`, ou conforme ADR
  próprio da task).
- **AC-3** — `lubu plan` destaca as armadilhas recorrentes mais recentes no
  cabeçalho/rodapé do plano ou nos motivos dos itens.
- **AC-4** — Testes de propriedade garantindo monotonicidade e determinismo, e
  `src/cli/help.ts` atualizado.

## Out of scope

- Alterar o cálculo atual de `subject` e `idea` em `lubu skills`.

## Subtasks

- [ ] Fechar spec e ADR (como pontuar `pitfall` em `skill_estimate`)
- [ ] Escrever testes unitários e de propriedade falhando
- [ ] Implementar leitura de `evaluation` em `src/skills/` e `src/plan/`
- [ ] Atualizar `src/cli/help.ts`
- [ ] Passar `pnpm check` e `pnpm coverage`
- [ ] Atualizar docs, Log e marcar `review`

## Files owned

- `src/skills/**`
- `src/plan/**`
- `src/cli/help.ts`
- `docs/tasks/T07e Integrar armadilhas das avaliações em skills e plan.md`

## Log

- 2026-12-14: nota criada como `ready` após integração de `T07a`, `T09` e `T10`.
