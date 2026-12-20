---
id: T26
title: Análises no vault
status: done
wave: 2
branch: task/T26-vault-analyses
depends_on: [T25]
adrs: [ADR-T26-1]
feature:
tutorial:
tags: [task]
---

# T26 Análises no vault

## Goal

Toda avaliação gravada pelo `lubu eval` (estática, com verificação, stress ou dica) também fica no vault, numa nota por problema: `Análises/<site>/<código>.md`. O banco continua sendo a referência do lubu, e o vault é a cópia durável e legível. `lubu vault export --analyses` regera todas as notas a partir do banco.

Base: [[ADR-T07a-1 Static attempt evaluator with socratic feedback and claude runner]], [[ADR-T07c-1 Stress test and counterexample in lubu eval]], [[ADR-T07d-1 Progressive Socratic hints in lubu eval]], [[ADR-0002 Local-first, agents only through CLI with structured output]] e [[ADR-0003 Personal and third-party data]]. Pede o ADR-T26-1 (formato da nota e primeira escrita fora do `~/comp`), que emenda a regra de escrita do `AGENTS.md`.

## Spec (final — [[ADR-T26-1]])

- **AC-1**: Com `notes:` configurado, depois de gravar `evaluation`, o `lubu eval` escreve `Análises/<site>/<código>.md` (o `<site>:<code>` do problema, já resolvido pelo alias). O nome e a URL do problema vão no frontmatter, com `generated_by: lubu`, o id do problema e os nós dos rótulos. Sem `notes:`, nada é escrito. `--dry-run` não escreve.
  - Testes: `src/cli/eval.test.ts` (`eval given notes configured writes the problem analysis note`, `eval without notes configured writes no vault file`, `eval dry-run with notes configured writes no vault file`), `src/notes/analyses.test.ts` (`analysisPath sanitizes unsafe characters in site and code`, `loadProblemAnalysis follows problem aliases and computes effective labels`, `renderProblemAnalysis includes frontmatter metadata and sorted labels`).
- **AC-2**: A nota tem uma seção por tentativa avaliada, da mais nova para a mais antiga, com o veredicto, a data, o arquivo do `~/comp` (com o commit, se houver) e cada avaliação: resumo, complexidade de tempo e de espaço, gargalos, armadilhas (`pit-*` como wikilink para a nota do nó, se existir pela T25), brechas do writeup, perguntas socráticas, dicas dadas e contraexemplo do stress (seed, tamanho, entrada mínima). Cada avaliação registra o agente, o modelo, a versão do prompt e a data.
  - Testes: `src/notes/analyses.test.ts` (`renderProblemAnalysis orders attempts newest first and evaluations oldest first`, `renderProblemAnalysis renders attempt-eval with pitfall wikilinks and plain fallbacks`, `renderProblemAnalysis renders attempt-hint with previous exchange`, `renderProblemAnalysis renders attempt-stress counterexample and no-counterexample`, `renderProblemAnalysis uses a dynamic code fence for stress inputs with backticks`, `renderProblemAnalysis records unknown or malformed evaluations without failing`).
- **AC-3**: A nota é inteira do lubu: regerar com os mesmos dados produz bytes idênticos. A escrita é feita por arquivo temporário e `rename`. O lubu nunca escreve fora de `Análises/` nessa task, e nunca roda `git` no vault.
  - Testes: `src/notes/write.test.ts` (`writeVaultFile creates, leaves unchanged without touching mtime, and updates atomically`, `writeVaultFile refuses absolute paths, dot-dot, backslashes, and folders outside allowed`, `writeVaultFile refuses symlinks escaping the vault and broken symlinks`, `writeVaultFile fails when the vault folder is missing or target is a directory`, `writeVaultFile leaves no temp file behind when rename fails or content is unchanged`, `previewVaultFile reports created, changed and unchanged without writing`).
- **AC-4**: Do enunciado vai só o link e o resumo já guardado (ADR-0003). Sem código de terceiros. O código do dono só aparece em trechos que o agente citou como evidência.
  - Testes: `src/notes/analyses.test.ts` (`renderProblemAnalysis includes only the link and stored summary without full solution code`).
- **AC-5**: `lubu vault export --analyses [--problem <id>] [--dry-run]` regera a partir do banco. Sem `--dry-run`, imprime o que criou, mudou ou deixou igual.
  - Testes: `src/cli/vault.test.ts` (`vault export analyses creates, leaves unchanged and updates notes`, `vault export analyses with problem filters and follows aliases`, `vault export analyses dry-run reports changes without writing`, `vault export analyses without notes configured exits non-zero`, `vault export without analyses flag exits non-zero`, `vault export analyses given a missing vault folder exits non-zero`, `vault export analyses with no evaluations prints a short message`).
