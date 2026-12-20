---
id: T27
title: Propostas no vault
status: done
wave: 2
branch: task/T27-vault-proposals
depends_on: [T25]
adrs: [ADR-T27-1]
feature:
tutorial:
tags: [task]
---

# T27 Propostas no vault

## Goal

Cada plano gravado pelo `lubu plan --new` vira uma nota do vault, `Propostas/<AAAA-MM-DD>.md`, com os itens marcáveis. Ao rodar `lubu plan` de novo, o lubu reconcilia as conclusões e atualiza a mesma nota.

Base: [[ADR-T10-1 Deterministic study plan and recommendation rules]], [[ADR-T10-2 Review by failure or slow solve and new problems first]], [[ADR-T25-1 Notes vault linked to the taxonomy]] e [[ADR-T26-1 Analyses notes in the vault]]. Decisões emendando ADR-T26-1 registradas em [[ADR-T27-1 Proposals notes in the vault]].

## Spec

- **AC-1**: Com `notes:` configurado, `lubu plan --new` escreve `Propostas/<data de created_at>.md`. Se já houver uma nota dessa data (comparação NFC, gerada ou manual), acrescenta um sufixo (`-2`, `-3`…), sem sobrescrever outra proposta. `--dry-run` não escreve.
  - Tests (`src/notes/proposals.test.ts`):
    - `nextProposalPath given free date returns date file name`
    - `nextProposalPath given occupied dates picks next numeric suffix`
    - `nextProposalPath treats NFD and NFC names as the same file`
    - `exportNewProposal writes Propostas/<date>.md and appends suffix without overwriting another proposal`
    - `exportNewProposal with dryRun true does not write`
  - Tests (`src/cli/program.test.ts`):
    - `plan --new with notes configured writes proposal note and dry-run does not`
- **AC-2**: O frontmatter tem `generated_by: lubu`, `generator_version`, `date` e `item_ids`. Há um item por linha, como caixa de seleção, com o tipo, o problema (nome e link), o nó, o motivo, o prazo e, quando existir, wikilinks para a nota do nó (T25) e a análise do problema (T26). No fim vêm as armadilhas recorrentes que o `plan` já imprime (reutilizando `formatPitfallStat` de `src/plan/render.ts`, com rótulos em português).
  - Tests (`src/notes/proposals.test.ts`):
    - `renderProposalNote includes frontmatter generated_by, generator_version, date and item_ids`
    - `renderProposalNote renders each item as a checkbox with kind, problem link, node, reason, due date, node note wikilink and analysis wikilink`
    - `renderProposalNote omits wikilinks when node note or analysis note is missing`
    - `renderProposalNote renders recurring pitfalls footer in Portuguese`
    - `renderProposalNote omits recurring pitfalls section when none exist`
- **AC-3**: `lubu plan` sem flags, depois de reconciliar, marca os itens `done` (com a data e a tentativa) e `skipped` (`lubu plan --skip`), e marca como expirados os itens de um plano trocado por `--new`. A nota é localizada pelos `item_ids` do frontmatter (nunca pelo nome do arquivo), e só notas com `generated_by: lubu` são reescritas. Falha de escrita no vault depois de salvar no banco vira aviso no stderr sugerindo `lubu vault export --proposals`, sem desfazer o banco nem falhar o comando.
  - Tests (`src/notes/proposals.test.ts`):
    - `renderProposalNote marks done with date and attempt, skipped, and expired items`
    - `syncExistingProposals rewrites generated_by lubu notes after reconcile and skip`
    - `syncExistingProposals leaves manual notes without generated_by lubu untouched`
    - `exportNewProposal rewrites previous proposal note with expired items`
    - `syncExistingProposals finds a renamed or suffixed proposal by frontmatter item_ids`
  - Tests (`src/cli/program.test.ts`):
    - `plan without flags reconciles completions and updates the proposal note`
    - `plan --skip updates the proposal note`
    - `plan --new expires previous plan note and writes a new one`
    - `plan with failing vault write warns on stderr and still exits zero`
- **AC-4**: A nota é inteira do lubu e a escrita é atômica via `writeVaultFile` com `allowed = ["Propostas"]`. Regerar com os mesmos dados dá bytes idênticos (o cálculo de armadilhas usa `fixedClock(Date.parse(plan.createdAt))`, nunca o relógio atual). Marcar uma caixa à mão no Obsidian **não** muda o banco; a nota diz isso no cabeçalho.
  - Tests (`src/notes/proposals.test.ts`):
    - `renderProposalNote header explains that ticking boxes does not change the database`
    - `renderProposalNote given the same data produces identical bytes`
    - `exportNewProposal writes atomically inside Propostas and never touches an unchanged file`
    - `exportAllProposals overwrites hand-ticked checkboxes inside a generated_by lubu note without modifying the database`
