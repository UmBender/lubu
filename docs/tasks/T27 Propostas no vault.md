---
id: T27
title: Propostas no vault
status: todo
wave: 2
branch: task/T27-vault-proposals
depends_on: [T25]
adrs: []
feature:
tutorial:
tags: [task]
---

# T27 Propostas no vault

## Goal

Cada plano gravado pelo `lubu plan --new` vira uma nota do vault, `Propostas/<AAAA-MM-DD>.md`, com os itens marcáveis. Ao rodar `lubu plan` de novo, o lubu reconcilia as conclusões e atualiza a mesma nota.

Base: [[ADR-T10-1 Deterministic study plan and recommendation rules]], [[ADR-T10-2 Review by failure or slow solve and new problems first]] e o ADR-T25-1. Pode emendar o ADR-T26-1 (regra de escrita), sem ADR próprio, se o formato seguir o das análises.

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1**: Com `notes:` configurado, `lubu plan --new` escreve `Propostas/<data de created_at>.md`. Se já houver uma nota dessa data, acrescenta um sufixo (`-2`, `-3`…), sem sobrescrever outra proposta. `--dry-run` não escreve.
- **AC-2**: O frontmatter tem `generated_by: lubu`, `generator_version`, a data e os ids dos itens. Há um item por linha, como caixa de seleção, com o tipo, o problema (nome e link), o nó, o motivo, o prazo e, quando existir, wikilinks para a nota do nó (T25) e a análise do problema (T26). No fim vêm as armadilhas recorrentes que o `plan` já imprime.
- **AC-3**: `lubu plan` sem flags, depois de reconciliar, marca os itens `done` (com a data e a tentativa) e `skipped`, e marca como expirados os itens de um plano trocado por `--new`. Ele só reescreve notas de proposta cujo frontmatter tenha `generated_by: lubu`.
- **AC-4**: A nota é inteira do lubu e a escrita é atômica. Regerar com os mesmos dados dá bytes idênticos. Marcar uma caixa à mão no Obsidian **não** muda o banco; a nota diz isso no cabeçalho.
- **AC-5**: `lubu vault export --proposals` regera todas as propostas a partir de `plan_item`.
- **AC-6**: Propriedades: reconciliar duas vezes não muda nada; a nota de um plano antigo nunca ganha item de outro plano.
- **AC-7**: Ajuda com exemplos e o parágrafo em `AGENTS.md`.

## Out of scope

- Ler as caixas marcadas no Obsidian de volta para o banco.
- Mudar a mistura ou as regras do plano.

## Files owned

- `src/notes/proposals.ts` e testes
- `src/plan/render.ts` (reuso do motivo), `src/cli/program.ts` (chamada no `plan` e no `vault export`), `src/cli/vault.ts`, `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (o parágrafo do `plan`)
- `docs/tasks/T27 Propostas no vault.md`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** S a M.
- **Bloquear se:** a T26 ainda não tiver criado `src/notes/write.ts`. Nesse caso, criar aqui com o mesmo contrato e avisar no *Log*.
- **Fatia menor aceitável:** AC-1, AC-2 e AC-5, sem a reconciliação na nota.

## Log

- 2026-12-19: nota criada. Até hoje o banco tem 0 itens de plano.
