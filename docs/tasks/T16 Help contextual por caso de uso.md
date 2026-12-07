---
id: T16
title: Help contextual por caso de uso
status: review
wave: 0
branch: task/T16-contextual-help
depends_on: []
adrs: []
tags: [task]
---

# T16 Help contextual por caso de uso

## Goal

Dar ao CLI `lubu` uma ajuda completa por comando e por caso de uso:
`lubu help` lista os comandos e os guias de fluxo (`contest`, `question`,
`study`, `vim`), `lubu help <comando>` (e `lubu <comando> --help`) mostra
exemplos práticos e dicas de uso além das flags, e `lubu help <guia>`
exibe o passo a passo completo do fluxo (ex.: resolver uma questão avulsa
em `lubu help question`, fazer um contest em `lubu help contest`, usar o
`:Submit` no Vim em `lubu help vim`).

## Spec

- **AC-1** — `lubu help` (e `lubu --help`) lista os comandos e a seção
  `Guides:` com os guias de fluxo (`contest`, `question`, `study`, `vim`)
  e a dica de como consultar um tópico.
  *Test:* `src/cli/help.test.ts` › `"help without arguments prints commands and guides"`
- **AC-2** — `lubu help <comando>` e `lubu <comando> --help` imprimem a
  mesma ajuda completa, incluindo exemplos e notas práticas, para todo
  comando e subcomando (`contest`, `contest start`, `submit`, `commit`,
  `sync`, `sync judges`, `sync gempro`, `import`, `import comp`, `log`,
  `taxonomy`, `classify`, `skills`, `plan`, `estimate`).
  *Test:* `src/cli/help.test.ts` › `"help for each command includes usage and examples matching --help"`
- **AC-3** — `lubu help contest` explica o fluxo completo de contest
  (Codeforces, AtCoder/ABC, gempro, virtual, `:Submit` no Vim,
  `contest stop`, `commit`, `sync`).
  *Test:* `src/cli/help.test.ts` › `"help contest explains live and virtual contest workflows"`
- **AC-4** — `lubu help question`, `lubu help study` e `lubu help vim`
  imprimem o guia completo do respectivo caso de uso e saem com código 0.
  *Test:* `src/cli/help.test.ts` › `"help for standalone guides prints the workflow and exits zero"`
- **AC-5** — `lubu help <tópico desconhecido>` (ou subcomando inválido,
  como `lubu help contest nope`) falha com código diferente de zero,
  informa o tópico inválido no `stderr` e lista os comandos e guias
  disponíveis.
  *Test:* `src/cli/help.test.ts` › `"help given an unknown topic exits non-zero and lists available topics"`

## Out of scope

- Páginas `man` ou geração automática de documentação em Markdown.
- Mudanças de comportamento nos comandos além do texto de ajuda.

## Files owned

- `src/cli/help.ts`
- `src/cli/help.test.ts`
- `src/cli/program.ts`
- `AGENTS.md`

## Subtasks (one commit each)

- [x] spec — `docs(T16): specify contextual help and workflow guides`
- [x] tests — `test(T16): add tests for contextual help and guides`
- [x] models — `feat(T16): define help guide and command help interfaces`
- [x] behaviour — `feat(T16): implement contextual help and workflow guides`
- [x] quality — `chore(T16): remove unused parameter in help test`
- [x] docs — `docs(T16): update T16 log and AGENTS.md`

## Notas para o batch

- **Tamanho:** S — texto de ajuda estruturado e comando `help [topic...]`.
- **Bloquear se:** nada.
- **Fatia menor aceitável:** tudo na mesma entrega.

## Log

- Spec criado em `docs/tasks/T16 Help contextual por caso de uso.md`.
- Implementado `src/cli/help.ts` com `attachCommandHelp` (exemplos e notas
  em todos os comandos e subcomandos, sincronizados com `--help`) e
  `registerHelpCommand` (`lubu help [topic...]`, suportando comandos,
  subcomandos e os guias `contest`, `question`, `study` e `vim`).
- `pnpm check` e `pnpm coverage` verdes (100% em `src/cli/**`).
