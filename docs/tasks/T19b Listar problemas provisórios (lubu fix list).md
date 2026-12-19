---
id: T19b
title: Listar problemas provisórios (lubu fix list)
status: done
wave: 2
branch: task/T19b-fix-list
depends_on: [T19a]
adrs: []
feature:
tutorial:
tags: [task]
---

# T19b Listar problemas provisórios (lubu fix list)

## Goal

Criar o grupo de comandos `lubu fix` com o primeiro subcomando, só de leitura:
`lubu fix list` mostra os problemas provisórios (`local:`) que ainda esperam
identidade.

Base: [[ADR-T02-2 Provisional problems for comp solutions]].

## Spec

"Pendente" = o problema tem uma linha em `problem_lookup`. Um problema `local:`
sem essa linha é local de verdade e não aparece. O banco não guarda por que o
`sync` não resolveu: o comando mostra o método e os campos da busca e não
inventa motivo.

Desenho:

- `src/ingest/pending-problems.ts` lê o banco (só `SELECT`):
  `listPendingProblems(db, filter?)` devolve `PendingProblem[]` (id, site alvo
  ou `null`, método, nome do contest, divisão, letra, nome e os `source_ref`
  distintos das tentativas, em ordem) ordenados por site (`null` por último),
  método e id; `pendingTotals(problems)` soma por site e método na mesma ordem.
- `src/cli/fix.ts` tem `registerFixCommands(program, io, deps)`, que cria o
  grupo `fix` e registra só `list` (os próximos subcomandos entram ali), e
  `fixListCommand`, que escolhe o texto. `program.ts` só chama o registro.
- `--site` aceita os ids de `SITE_IDS` e `--method` os de `LOOKUP_METHODS`
  (`Option.choices` do commander: um valor desconhecido sai com a lista dos
  válidos e código não zero, sem abrir o banco).
- Formato: uma linha por problema, `<id>  <site|-> <método>` seguida do
  contest (`contest "<nome>" div <divisão>`), da letra e do nome, só do que
  existe; os `source_ref`s vão abaixo, um por linha, recuados. O fim traz
  `total: <n>` e uma linha `  <site|-> <método>: <n>` por grupo. Sem pendências:
  `no provisional problems waiting for an identity`.

Critérios e os testes que os provam:

- **AC-1** — `lubu fix list` imprime cada problema com linha em `problem_lookup`: id, método, site alvo, nome do contest, letra, nome e os `source_ref` das tentativas. Ordem estável (site, método, id).
  - `src/ingest/pending-problems.test.ts`: `listPendingProblems given a lookup row returns its fields and the source refs of its attempts`; `… ignores a local problem without a lookup row`; `… orders by site with null last, then method, then id`; `… lists each source ref once, sorted, and skips attempts without one`.
  - `src/ingest/pending-problems.prop.test.ts`: `listPendingProblems gives the same list whatever the insertion order`.
  - `src/cli/fix.test.ts`: `fix list prints each pending problem with its lookup fields and source refs`; `fix list leaves out the fields a lookup does not have`.
- **AC-2** — `--site <site>` e `--method <método>` filtram; um valor desconhecido falha com a lista dos válidos. O total por site e método aparece no fim.
  - `src/ingest/pending-problems.test.ts`: `listPendingProblems given a site filter keeps only that site`; `… given a method filter keeps only that method`; `pendingTotals counts the problems of each site and method`.
  - `src/ingest/pending-problems.prop.test.ts`: `pendingTotals adds up to the number of problems`; `listPendingProblems with a filter is the matching part of the full list, in order`.
  - `src/cli/fix.test.ts`: `fix list --site and --method filter the list and the totals`; `fix list given an unknown site fails and lists the valid sites`; `fix list given an unknown method fails and lists the valid methods`.
- **AC-3** — Sem pendências, diz isso e sai com 0. O comando não altera nenhuma linha.
  - `src/cli/fix.test.ts`: `fix list given no pending problem says so and exits zero`; `fix list given a filter that matches nothing says so and exits zero`; `fix list writes nothing to the database`.
- **AC-4** — Ajuda com exemplos em `src/cli/help.ts`.
  - `src/cli/help.test.ts`: `fix` e `fix list` entram na lista de `help for each command includes usage and examples matching --help`; `help fix list shows its flags, the valid methods and that it only reads`; o teste `every registered CLI command has examples in lubu help` cobre o registro.

## Out of scope

- Resolver, rotular ou sugerir candidatos.
- Guardar no banco o motivo por que o `sync` não resolveu.

## Files owned

- `src/ingest/pending-problems.ts` e testes
- `src/cli/fix.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T19b Listar problemas provisórios (lubu fix list).md` e os ADRs `ADR-T19b-*`

Nenhuma decisão nova de arquitetura: sem ADR.

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** S.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T19 em tasks menores.
- 2026-12-16: spec escrita; branch criada a partir de `task/T19a-shared-resolve` (T19a em `review`, não em `main`).
- 2026-12-16: implementado em `src/ingest/pending-problems.ts` (consulta, só `SELECT`) e `src/cli/fix.ts` (grupo `fix` com só `list`; `registerFixCommands` é chamado por `program.ts`). `--site` e `--method` usam `Option.choices` do commander, então um valor desconhecido falha antes de abrir o banco, com a lista dos válidos. Ordem feita em JS (site com `null` por último, método, id) para o teste de propriedade comparar listas iguais.
- 2026-12-16: gates: `pnpm check` verde (959 testes antes do último teste, 960 depois) e `pnpm coverage` sem `ERROR` (`src/cli/**` em 100%; o primeiro run falhou na linha do `catch` do `fix.ts`, coberta por um teste de pasta de dados que é um arquivo, commit `chore`). Os limiares de `ingest` não mudaram: a cobertura quase não se mexeu.
- 2026-12-16: `pnpm test:fuzz` não rodou: o comando não está liberado na sessão sem ninguém. Os testes de propriedade passam com a seed fixa do `check`; rodar `pnpm test:fuzz` à mão.
- 2026-12-16: sem ADR (nenhuma decisão nova de arquitetura). `AGENTS.md` ganhou só o parágrafo do `lubu fix list`. Nenhum arquivo fora de *Files owned*.
- 2026-12-17: integrada na `main` com `git merge --no-ff` e marcada como `done`.
- 2026-12-17: na revisão, o `pnpm test:fuzz` falhou: o worker do
  `src/ingest/pending-problems.prop.test.ts` passava de 3,8 GB e era morto
  (SIGTERM), e a pressão de memória fazia o `afterAll` do
  `manual-labels.prop.test.ts` passar de 10 s. Causa: o teste abria um banco
  migrado por lista e só os fechava no fim de cada teste, e o better-sqlite3
  só libera a memória nativa dos comandos preparados quando o banco fecha
  (medido: o RSS cresce com o heap estável). Um banco só para o arquivo
  inteiro também estoura. Correção só no teste, sem mudar casos nem
  asserções: um banco esvaziado antes de cada lista e reaberto a cada 500
  listas. Com `FC_NUM_RUNS=20000` os dois arquivos passam. O commit
  `test(T19b)` foi feito na ponta da sequência (`task/T19e-fix-write-override`)
  e entrou na `main` com a T19e.