- **AC-5**: `lubu vault export --proposals` regera todas as propostas a partir de `plan_item` (atualizando primeiro as notas `generated_by: lubu` existentes e exportando os itens ainda não cobertos, agrupados por `(created_at, generator_version)`). Sem `notes:`, sai com código não zero. `--problem` só funciona com `--analyses`.
  - Tests (`src/notes/proposals.test.ts`):
    - `exportAllProposals exports every plan grouped from plan_item with suffixed dates`
    - `exportAllProposals with dryRun true previews created, changed and unchanged without writing`
  - Tests (`src/cli/vault.test.ts`):
    - `vault export proposals creates, leaves unchanged and updates notes`
    - `vault export proposals dry-run reports changes without writing`
    - `vault export proposals without notes configured exits non-zero`
    - `vault export proposals with no plan items prints a short message`
    - `vault export proposals rejects --problem flag`
    - `vault export analyses and proposals exports both in one run`
- **AC-6**: Propriedades: reconciliar duas vezes não muda nada; a nota de um plano antigo nunca ganha item de outro plano; renderização é independente da ordem de entrada dos itens; `nextProposalPath` nunca colide com um caminho existente.
  - Tests (`src/notes/proposals.prop.test.ts`):
    - `syncExistingProposals is idempotent across repeated runs`
    - `syncExistingProposals never adds items from another plan into an old proposal note`
    - `renderProposalNote produces identical bytes regardless of input item order`
    - `nextProposalPath never returns a path already present in the existing set`
- **AC-7**: Ajuda com exemplos (`lubu help plan`, `lubu help vault`, `lubu help vault export`) e os parágrafos de `plan` e `vault export` em `AGENTS.md`.
  - Tests (`src/cli/help.test.ts`):
    - `help vault and help vault export show examples and flags`
    - `help plan mentions proposal notes in the vault`

## Out of scope

- Ler as caixas marcadas no Obsidian de volta para o banco.
- Mudar a mistura ou as regras do plano.

## Files owned

- `src/notes/proposals.ts`, `src/notes/proposals.test.ts`, `src/notes/proposals.prop.test.ts`
- `src/plan/render.ts` (exporta `formatPitfallStat`)
- `src/cli/program.ts` (sincronização no `plan`, `plan --new`, `plan --skip`), `src/cli/program.test.ts` (testes de `plan` com vault)
- `src/cli/vault.ts` (`--proposals`), `src/cli/vault.test.ts` (testes de `vault export --proposals`)
- `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (parágrafos de `plan` e `vault export`)
- `docs/decisions/ADR-T27-1 Proposals notes in the vault.md`
- `docs/tasks/T27 Propostas no vault.md`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** S a M.
- **Bloquear se:** a T26 ainda não tiver criado `src/notes/write.ts`. (T26 já está na branch base `task/T26-vault-analyses`.)
- **Fatia menor aceitável:** AC-1, AC-2 e AC-5, sem a reconciliação na nota.

## Log

- 2026-12-19: nota criada. Até hoje o banco tem 0 itens de plano.
- 2026-12-20: spec detalhado e ADR-T27-1 escrito (branch `task/T27-vault-proposals`, base `task/T26-vault-analyses`). `src/notes/write.ts` já existe (T26). `UNATTENDED CHOICE:` armadilhas recorrentes da proposta usam `fixedClock(Date.parse(plan.createdAt))` para manter determinismo byte a byte (ADR-T27-1).
- 2026-12-20: testes, modelos e implementação concluídos (`src/notes/proposals.ts`, `formatPitfallStat` exportado em `src/plan/render.ts`, `lubu vault export --proposals` em `src/cli/vault.ts`, sincronização em `lubu plan` / `--skip` / `--new` em `src/cli/program.ts`, ajuda e `AGENTS.md`).
- 2026-12-20: gates verdes: `pnpm check` (typecheck, eslint `--max-warnings 0`, prettier, 160 arquivos / 1253 testes, build), `pnpm coverage` (`src/notes/**` e `src/cli/**` em 100% nas quatro métricas) e `pnpm test:fuzz` (43 arquivos / 95 testes de propriedade).
- 2026-12-20: status movido para `review`. Conferência manual pendente para o dono: rodar `lubu plan --new`, abrir a nota em `Propostas/` no Obsidian e rodar `lubu plan` depois de um AC.
- 2026-12-20 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
