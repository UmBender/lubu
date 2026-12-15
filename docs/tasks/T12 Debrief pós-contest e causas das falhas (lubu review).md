---
id: T12
title: Debrief pós-contest e causas das falhas (lubu review)
status: ready
wave: 1
branch: task/T12-debrief-review
depends_on: [T06, T10]
adrs: []
feature:
tutorial:
tags: [task]
---

# T12 Debrief pós-contest e causas das falhas (lubu review)

## Goal

Implementar o debrief pós-contest previsto em
[[Captura local das tentativas]] (itens C4 e C5) e no
[[ADR-T10-1 Deterministic study plan and recommendation rules]]:
1. Comando `lubu review` para revisar a participação mais recente (ou um
   contest/problema específico), registrar a causa de cada falha e tratar
   tentativas `uncaptured = 1` vindas do `lubu sync judges`.
2. Habilitar a revisão por releitura ("lembrei da ideia?") para itens `review`
   do `lubu plan`.

## Spec (rascunho — detalhar AC-n com nomes de testes antes de codar)

- **AC-1** — Migração SQLite (ou tabela de debrief/causa) registrando causa
  estruturada da falha e resultado de revisão por releitura (`remembered` /
  `forgot`), preservando histórico append-only.
- **AC-2** — `lubu review [contest|problem]` percorre falhas ainda sem causa e
  tentativas `uncaptured` do intervalo, perguntando a causa/nota no terminal
  (ou aceitando flags em modo não-interativo).
- **AC-3** — `lubu plan` reconhece conclusões de revisão por releitura
  registradas pelo `lubu review` além de novo AC.
- **AC-4** — `src/cli/help.ts` atualizado com `lubu review` e guia de uso.

## Out of scope

- Sugestão automática de causa por agente (pode vir depois sobre `T07a`).

## Subtasks

- [ ] Fechar spec e ADR (schema de debrief e causas)
- [ ] Escrever testes falhando
- [ ] Implementar migração, lógica de debrief e comando `lubu review`
- [ ] Atualizar `src/cli/help.ts`
- [ ] Passar `pnpm check` e `pnpm coverage`
- [ ] Atualizar docs, Log e marcar `review`

## Files owned

- `src/store/migrations/**`
- `src/store/schema.ts`
- `src/plan/**`
- `src/cli/**`
- `docs/tasks/T12 Debrief pós-contest e causas das falhas (lubu review).md`

## Log

- 2026-12-14: nota criada como `ready` a partir da proposta `docs/proposals/Captura local das tentativas.md`.
