---
id: T12a
title: Tabelas de causa e de releitura
status: todo
wave: 2
branch: task/T12a-review-schema
depends_on: [T19a]
adrs: []
feature:
tutorial:
tags: [task]
---

# T12a Tabelas de causa e de releitura

## Goal

Criar, numa migração só, as duas tabelas de que o debrief precisa e as funções
que leem e gravam nelas. Nenhum comando novo: é a base das outras T12.

Base: [[Captura local das tentativas]] (C4 e C5), [[ADR-T03-2 SQLite data model]] e [[ADR-T03-3 Several labels per problem]].

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Migração `0007` cria `attempt_cause` (tentativa, papel `failure` ou `fix`, nó `pit-*` **ou** código fixo, nota, data) e `problem_recall` (problema, item do plano opcional, `remembered` ou `forgot`, nota, data). Os `CHECK` exigem exatamente um entre nó e código. Sobe e desce limpo.
- **AC-2** — Códigos fixos: `misread`, `wrong-idea`, `implementation`, `unknown`. Um nó precisa existir na taxonomia e ser da dimensão `pitfall`; outro valor é rejeitado antes do banco.
- **AC-3** — As tabelas são append-only: corrigir é gravar uma linha nova, e vale a mais nova por tentativa e papel.
- **AC-4** — Apagar uma tentativa duplicada (T19a) move as causas dela; resolver um provisório move as releituras dele; a limpeza de provisórios órfãos do `import comp` não apaga um problema que tem releitura. `pragma foreign_key_check` fica vazio nos três casos.
- **AC-5** — `docs/architecture/Modelo de dados.md` descreve as duas tabelas.

## Out of scope

- Comando `lubu review` (T12b em diante).
- Mudar a taxonomia ou os prompts dos agentes.

## Files owned

- `src/store/migrations/0007-review.ts`, `src/store/migrations/index.ts`, `src/store/schema.ts`, `src/store/migrations.test.ts`
- `src/review/causes.ts`, `src/review/recalls.ts` e testes
- `src/ingest/resolve-provisional.ts` (mover as tabelas novas) e testes
- `src/ingest/comp-import.ts` (só a limpeza de órfãos) e testes
- `vitest.config.ts` (limiar de `src/review/**`)
- `docs/architecture/Modelo de dados.md`
- `AGENTS.md` (só a linha de `src/review/`)
- `docs/tasks/T12a Tabelas de causa e de releitura.md` e os ADRs `ADR-T12a-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** M; é a única migração do batch.
- **Bloquear se:** precisar alterar uma tabela existente.
- **Fatia menor aceitável:** nenhuma: as outras T12 dependem dela.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
