---
id: T19c
title: Resolver um provisório à mão (lubu fix resolve)
status: done
wave: 3
branch: task/T19c-fix-resolve
depends_on: [T19b]
adrs: [ADR-T19c-1]
feature:
tutorial:
tags: [task]
---

# T19c Resolver um provisório à mão (lubu fix resolve)

## Goal

`lubu fix resolve <local-id> <target-id>` liga um problema provisório ao
problema real pelo mesmo caminho do `sync judges` (T19a), só no banco.

Base: [[ADR-T04-2 Resolving provisional problems and judge attempts]].

## Spec

`lubu fix resolve <local-id> <alvo> [--dry-run]`. O alvo é lido por
`problemFromText` (`<site>:<code>`, `2154B` ou a URL de um problema); "pendente"
é ter linha em `problem_lookup`, como no `fix list`. Decisões em
[[ADR-T19c-1 Manual resolution of a provisional problem]].

Desenho:

- `src/ingest/manual-resolve.ts` exporta `manualResolve(db, localText,
  targetText, { now, dryRun })`, que devolve um `ManualResolveReport` (id
  provisório, id do alvo, como o alvo foi criado ou `null`, e as contagens de
  tentativas movidas e fundidas, rótulos movidos e já presentes, itens do plano
  e aliases movidos) e `ManualResolveError` para toda recusa. Tudo numa
  transação; no `--dry-run` a transação é desfeita depois de medir.
- `renderResolve(report, dryRun)` (em `src/cli/fix.ts`) escolhe o texto: no
  condicional (`would …`) ou no passado, com as mesmas contagens.
- `fixResolveCommand` abre o banco como o `fixListCommand`; erro vira
  `command.error` (código não zero, nada alterado).

Critérios e os testes que os provam:

- **AC-1** — Com um provisório pendente e um alvo `<site>:<code>`, move tentativas, rótulos e itens do plano, grava o alias com `source = 'lubu-fix'`, sobe a confiança para `exact` e apaga o provisório e a pendência, numa transação só.
  - `src/ingest/manual-resolve.test.ts`: `manualResolve moves attempts, labels and plan items to the target and records the lubu-fix alias`; `manualResolve raises the identity confidence of the moved attempts to exact`; `manualResolve deletes the provisional problem and its lookup`; `manualResolve counts what moved and what merged into a copy the target already has`.
  - `src/cli/fix.test.ts`: `fix resolve moves the problem and says what it did in the past tense`; `fix list after fix resolve no longer lists the problem`.
- **AC-2** — Alvo que não está no banco é criado: com os metadados de `catalog_problem` quando existem, senão com o mínimo do id (o `sync judges` completa depois). Nunca se inventa um contest.
  - `src/ingest/manual-resolve.test.ts`: `manualResolve given a target missing from the database creates it from catalog_problem`; `manualResolve given a catalog contest that is not in the database leaves the contest out`; `manualResolve given a target missing from the catalog creates it with the minimal data of the id`; `manualResolve given an existing target does not change it`; `manualResolve given a URL target reads the id from the link`; `manualResolve given an alias as target resolves to the problem it points to`.
  - `src/cli/fix.test.ts`: `fix resolve given a target missing from the database says it created it`.
- **AC-3** — Falha com mensagem clara, sem alterar nada: id que não é `local:`, provisório inexistente, provisório já resolvido (diz em qual problema), local sem pendência, alvo inválido ou `local:`.
  - `src/ingest/manual-resolve.test.ts`: `manualResolve given an id that is not local: fails and changes nothing`; `… given an unknown provisional fails …`; `… given an already resolved provisional names the problem it became …`; `… given a local problem without a lookup fails …`; `… given an invalid target fails …`; `… given a local: target fails …`.
  - `src/cli/fix.test.ts`: `fix resolve given a refused id exits non-zero with the reason and changes nothing`.
- **AC-4** — `--dry-run` imprime o que seria movido e não grava. A saída normal diz o mesmo, no passado.
  - `src/ingest/manual-resolve.test.ts`: `manualResolve with dryRun reports the same counts as the real run and writes nothing`.
  - `src/ingest/manual-resolve.prop.test.ts`: `manualResolve dry run equals the real report and leaves the database as it was`.
  - `src/cli/fix.test.ts`: `fix resolve --dry-run says what would happen and writes nothing`.
- **AC-5** — Reimportar o comp depois de resolver não recria o provisório (teste de integração com o repositório de fixture).
  - `src/ingest/manual-resolve.test.ts`: `import after manualResolve does not recreate the provisional problem`.
- **AC-6** — Ajuda com exemplos em `src/cli/help.ts`, dizendo que não há como desfazer.
  - `src/cli/help.test.ts`: `fix resolve` entra na lista de `help for each command includes usage and examples matching --help`; `help fix resolve shows its arguments, --dry-run and that there is no undo`; `every registered CLI command has examples in lubu help` cobre o registro.

## Out of scope

- Gravar em `data/comp-overrides.yaml` (T19e).
- Desfazer uma resolução.
- Rede.

## Files owned

- `src/ingest/manual-resolve.ts` e testes
- `src/cli/fix.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T19c Resolver um provisório à mão (lubu fix resolve).md` e os ADRs `ADR-T19c-*`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** M.
- **Bloquear se:** a resolução exigir mudar a função da T19a além de um parâmetro novo.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T19 em tasks menores.
- 2026-12-16: spec escrita; branch criada a partir de `task/T19b-fix-list` (T19b em `review`, não em `main`). ADR-T19c-1 registra: pendente = linha em `problem_lookup`, alvo criado do catálogo ou do mínimo do id, `--dry-run` por transação desfeita. `AGENTS.md` ganha só o parágrafo do comando. `UNATTENDED CHOICE:` um `local:` sem `problem_lookup` é recusado (não é pendente para o `fix list`).
- 2026-12-16: implementado em `src/ingest/manual-resolve.ts` (`manualResolve`, `ManualResolveError`) e `src/cli/fix.ts` (`renderResolve`, `fixResolveCommand`). `resolveProvisional` da T19a não mudou. O `--dry-run` roda a transação e a desfaz, então as contagens são as da execução real. Alvo que é alias é seguido por `followAlias`; um alias que aponta para um problema inexistente é recusado.
- 2026-12-16: dois ajustes de teste, sem afrouxar nenhuma asserção: (1) o alias do teste de alvo passou de `cf:1A-old` para `cf:1A-2`, porque o parser de ids de `cf:` põe a última letra em maiúscula e o teste buscava um id que não semeou (commit `test` próprio, antes do código); (2) o teste de URL usa `CF_PROBLEM_URL` de `tests/fixtures/capture.ts`, porque `tests/network.test.ts` proíbe URL real em arquivo de teste. Um teste de CLI a mais cobre o alvo criado do catálogo (`src/cli` fica em 100%).
- 2026-12-16: gates: `pnpm check` verde (997 testes) e `pnpm coverage` sem `ERROR`; limiares não mudaram (`ingest`: branches 90,47 contra 90). `pnpm test:fuzz` não foi rodado (comando não liberado na sessão sem ninguém): o teste de propriedade novo fixa 30 casos, como os outros que criam um banco por caso; rodar `pnpm test:fuzz` à mão.
- 2026-12-16: nenhum arquivo fora de *Files owned*. Falta o dono conferir à mão: `lubu fix resolve <local> <alvo> --dry-run` e depois sem a flag, num problema provisório real.
- 2026-12-17: integrada na `main` com `git merge --no-ff` e marcada como `done`.