- **AC-6**: Uma falha ao escrever no vault não desfaz a avaliação gravada no banco: vira aviso e sugere `lubu vault export`.
  - Testes: `src/cli/eval.test.ts` (`eval given a missing vault folder keeps the saved evaluation and warns`, `eval hint and stress export analyses and warn on write failure`).
- **AC-7**: Propriedades: exportar duas vezes não muda nada; a ordem das avaliações no banco não muda a nota.
  - Testes: `src/notes/analyses.prop.test.ts` (`exporting the same analysis twice reports unchanged on the second write`, `shuffling evaluation order does not change the rendered note`, `analysisPath always stays inside Análises/ with a safe filename`).
- **AC-8**: Ajuda com exemplos, e o parágrafo em `AGENTS.md`, incluindo a nova exceção à regra de escrita.
  - Testes: `src/cli/help.test.ts` (`help vault and help vault export show examples and flags`, `every registered CLI command has examples in lubu help`).

## Out of scope

- Propostas (T27) e o trecho nas notas de técnica (T28).
- Ler de volta as notas para recriar o banco.

## Files owned

- `src/notes/analyses.ts`, `src/notes/write.ts` (escrita atômica, só dentro das pastas permitidas) e testes (`src/notes/write.test.ts`, `src/notes/analyses.test.ts`, `src/notes/analyses.prop.test.ts`)
- `src/cli/notes.ts` (só exportar `requireNotesDir` e `printNotesWarnings` para reuso)
- `src/cli/eval.ts` (só a chamada depois de gravar) e `src/cli/eval.test.ts` (testes da escrita e do aviso em falha)
- `src/cli/vault.ts` e `src/cli/vault.test.ts`, `src/cli/program.ts` (registro), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (parágrafo do comando e regra de escrita)
- `docs/tasks/T26 Análises no vault.md` e `docs/decisions/ADR-T26-1 Analyses notes in the vault.md`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** M. O grosso do trabalho é renderizar os quatro tipos de avaliação de forma estável.
- **Bloquear se:** for preciso mudar o schema das avaliações ou o fluxo do `lubu eval` além da chamada final.
- **Fatia menor aceitável:** só a avaliação estática (`attempt-eval`) e o `vault export`.

## Log

- 2026-12-19: nota criada. Até hoje o banco tem 0 avaliações, então não há o que exportar de antes.
- 2026-12-20: implementada na branch `task/T26-vault-analyses` (base `task/T25-notes-vault`, [[ADR-T26-1]]).
  - `src/notes/write.ts`: `writeVaultFile` e `previewVaultFile` (temporário na mesma pasta + `rename`, confinados às pastas de `allowed`, NFC, `realpath` contra escape por link simbólico, sem tocar em arquivo igual).
  - `src/notes/analyses.ts`: `analysisPath`, `renderProblemAnalysis`, `loadProblemAnalysis`, `exportProblemAnalysis` e `exportAllAnalyses` (alias, rótulos efetivos ADR-T03-3, tentativas mais novas primeiro, avaliações mais antigas primeiro com desempate independente da ordem de inserção, `attempt-eval`/`attempt-hint`/`attempt-stress`, wikilink para armadilhas via T25, cerca de código dinâmica, avaliações inválidas/desconhecidas sem derrubar a exportação).
  - `src/cli/vault.ts`: `lubu vault export --analyses [--problem <id>] [--dry-run]`, registrado em `src/cli/program.ts` e documentado em `src/cli/help.ts`.
  - `src/cli/eval.ts`: chamada final via `tryExportAnalysis` após gravar ou reusar do cache (estática, dica e stress); erro de escrita vira aviso no stderr sugerindo `lubu vault export --analyses`, sem desfazer a avaliação nem mudar o código de saída.
  - Arquivos além do rascunho (permitidos pelo plano): `src/cli/notes.ts` (apenas exportação de `requireNotesDir` e `printNotesWarnings` para reuso) e `src/cli/eval.test.ts` (testes da escrita e do aviso em falha).
  - Desvios: nenhum. No passo de qualidade, `parsePayload` unificou o parse inválido das 3 avaliações e `tryExportAnalysis` passou a chamar `exportAllAnalyses` para evitar ramo morto.
  - Gates: `pnpm typecheck` ok, `pnpm build` ok, `eslint --max-warnings 0` ok nos arquivos tocados, `prettier --check .` ok, `pnpm coverage` ok (158 arquivos, 1216 testes, `src/notes/**` e `src/cli/**` em 100% nas quatro métricas).
  - Checagem manual deixada para o dono: rodar `lubu eval` em uma tentativa real e abrir a nota gerada em `Análises/<site>/<código>.md` no Obsidian.
- 2026-12-20 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
