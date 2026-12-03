---
id: T15
title: Commit de questão do gempro com id provisório
status: review
wave: 0
branch: fix/commit-gempro-list-id
depends_on: [T05, T06, T11]
adrs: [ADR-T15-1]
feature:
tutorial:
tags: [task, bug]
---

# T15 Commit de questão do gempro com id provisório

## Goal

O `lubu commit` de um item de lista do gempro (`tem_que_saber/bfs/16`) usa o
id do judge (`gempro:tqs-bfs-16`) quando o banco local já o conhece, sem
`--problem`. Hoje ele grava o provisório `local:gempro-tem-que-saber-bfs-16`
no trailer e no banco, mesmo depois de um `lubu sync gempro`.

## Reprodução

Em 2026-12-03, na `main` (`6597136`), numa cópia dos dados e num clone do
`~/comp`:

1. `lubu sync gempro` traz o AC `exact` em `gempro:tqs-bfs-10`.
2. `lubu commit tem_que_saber/bfs/10 --name 10 --date 2026-11-26 --yes`
   escreve `Problem: local:gempro-tem-que-saber-bfs-10 …` e grava um
   segundo AC, no problema provisório (`recorded 1 attempt(s)`).
3. Um novo `lubu sync gempro` resolve o provisório e move esse AC para
   `gempro:tqs-bfs-10`. O trailer no git continua com o id `local:`.

Quando o AC do judge já foi completado por um `lubu submit` com o mesmo
código, o passo 2 também cria o provisório e um AC a mais, o que o AC-6 da
[[T11 Commiter do comp]] queria evitar.

Contorno: `--problem <arquivo>=gempro:<slug>`.

## Causa provável

O [[ADR-T11-2 Comp commit units, ids and the database-free first slice]]
tira o id das mesmas regras do `lubu import comp`, que não consultam o
banco. A confirmar no passo de testes.

## Spec

Decisão: [[ADR-T15-1 Commit looks up known gempro list ids]], que emenda o
[[ADR-T11-2 Comp commit units, ids and the database-free first slice]]:
consultar o banco no `lubu commit`, só para leitura. Continua sem rede e
sem agente.

- **AC-1** — Item de lista do gempro cujo id o banco conhece (pelo alias do
  provisório ou pela lista e pelo número do item) vai para o trailer
  `Problem` com o id `gempro:<slug>`.
  *Test:* `tests/regressions/T15-commit-gempro-list-id.test.ts` ›
  "lubu commit given a synced gempro list item uses the judge id";
  `src/ingest/known-id.test.ts` ›
  "known gempro id given an alias of the provisional id follows it" e
  "known gempro id given the list and the item number finds the problem";
  `src/ingest/known-id.prop.test.ts` ›
  "known gempro id given any item number with leading zeros finds only the
  problem of that number".
- **AC-2** — Se o problema já tem um AC `submit` com o mesmo código, o
  commit não cria outro: só preenche o `commit_sha`.
  *Test:* `tests/regressions/T15-commit-gempro-list-id.test.ts` ›
  "lubu commit given a submitted gempro item records no second accept"
- **AC-3** — Sem banco, sem a lista no banco ou com mais de um candidato,
  o commit mantém o provisório `local:` de hoje.
  *Test:* `src/ingest/known-id.test.ts` ›
  "known gempro id given an unknown or ambiguous item is null" e
  "known gempro id given no database file is null and creates nothing";
  `src/cli/commit.test.ts` ›
  "commit given a gempro item the database does not know keeps the
  provisional id"
- **AC-4** — `--problem` continua vencendo o id encontrado no banco.
  *Test:* `src/cli/commit.test.ts` ›
  "commit given a problem flag on a known gempro item uses the flag"
- **AC-5** — O `--dry-run` mostra o mesmo id que o commit gravaria e não
  escreve no banco.
  *Test:* `src/cli/commit.test.ts` ›
  "commit dry run of a known gempro item shows the judge id and writes
  nothing"; `src/store/db.test.ts` ›
  "read only database given a write refuses it"

## Out of scope

- Reescrever commits do `~/comp` já feitos com um id `local:`.
- Itens de lista que o `lubu sync gempro` ainda não gravou no banco (nunca
  submetidos nem registrados): continuam provisórios até o próximo sync.
- Contests do gempro e outros sites com id provisório (CodeChef, CSES). Os
  contests do gempro podem ter o mesmo problema; não foi testado.
- Mudar o `lubu submit`.

## Files owned

- `src/ingest/**`
- `src/cli/**`
- `tests/regressions/T15-commit-gempro-list-id.test.ts`
- `src/store/db.ts`, `src/store/db.test.ts` (abrir o banco só para leitura)
- `AGENTS.md` (a descrição do `lubu commit`)
- `docs/decisions/ADR-T15-*`

## Subtasks (one commit each)

- [x] spec — `docs(T15): …`
- [x] tests — `test(T15): …`
- [x] models — `feat(T15): …`
- [x] behaviour — `fix(T15): …`
- [x] quality — `refactor(T15): …`
- [x] docs — `docs(T15): …`

## Notas para o batch

- **Tamanho:** S.
- **Bloquear se:** nada previsto.
- **Fatia menor aceitável:** AC-1 a AC-3.

## Log

- 2026-12-03 — Bug achado ao registrar no `~/comp` as soluções que estavam
  em `~/comp_temp`; contornado com `--problem`. Nota criada; nenhum código
  mudado.
- 2026-12-03 — Bug: o `lubu commit` de um item de lista do gempro escrevia o
  id `local:` mesmo com o problema no banco, e podia gravar um segundo AC.
  Causa confirmada: o id vinha só do caminho e do título
  (`problemFor`), sem consultar o banco (ADR-T11-2). Corrigido em
  `src/ingest/known-id.ts` (ADR-T15-1). Regressão:
  `tests/regressions/T15-commit-gempro-list-id.test.ts`, vermelha antes da
  correção ("uses the judge id" e "records no second accept").
- O segundo AC só aparecia quando **não** havia alias do provisório (ex.:
  `lubu submit --problem gempro:<slug>`); com alias, o `recordCommit` já o
  seguia e só o trailer saía errado.
- O `sync gempro` só grava no banco os problemas que eu submeti ou que têm
  pendência. Um item nunca visto (ex.: o `bfs/16` do *Goal*, se nunca foi
  submetido nem registrado) continua provisório até o próximo sync. Nota
  acrescentada em *Out of scope*.
- Os testes usam o item 9, que é o que as fixtures gravadas do gempro têm
  como AC meu (a reprodução usou o 10).
- *Files owned*: acrescentados `src/store/db.ts` e `db.test.ts`
  (`openDatabaseReadOnly`, para o `--dry-run` não escrever) e o
  `AGENTS.md`.
- Qualidade: o primeiro `pnpm coverage` falhou (branches de `src/cli/**` em
  99,22%) por dois fallbacks novos; passaram para a consulta, com dois casos
  de teste a mais. Limiares inalterados.
- Gates: `pnpm check` verde (773 testes), `pnpm coverage` verde,
  `pnpm test:fuzz` verde (57 testes). Não rodei o `lubu` sobre o `~/comp`
  nem sobre os meus dados reais.
