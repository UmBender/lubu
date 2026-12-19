---
id: T25
title: Vault de notas (leitura)
status: todo
wave: 1
branch: task/T25-notes-vault
depends_on: []
adrs: []
feature:
tutorial:
tags: [task]
---

# T25 Vault de notas (leitura)

## Goal

O lubu passa a conhecer o vault de notas do dono (`~/infos/outros/matematica-cp`), um repositório git separado: o vault guarda as notas e o que o lubu gera, e o lubu gerencia as questões e monta as propostas. Nesta task ele **só lê**. Cada nota com `lubu: [<id>…]` no cabeçalho fica ligada aos nós da taxonomia. O `skills` e o `plan` mostram a nota ao lado de cada nó, e `lubu notes --missing` lista os nós com evidência e sem nota.

Base: [[ADR-T03-1 Topic taxonomy in a versioned YAML file]], [[ADR-T09-1 Skill model on the Codeforces rating scale]] e [[ADR-T10-1 Deterministic study plan and recommendation rules]]. Pede o ADR-T25-1 (o vault: onde fica, a convenção `lubu:`, a divisão de papéis e as regras gerais de escrita que as T26 a T28 vão usar).

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1**: `config.yaml` aceita `notes: <dir>` (com `~` expandido). Sem a chave, nada muda em nenhum comando, e `lubu notes` explica como configurar.
- **AC-2**: O leitor percorre os `*.md` do vault, ignorando pastas que começam com `.`, `Análises/` e `Propostas/`. Lê só o frontmatter YAML. `lubu:` aceita uma string ou uma lista de ids. Devolve o mapa nó → notas, com o caminho relativo ao vault.
- **AC-3**: Um id que não existe na taxonomia, ou que está obsoleto, vira um aviso com a nota e o id, sem derrubar o comando. Um id obsoleto com `replaced_by` liga ao nó novo. Um frontmatter inválido vira aviso e a nota é ignorada.
- **AC-4**: `lubu skills` mostra, em cada nó com nota, o caminho da nota (ou das notas). `lubu plan` faz o mesmo no item `weak-topic`. Sem `notes:` configurado, a saída é idêntica à de hoje.
- **AC-5**: `lubu notes [--missing] [--dimension …] [--min-evidence n]` lista nó → notas. Com `--missing`, lista os nós com evidência no modelo de habilidade e sem nenhuma nota, ordenados pela estimativa mais baixa.
- **AC-6**: Propriedades: a ordem dos arquivos não muda o resultado; ler duas vezes dá o mesmo mapa; nenhum arquivo do vault é aberto para escrita (teste com o vault em pasta temporária só de leitura).
- **AC-7**: Ajuda com exemplos em `src/cli/help.ts`, e o parágrafo em `AGENTS.md`.

## Out of scope

- Escrever no vault (T26, T27 e T28).
- Ler o corpo das notas ou os wikilinks.

## Files owned

- `src/notes/vault.ts`, `src/notes/frontmatter.ts` e testes
- `src/store/config.ts` (só a chave `notes`) e testes
- `src/skills/render.ts`, `src/plan/render.ts` (só a coluna da nota) e testes
- `src/cli/notes.ts`, `src/cli/program.ts` (registro do comando e repasse do vault), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (o parágrafo do comando e a regra do vault)
- `docs/tasks/T25 Vault de notas (leitura).md` e o `ADR-T25-1`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** M. O grosso do trabalho é o leitor e a renderização sem mudar a saída de hoje.
- **Bloquear se:** um teste atual de `skills` ou `plan` precisar mudar a expectativa quando `notes:` não está configurado.
- **Fatia menor aceitável:** AC-1 a AC-3 e AC-5 (o leitor e o `lubu notes`), sem tocar no `skills` e no `plan`.

## Log

- 2026-12-19: nota criada. O vault já existe, com 30 notas que têm `lubu:` no cabeçalho.
