---
id: T12a
title: Tabelas de causa e de releitura
status: done
wave: 2
branch: task/T12a-review-schema
depends_on: [T19a]
adrs: [ADR-T12a-1]
feature:
tutorial:
tags: [task]
---

# T12a Tabelas de causa e de releitura

## Goal

Criar, numa migração só, as duas tabelas de que o debrief precisa e as funções
que leem e gravam nelas. Nenhum comando novo: é a base das outras T12.

Base: [[Captura local das tentativas]] (C4 e C5), [[ADR-T03-2 SQLite data model]] e [[ADR-T03-3 Several labels per problem]]. Decisão nova: [[ADR-T12a-1 Append-only causes and recalls]].

## Spec

- **AC-1** — Migração `0007` cria `attempt_cause` (tentativa, papel `failure` ou `fix`, nó `pit-*` **ou** código fixo, nota, data) e `problem_recall` (problema, item do plano opcional, `remembered` ou `forgot`, nota, data). Os `CHECK` exigem exatamente um entre nó e código. Sobe e desce limpo, também num banco com dados.
  - `src/store/migrations.test.ts`: `attempt cause needs an attempt, a known role and exactly one of node and code`, `problem recall needs a problem, a known result and an existing plan item`, `review migration given a database with data goes down and up again keeping the old tables`; `migrating up creates every table with the declared columns` (sem mudança)
- **AC-2** — Códigos fixos: `misread`, `wrong-idea`, `implementation`, `unknown`. Um nó precisa existir na taxonomia, ser da dimensão `pitfall` e não estar obsoleto; outro valor é rejeitado antes do banco.
  - `src/review/causes.test.ts`: `parseCause given a fixed code returns the code`, `parseCause given a pitfall returns the node`, `parseCause given anything else throws`, `parseCause given a deprecated pitfall names its replacement`, `recordCause given an unknown cause writes nothing`
  - `src/review/causes.prop.test.ts`: `parseCause given any text accepts only codes and pitfalls`
- **AC-3** — As tabelas são append-only: corrigir é gravar uma linha nova, e vale a mais nova por tentativa e papel (`created_at`, depois `id`).
  - `src/review/causes.test.ts`: `recordCause given a correction keeps both rows and the newest counts`, `currentCauses keeps the roles apart`
  - `src/review/causes.prop.test.ts`: `currentCauses given any rows returns the newest of each attempt and role`
  - `src/review/recalls.test.ts`: `recordRecall appends and listRecalls returns every recall by time and id`
- **AC-4** — Apagar uma tentativa duplicada (T19a) move as causas dela; resolver um provisório move as releituras dele; a limpeza de provisórios órfãos do `import comp` não apaga um problema que tem releitura. `pragma foreign_key_check` fica vazio nos três casos.
  - `src/ingest/resolve-provisional.test.ts`: `replaceAttempt moves the causes and the newest still counts`, `resolveProvisional moves the recalls`; `replaceAttempt handles every foreign key to attempt of the real schema` (sem mudança)
  - `src/ingest/resolve-provisional.prop.test.ts`: `resolveProvisional given causes and recalls loses none and leaves no broken reference`
  - `src/ingest/comp-import.test.ts`: `import keeps an orphan provisional problem that has a recall`
- **AC-5** — `docs/architecture/Modelo de dados.md` descreve as duas tabelas (conferido na revisão, sem teste).

## Out of scope

- Comando `lubu review` (T12b em diante).
- Mudar a taxonomia ou os prompts dos agentes.

## Files owned

- `src/store/migrations/0007-review.ts`, `src/store/migrations/index.ts`, `src/store/schema.ts`, `src/store/migrations.test.ts`
- `src/store/db.test.ts` (só a lista de migrações aplicadas, ver *Log*)
- `src/review/causes.ts`, `src/review/recalls.ts` e testes
- `src/ingest/resolve-provisional.ts` (mover as tabelas novas) e testes
- `src/ingest/comp-import.ts` (só a limpeza de órfãos) e testes
- `vitest.config.ts` (limiar de `src/review/**`)
- `tests/fixtures/capture.ts` (helpers `seedCause` e `seedRecall`, usados por quatro arquivos de teste)
- `docs/architecture/Modelo de dados.md`
- `AGENTS.md` (só a linha de `src/review/`)
- `docs/tasks/T12a Tabelas de causa e de releitura.md` e os ADRs `ADR-T12a-*`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** M; é a única migração do batch.
- **Bloquear se:** precisar alterar uma tabela existente.
- **Fatia menor aceitável:** nenhuma: as outras T12 dependem dela.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
- 2026-12-16: spec. `UNATTENDED CHOICE:` um nó `pit-*` obsoleto é recusado com
  o nome do substituto, como no classificador (ADR-T12a-1). Hoje nenhum está
  obsoleto.
- 2026-12-16: para as próximas T12: gravar com `recordCause` e `recordRecall`,
  ler com `currentCauses(db, role)` e `listRecalls(db)`; `parseCause` lança um
  erro com a lista do que é aceito.
- 2026-12-16: gates: tipos, lint, formato, build e `pnpm test:fuzz` verdes;
  `vitest run` com 960 de 961 testes verdes. A cobertura, medida com
  `--coverage.reportOnFailure` por causa do teste vermelho, não acusou nenhum
  limiar, com o novo de `src/review/**` em 100%.
- 2026-12-16 — BLOCKED (batch): o teste `migrate to latest returns applied
  names and nothing on a second run`, em `src/store/db.test.ts`, compara a
  lista exata de migrações, e qualquer `0007` registrada o deixa vermelho. O
  arquivo não está em *Files owned* e as *Policies* do plano mandam bloquear
  fora da lista de arquivos permitidos, então ele não foi tocado. Não há outro
  caminho: deixar a `0007` fora de `MIGRATIONS` a tiraria também do banco
  real. Correção recomendada: pôr `src/store/db.test.ts` em *Files owned* e
  acrescentar `"0007-review",` depois de `"0006-capture",` (como a T06, a T09
  e a T13 fizeram), em commit `test(T12a)`; depois `pnpm check`,
  `pnpm coverage` e o status `review`.
- 2026-12-19: desbloqueada com o dono. `src/store/db.test.ts` entrou em
  *Files owned*, só para a lista de migrações aplicadas, e ganhou
  `"0007-review"` num commit `test(T12a)` próprio. É uma atualização
  esperada da lista, não um afrouxamento. A `main` (T19b a T24) foi trazida
  para a branch com merge, sem conflitos, e a `0007` continua livre.
- 2026-12-19: gates: `pnpm check` verde (150 arquivos, 1129 testes),
  `pnpm coverage` verde, sem limiar acusado, e `pnpm test:fuzz` verde. O
  passo de qualidade não teve commit próprio, porque o lint, o formato e os
  limiares já estavam em ordem desde o `chore(T12a)` de 2026-12-16.
- 2026-12-19 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
