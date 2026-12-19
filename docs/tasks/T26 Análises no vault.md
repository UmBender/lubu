---
id: T26
title: Análises no vault
status: todo
wave: 2
branch: task/T26-vault-analyses
depends_on: [T25]
adrs: []
feature:
tutorial:
tags: [task]
---

# T26 Análises no vault

## Goal

Toda avaliação gravada pelo `lubu eval` (estática, com verificação, stress ou dica) também fica no vault, numa nota por problema: `Análises/<site>/<código>.md`. O banco continua sendo a referência do lubu, e o vault é a cópia durável e legível. `lubu vault export --analyses` regera todas as notas a partir do banco.

Base: [[ADR-T07a-1 Static attempt evaluator with socratic feedback and claude runner]], [[ADR-T07c-1 Stress test and counterexample in lubu eval]], [[ADR-T07d-1 Progressive Socratic hints in lubu eval]], [[ADR-0002 Local-first, agents only through CLI with structured output]] e [[ADR-0003 Personal and third-party data]]. Pede o ADR-T26-1 (formato da nota e primeira escrita fora do `~/comp`), que emenda a regra de escrita do `AGENTS.md`.

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1**: Com `notes:` configurado, depois de gravar `evaluation`, o `lubu eval` escreve `Análises/<site>/<código>.md` (o `<site>:<code>` do problema, já resolvido pelo alias). O nome e a URL do problema vão no frontmatter, com `generated_by: lubu`, o id do problema e os nós dos rótulos. Sem `notes:`, nada é escrito. `--dry-run` não escreve.
- **AC-2**: A nota tem uma seção por tentativa avaliada, da mais nova para a mais antiga, com o veredicto, a data, o arquivo do `~/comp` (com o commit, se houver) e cada avaliação: resumo, complexidade de tempo e de espaço, gargalos, armadilhas (`pit-*` como wikilink para a nota do nó, se existir pela T25), brechas do writeup, perguntas socráticas, dicas dadas e contraexemplo do stress (seed, tamanho, entrada mínima). Cada avaliação registra o agente, o modelo, a versão do prompt e a data.
- **AC-3**: A nota é inteira do lubu: regerar com os mesmos dados produz bytes idênticos. A escrita é feita por arquivo temporário e `rename`. O lubu nunca escreve fora de `Análises/` nessa task, e nunca roda `git` no vault.
- **AC-4**: Do enunciado vai só o link e o resumo já guardado (ADR-0003). Sem código de terceiros. O código do dono só aparece em trechos que o agente citou como evidência.
- **AC-5**: `lubu vault export --analyses [--problem <id>] [--dry-run]` regera a partir do banco. Sem `--dry-run`, imprime o que criou, mudou ou deixou igual.
- **AC-6**: Uma falha ao escrever no vault não desfaz a avaliação gravada no banco: vira aviso e sugere `lubu vault export`.
- **AC-7**: Propriedades: exportar duas vezes não muda nada; a ordem das avaliações no banco não muda a nota.
- **AC-8**: Ajuda com exemplos, e o parágrafo em `AGENTS.md`, incluindo a nova exceção à regra de escrita.

## Out of scope

- Propostas (T27) e o trecho nas notas de técnica (T28).
- Ler de volta as notas para recriar o banco.

## Files owned

- `src/notes/analyses.ts`, `src/notes/write.ts` (escrita atômica, só dentro das pastas permitidas) e testes
- `src/cli/eval.ts` (só a chamada depois de gravar), `src/cli/vault.ts`, `src/cli/program.ts` (registro), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (parágrafo do comando e regra de escrita)
- `docs/tasks/T26 Análises no vault.md` e o `ADR-T26-1`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** M. O grosso do trabalho é renderizar os quatro tipos de avaliação de forma estável.
- **Bloquear se:** for preciso mudar o schema das avaliações ou o fluxo do `lubu eval` além da chamada final.
- **Fatia menor aceitável:** só a avaliação estática (`attempt-eval`) e o `vault export`.

## Log

- 2026-12-19: nota criada. Até hoje o banco tem 0 avaliações, então não há o que exportar de antes.
