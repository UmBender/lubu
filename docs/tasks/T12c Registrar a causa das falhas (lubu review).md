---
id: T12c
title: Registrar a causa das falhas (lubu review)
status: done
wave: 4
branch: task/T12c-review-causes
depends_on: [T12b]
adrs: [ADR-T12c-1]
feature:
tutorial:
tags: [task]
---

# T12c Registrar a causa das falhas (lubu review)

## Goal

`lubu review` percorre as pendências da T12b, uma pergunta por vez, e grava a
causa e a nota. Sem terminal, o mesmo se faz por flags.

Base: [[Captura local das tentativas]] (C4 e C5).

## Spec

Decisões: [[ADR-T12c-1 Interactive review and cause input]].

- **AC-1** — Com terminal: para cada falha, mostra a linha da tentativa e
  pergunta a causa, depois uma nota opcional. Enter pula, `?` lista as causas,
  `q` para; o que já foi respondido fica gravado.
  Testes (`src/review/session.test.ts`): `review session given a cause and note
  records each answer immediately`, `review session given enter skips without
  writing`, `review session given question mark lists active causes and asks
  again`, `review session given invalid or ambiguous input reports it and asks
  again`, `review session given q stops and keeps earlier answers`;
  (`src/cli/review.test.ts`): `review without --list asks for each pending item
  and prints a summary`.
- **AC-2** — A causa aceita um código fixo, um id `pit-*`, o id sem o `pit-` ou
  um prefixo único. Um prefixo ambíguo lista as opções e pergunta de novo.
  Testes (`src/review/cause-input.test.ts`): `resolveCauseInput given a fixed
  code returns it`, `resolveCauseInput given a pitfall id or stripped id
  returns the node`, `resolveCauseInput given a unique prefix returns the
  matching cause`, `resolveCauseInput given an ambiguous prefix lists every
  matching cause`, `resolveCauseInput given a deprecated pitfall names its
  replacement`, `resolveCauseInput given unknown or empty input fails`,
  `listCauseOptions lists fixed codes and active pitfalls only`;
  (`src/review/session.test.ts`): `review session given invalid or ambiguous
  input reports it and asks again`.
- **AC-3** — Uma pendência que não é falha (não capturada ou divergente com AC)
  só pede a nota, gravada em `attempt.note` sem apagar a que existe.
  `uncaptured` continua 1, porque o ADR-T06-2 usa essa marca para fundir
  depois.
  Testes (`src/review/session.test.ts`): `review session given a non-failure
  pending item asks only for a note and keeps uncaptured`,
  `appendAttemptNote preserves an existing note`.
- **AC-4** — `--attempt <id> --cause <causa> [--note <texto>]` grava uma causa
  sem perguntar; `--attempt` de uma tentativa que não é falha ou inexistente
  falha. Sem terminal e sem essas flags, falha e sugere `--list`.
  Testes (`src/cli/review.test.ts`): `review given --attempt and --cause
  records the cause without asking`, `review given --attempt with a prefix
  saves the canonical cause`, `review given --attempt for a non-failure or
  missing attempt fails`, `review given incomplete or conflicting flags fails`,
  `review without --list and without a terminal is refused and suggests --list`.
- **AC-5** — No fim, um resumo: gravadas, puladas e restantes.
  Testes (`src/review/session.test.ts`): `renderSessionSummary formats saved
  skipped and remaining counts`; (`src/cli/review.test.ts`): `review without
  --list asks for each pending item and prints a summary`.
- **AC-6** — Propriedade: todo id e código volta igual do parser; um prefixo só
  é aceito quando é de uma causa só.
  Testes (`src/review/cause-input.prop.test.ts`): `resolveCauseInput round
  trips every code, pitfall id and stripped id`, `resolveCauseInput accepts a
  prefix only when a single active cause matches`.
- **AC-7** — Ajuda com exemplos e o guia `contest` citam o `lubu review` depois
  do `contest stop`.
  Testes (`src/cli/help.test.ts`): `help review shows the interactive mode,
  --attempt and --cause`, `help contest mentions lubu review after contest
  stop`.

## Out of scope

- Perguntar o que consertou (T12d).
- Causa sugerida por agente (C7).
- Abrir o debrief sozinho no `contest stop`.

## Files owned

- `src/review/cause-input.ts`, `src/review/session.ts` e testes
- `src/review/render.ts` (só exportar `REASONS`, para reaproveitar os rótulos dos motivos)
- `src/cli/review.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T12c Registrar a causa das falhas (lubu review).md` e os ADRs `ADR-T12c-*`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** M.
- **Bloquear se:** nada específico.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T12 em tasks menores.
- 2026-12-20: implementada no batch, a partir de `task/T12b-review-list`.
  Leitura de causas, sessão interativa e flags em
  [[ADR-T12c-1 Interactive review and cause input]].
- 2026-12-20: `UNATTENDED CHOICE:` o modo por flags (`--attempt`/`--cause`/
  `--note`) recusa combinar com alvo ou `--list`, e exige o par `--attempt` e
  `--cause`; a nota vazia vira `null`.
- 2026-12-20: `UNATTENDED CHOICE:` nós obsoletos da taxonomia não entram na
  busca por prefixo nem no `?`, mas o id exato (com ou sem `pit-`) devolve a
  mensagem do `parseCause` nomeando o substituto.
- 2026-12-20: `src/review/render.ts` só passou a exportar `REASONS` para a
  sessão usar os mesmos textos de motivo do `--list`.
- 2026-12-20: o teste temporário `review without --list is refused` da T12b
  (que injetava `ask` falso) foi trocado por `review without --list and
  without a terminal is refused and suggests --list` e `review without --list
  asks for each pending item and prints a summary`.
- 2026-12-20: no passo `chore(T12c)`, a checagem redundante `scope === null`
  em `src/cli/review.ts` virou `if`/`else` para o V8 contabilizar os dois
  ramos, e entraram testes para `q` em item não-falha e `review` interativo
  sem pendências.
- 2026-12-20: gates verdes: `pnpm check` (157 arquivos, 1193 testes, build
  ok), `pnpm coverage` (100% em `src/cli/**` e `src/review/**`, sem mudar
  limiares) e `pnpm test:fuzz` (42 arquivos, 89 testes de propriedade).
- 2026-12-20 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
