---
id: T19d
title: Rótulos manuais (lubu fix label)
status: done
wave: 4
branch: task/T19d-fix-label
depends_on: [T19c]
adrs: [ADR-T19d-1]
feature:
tutorial:
tags: [task]
---

# T19d Rótulos manuais (lubu fix label)

## Goal

`lubu fix label <problem-id> <node-id...>` grava os rótulos de um problema com
`source = 'manual'`, que vencem os de agente e de judge no conjunto efetivo.

Base: [[ADR-T03-3 Several labels per problem]].

## Spec

Decisões em [[ADR-T19d-1 Manual labels of a problem]]. Sintaxe:
`lubu fix label <problem-id> [<nó...>] [--secondary <nó...>] [--clear]`.
Testes de armazém em `src/store/manual-labels.test.ts` (S) e
`src/store/manual-labels.prop.test.ts` (P); de CLI em `src/cli/fix.test.ts`
(C) e `src/cli/help.test.ts` (H).

- **AC-1** — Os nós posicionais viram rótulos `primary` e os de `--secondary <nó...>` viram `secondary`, com confiança 1 e a versão atual da taxonomia. O comando substitui todos os rótulos manuais do problema e não toca nos de outras fontes. Ao gravar imprime os rótulos manuais antes e depois.
  - S: `replaceManualLabels writes primary and secondary manual rows with confidence 1 and the taxonomy version`, `replaceManualLabels replaces the earlier manual labels and keeps the other sources`, `replaceManualLabels rewrites only the rows that changed`
  - C: `fix label writes the positional nodes as primary and --secondary as secondary`, `fix label replaces the manual labels and prints before and after`, `fix label leaves the agent and judge-tag labels alone`
- **AC-2** — Valida antes de gravar: nó existente na taxonomia, até 3 primárias por dimensão, sem ancestral e descendente juntos como primários na mesma dimensão, sem nó repetido (nem entre primárias e secundárias), sem nó obsoleto. Erro nomeia o nó e nada é gravado.
  - S: `validateManualLabels names an unknown node`, `... accepts three primaries per dimension and refuses a fourth`, `... counts the primaries of each dimension apart`, `... refuses an ancestor and a descendant as primaries, in either order`, `... accepts an ancestor as a secondary`, `... refuses a repeated node, also across primary and secondary`, `... refuses a deprecated node and names its replacement`, `... lists every reason`, `replaceManualLabels given an invalid set throws and writes nothing`
  - C: `fix label given an unknown node fails naming it and writes nothing`, `fix label given an ancestor and its descendant fails and keeps the earlier labels`
- **AC-3** — `--clear` apaga só os manuais. Sem nós e sem `--clear`, imprime os rótulos atuais por fonte, sem gravar. `--clear` com nós é erro.
  - S: `clearManualLabels deletes only the manual labels`, `labelsBySource groups the labels of a problem by source`
  - C: `fix label --clear removes the manual labels and keeps the others`, `fix label without nodes prints the labels by source and writes nothing`, `fix label --clear with nodes fails and writes nothing`
- **AC-4** — Um id antigo segue o `problem_alias`; problema inexistente falha.
  - C: `fix label follows an alias to the real problem`, `fix label given an unknown problem fails and writes nothing`
- **AC-5** — Propriedades: aplicar duas vezes é igual a aplicar uma; rótulos de outras fontes nunca mudam.
  - P: `replaceManualLabels applied twice equals applied once`, `replaceManualLabels never changes the labels of other sources`, `replaceManualLabels leaves exactly the declared set, as read back by labelsBySource`, `validateManualLabels refuses every set with a dimension over three primaries`
- **AC-6** — Ajuda com exemplos em `src/cli/help.ts`.
  - H: `help for each command includes usage and examples matching --help` (com `fix label`), `help fix label shows its arguments, --secondary, --clear and the limits`

## Out of scope

- Papel `rejected` (negar rótulo).
- Mudar o cálculo do conjunto efetivo.

## Files owned

- `src/store/manual-labels.ts` e testes (`manual-labels.test.ts`, `manual-labels.prop.test.ts`)
- `src/cli/fix.ts` e testes (`src/cli/fix.test.ts`)
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T19d Rótulos manuais (lubu fix label).md` e os ADRs `ADR-T19d-*`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** S/M.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T19 em tasks menores.
- 2026-12-16 (batch): implementada na branch `task/T19d-fix-label`, a partir de `task/T19c-fix-resolve`. Um commit por passo (spec, tests, models, behaviour, quality, docs). ADR-T19d-1.
  - `pnpm check` verde (1036 testes) e `pnpm coverage` verde, com `src/store/**` e `src/cli/**` em 100%; nenhum limiar mudou. `pnpm test:fuzz` não roda na sessão: o dono roda.
  - UNATTENDED CHOICE: nó obsoleto é recusado, com o `replaced_by` na mensagem (o escopo não dizia; é o que `validateLabelling` do classificador já faz). Está no ADR-T19d-1.
  - UNATTENDED CHOICE: o comando só grava a diferença (apaga o que saiu ou mudou de papel, insere o que falta) em vez de apagar tudo e reinserir; assim aplicar duas vezes não muda nenhuma linha, nem `created_at` e id. Também no ADR.
  - Desvio: `isAncestor` e o limite de 3 primárias foram repetidos em `src/store/manual-labels.ts` (6 linhas e uma constante), porque os originais estão em `src/agents/classify/validate.ts` (fora de *Files owned*) e `src/store/` não importa de `agents/`. Se quiser uma só definição, mover para `src/taxonomy/` numa task própria.
  - Desvio: os testes de propriedade têm nomes um pouco diferentes dos do rascunho do AC-5 (o AC-5 acima já usa os nomes finais). Um teste a mais cobre o obsoleto sem substituto (cobertura de ramo), que não ocorre numa taxonomia válida.
  - AGENTS.md: parágrafo do `lubu fix label` e o "próximos reparos" do `fix list` agora aponta só T19e.
  - Para o dono conferir à mão: `lubu fix label <id> --secondary …` em um problema real (primeiro sem nós, que só lista) e se o `lubu skills` passa a usar os rótulos manuais como esperado.
- 2026-12-17: integrada na `main` com `git merge --no-ff` e marcada como `done`.
