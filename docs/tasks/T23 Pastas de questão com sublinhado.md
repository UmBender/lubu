---
id: T23
title: Pastas de questão com sublinhado
status: in-progress
wave: 0
branch: task/T23-question-slug-underscore
depends_on: [T21]
adrs: [ADR-T23-1]
feature:
tutorial:
tags: [task]
---

# T23 Pastas de questão com sublinhado

## Goal

As pastas `questions/<slug>/` que o `lubu listen` cria usam `_` entre as
palavras (`questions/two_movies/`), como as pastas antigas do `~/comp`.

## Spec

Decisão: [[ADR-T23-1 Underscore slugs for question folders]].

- **AC-1** — `targetForCompanion` gera slugs com `_` para o `/problemset/` do
  CF, o modo `--question` e o fallback dos outros judges.
  *Test:* `src/ingest/companion.test.ts` ›
  "companion target given judge URLs maps to L8 contest or question folders",
  "companion target given a codeforces problemset link strips the letter from the slug" e
  "companion target in question mode sends every judge to a question folder"
  (expectativas com `_`)
- **AC-2** — Em qualquer URL e nome, a pasta de questão casa com
  `^questions/[a-z0-9]+(_[a-z0-9]+)*$`.
  *Test:* `src/ingest/companion.prop.test.ts` ›
  "companion target in question mode never maps to a contest folder"
- **AC-3** — O README, os samples, a recusa por nome repetido e a saída do
  `lubu listen --question` usam a pasta com `_`.
  *Test:* `src/ingest/companion.test.ts` ›
  "companion writer in a question folder creates the readme once and no writeup",
  "companion request handler given a question folder of another problem rejects it untouched";
  `src/cli/listen.test.ts` ›
  "listen command with question saves a codeforces contest link as a question"

## Out of scope

- Renomear pastas existentes; mudar o `slugify` usado nos ids `local:`.

## Files owned

- `src/ingest/companion.ts`, `src/ingest/companion*.test.ts`
- `src/cli/listen.test.ts`

## Subtasks (one commit each)

- [ ] spec — `docs(T23): …`
- [ ] tests — `test(T23): …`
- [ ] behaviour — `feat(T23): …`
- [ ] docs — `docs(T23): …`

## Log

- 2026-12-19 — Nota criada a pedido do dono (pastas com `_`).
