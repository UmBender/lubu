---
id: T19
title: Resolução manual de provisórios e overrides (lubu fix)
status: ready
wave: 1
branch: task/T19-lubu-fix
depends_on: [T02, T04, T05]
adrs: []
feature:
tutorial:
tags: [task]
---

# T19 Resolução manual de provisórios e overrides (lubu fix)

## Goal

Implementar o comando `lubu fix` previsto em [[T02 Importador do comp]],
[[T04 Metadados dos judges]] e [[T05 Sincronização do gempro]]: listar problemas
provisórios (`local:`) pendentes, resolver manualmente sua identidade gravando
em `data/comp-overrides.yaml` (e movendo as tentativas no banco via
`problem_alias`), e permitir ajustar rótulos manuais (`source = 'manual'`).

## Spec (rascunho — detalhar AC-n com nomes de testes antes de codar)

- **AC-1** — `lubu fix list` lista problemas provisórios (`local:`) ainda não
  resolvidos com seus arquivos de `source_ref` e motivo de lookup.
- **AC-2** — `lubu fix resolve <local-id> <target-id> [--write-override]`
  cria/atualiza o problema real no banco, move tentativas e cria alias em
  `problem_alias` (seguindo [[ADR-T04-2 Resolving provisional problems and judge attempts]]),
  e opcionalmente grava o override em `data/comp-overrides.yaml` preservando o
  YAML válido.
- **AC-3** — `lubu fix label <problem-id> <node-id...>` grava rótulos com
  `source = 'manual'` validados contra a taxonomia.
- **AC-4** — `src/cli/help.ts` atualizado com `lubu fix` e subcomandos.

## Out of scope

- Reescrever histórico git do `~/comp`.

## Subtasks

- [ ] Fechar spec e ADR
- [ ] Escrever testes falhando
- [ ] Implementar resolução/overrides/rótulos manuais e comando `lubu fix`
- [ ] Atualizar `src/cli/help.ts`
- [ ] Passar `pnpm check` e `pnpm coverage`
- [ ] Atualizar docs, Log e marcar `review`

## Files owned

- `src/ingest/**`
- `src/judges/**`
- `src/cli/**`
- `docs/tasks/T19 Resolução manual de provisórios e overrides (lubu fix).md`

## Log

- 2026-12-14: nota criada como `ready` consolidando as referências a `lubu fix` em `T02`, `T04` e `T05`.
