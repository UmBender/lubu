---
id: T28
title: Trecho gerado nas notas de técnica
status: todo
wave: 3
branch: task/T28-vault-note-block
depends_on: [T25, T26]
adrs: []
feature:
tutorial:
tags: [task]
---

# T28 Trecho gerado nas notas de técnica

## Goal

Nas notas do dono que têm `lubu:` no cabeçalho, o lubu mantém um único trecho entre `<!-- lubu:start -->` e `<!-- lubu:end -->`. O trecho mostra, para cada nó da nota, a estimativa de habilidade, os problemas resolvidos (com link para a análise) e os erros recorrentes. É a única escrita do lubu em notas que não são dele.

Base: ADR-T25-1, ADR-T26-1, [[ADR-T09-1 Skill model on the Codeforces rating scale]] e [[ADR-T07e-1 Recurring pitfalls from evaluations]]. Pede o ADR-T28-1 (o trecho gerado: marcadores, onde ele entra, o que fazer quando a nota é editada à mão).

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1**: `lubu vault export --notes [--dry-run]` atualiza o trecho em cada nota com `lubu:`. Uma nota sem marcadores ganha o trecho no fim, depois de uma linha em branco. O conteúdo fora dos marcadores fica byte a byte igual, inclusive o frontmatter e o final de linha.
- **AC-2**: O trecho tem, por nó: nome e id, a estimativa e a incerteza do último `skill_estimate` (ou "sem estimativa"), até N problemas resolvidos, os mais recentes primeiro, com link para `Análises/…` quando existir, e as armadilhas `pit-*` vistas nesses problemas. N vem de `config.yaml` (`notes_block: {problems: 10}`).
- **AC-3**: Recusa a nota inteira, sem escrever e nomeando o arquivo, quando há marcadores repetidos, um marcador sem o par ou um marcador dentro de bloco de código.
- **AC-4**: Escrita atômica, e só quando o trecho muda. Não toca em notas sem `lubu:` nem em nada de `Análises/` e `Propostas/`. Nunca roda `git`.
- **AC-5**: `lubu skills` sem `--dry-run` chama a mesma atualização no fim, quando `notes:` está configurado e `notes_block.auto` é `true` (padrão `false`).
- **AC-6**: Propriedades: aplicar duas vezes dá o mesmo arquivo; para qualquer texto fora dos marcadores (fast-check, inclusive marcadores falsos em código), o texto sai igual.
- **AC-7**: Ajuda com exemplos e o parágrafo em `AGENTS.md`.

## Out of scope

- Editar qualquer coisa fora dos marcadores, criar notas novas para nós sem nota (isso é o `lubu notes --missing` da T25) e ler o trecho de volta.

## Files owned

- `src/notes/block.ts` e testes (`*.test.ts` e `*.prop.test.ts`)
- `src/store/config.ts` (só `notes_block`), `src/cli/vault.ts`, `src/cli/program.ts` (repasse no `skills`), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (parágrafo e regra de escrita)
- `docs/tasks/T28 Trecho gerado nas notas de técnica.md` e o `ADR-T28-1`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** M. O grosso do trabalho é a propriedade de não tocar fora dos marcadores.
- **Bloquear se:** sempre que uma decisão mudar o que o lubu pode escrever em notas do dono: isso exige o dono presente.
- **Fatia menor aceitável:** AC-1 a AC-4, sem o `auto` no `skills`.

## Log

- 2026-12-19: nota criada.
