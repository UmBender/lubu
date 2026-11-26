---
name: implement-task
description: Implement one task from docs/tasks (e.g. "T03") in the lubu repo following the SDD+TDD workflow of AGENTS.md — task branch, spec → failing tests → models → behaviour → quality → docs, one atomic commit per step, all quality gates green. Use whenever asked to implement, continue or finish a task by id.
argument-hint: <task-id, e.g. T03>
---

# implement-task

Implements task `$ARGUMENTS` end to end. The source of truth for the process
is `AGENTS.md` and the Obsidian vault in `docs/`. Read before starting:

- `AGENTS.md` — workflow, project rules, tests, regression tests, gates,
  commits, decisions
- `docs/tasks/$ARGUMENTS *.md` — the task note (spec, files owned, subtasks)
- `docs/decisions/` — ADRs the task builds on (listed in its `adrs`)
- `src/cli/program.ts` — how a new `lubu` subcommand is registered (most
  user-facing tasks add one)

## Hard rules

1. **Authorship**: commits are by the configured git user only. Never add
   `Co-Authored-By`, "Generated with", or any mention of an AI/agent to a
   commit message, branch name, PR or doc. Never pass `--author` or trailers.
2. **Tests before code**: the `test` commit comes before any commit that adds
   the code under test, and the new tests fail for the right reason.
3. **Never weaken a test** (AGENTS.md): no changed expectations, loosened
   assertions, deleted cases, `.skip`/`.only`, fewer property runs. A test
   that is wrong is fixed in its own `test(...)` commit with the reason.
4. **Files owned**: touch only files listed in the task note plus its own
   docs (task note, new ADRs). Needing another file means the plan is wrong:
   add it to *Files owned* with the reason in the *Log*, or stop and report.
5. **Never rewrite an accepted ADR.** New decisions → new
   `docs/decisions/ADR-$ARGUMENTS-<n> <Title>.md` from `docs/templates/ADR.md`.
6. **Deterministic core, no network in tests**: time and randomness come
   from `src/core/` (`Clock`, `Rng`), injected; tests use recorded fixtures
   in `tests/fixtures/`, temporary git repos and in-memory SQLite. Never
   read the real `~/comp`, `$HOME` or the user's database in a test, never
   call a real agent (`claude`, `agy`) from a test.
7. **Agents return JSON validated by a zod schema**, stored with agent,
   model, prompt version and date (ADR-0002). **Secrets** only from
   environment variables or the keyring; never in git, fixtures or logs.
   **Third-party code** (colleagues, books, libraries) never enters the
   database, fixtures or prompts (ADR-0003).
8. **No new dependency** without an ADR (and installing is the owner's
   call: ask, or block in a batch).
9. A pipe hides a gate's exit code: never trust the status of
   `pnpm check | tail`. Run the gate without a pipe when you need its
   status, or judge it by the output (`Tests … passed`, no `error`, no
   coverage `ERROR:`). Use one simple command per call (no `;`, `&&`).

## Procedure

0. **Preflight** — every `depends_on` task has `status: done`; the working
   tree is clean; `pnpm check` is green on `main`.
1. **Branch** — `git switch -c task/$ARGUMENTS-<slug> main` (skip if already
   on it or in a dedicated worktree).
2. **Spec** (`docs`) — each `AC-n` names its test(s); new ADRs; set
   `status: in-progress`; fill *Files owned* and *Subtasks*.
   Commit `docs($ARGUMENTS): specify <topic> acceptance criteria`.
3. **Tests** (`test`) — unit and integration tests next to the code
   (`src/**/*.test.ts`), `*.prop.test.ts` with fast-check for every parser,
   mapping or calculation with an invariant (round trips, idempotent import,
   monotonic estimates), CLI tests in `tests/` that spawn `bin/lubu.js` in a
   temporary folder. Run `pnpm exec vitest run` and confirm they fail for
   the right reason.
   Commit `test($ARGUMENTS): add failing tests for <topic>`.
   **Bug fixes** follow AGENTS.md → *Testes de regressão*:
   `tests/regressions/<ID>-<slug>.test.ts`, red before the fix, never deleted.
4. **Models** (`feat`) — types, zod schemas, Kysely table types and
   migrations, signatures, command registration; bodies throw
   `new Error("todo")`. `pnpm typecheck` passes.
   Commit `feat($ARGUMENTS): add <types>`.
5. **Behaviour** (`feat`) — implement until `pnpm exec vitest run` is green.
   Commit `feat($ARGUMENTS): implement <behaviour>`.
6. **Quality** (`chore`/`refactor`) — `pnpm check`, `pnpm coverage`
   (raise a threshold in `vitest.config.ts` when coverage rose, add one for
   each new `src/` folder with code, never lower one), `pnpm test:fuzz`.
   Remove every `todo`.
   Commit `chore($ARGUMENTS): pass lint, format and coverage ratchet`
   (skip when nothing changed and say so in the *Log*).
7. **Docs** (`docs`) — tick the subtasks, fill the *Log* (deviations, why,
   gate results), set `status: review`.
   Commit `docs($ARGUMENTS): record <topic> log`.
8. **Report** — branch, `git log --oneline main..`, gate results, deviations
   from the spec or *Files owned*, new ADRs.

## Commit message template

```
<type>(<ID>): <imperative summary ≤ 72 chars>

<what and why, wrapped at 72>

Refs: docs/tasks/<ID> <Title>.md
```

Use `git commit -F -` with a heredoc.
