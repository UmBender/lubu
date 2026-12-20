---
id: T25
title: Vault de notas (leitura)
status: done
wave: 1
branch: task/T25-notes-vault
depends_on: []
adrs: [ADR-T25-1]
feature:
tutorial:
tags: [task]
---

# T25 Vault de notas (leitura)

## Goal

O lubu passa a conhecer o vault de notas do dono (`~/infos/outros/matematica-cp`), um repositório git separado: o vault guarda as notas e o que o lubu gera, e o lubu gerencia as questões e monta as propostas. Nesta task ele **só lê**. Cada nota com `lubu: [<id>…]` no cabeçalho fica ligada aos nós da taxonomia. O `skills` e o `plan` mostram a nota ao lado de cada nó, e `lubu notes --missing` lista os nós com evidência e sem nota.

Base: [[ADR-T03-1 Topic taxonomy in a versioned YAML file]], [[ADR-T09-1 Skill model on the Codeforces rating scale]] e [[ADR-T10-1 Deterministic study plan and recommendation rules]]. Pede o ADR-T25-1 (o vault: onde fica, a convenção `lubu:`, a divisão de papéis e as regras gerais de escrita que as T26 a T28 vão usar).

## Spec

Decisões em [[ADR-T25-1 Notes vault linked to the taxonomy]].

- **AC-1**: `config.yaml` aceita `notes: <dir>`; `~` e `~/…` usam o `HOME`, um caminho relativo é relativo à pasta de dados, e `~` sem `HOME` é erro. Sem a chave, nada muda em nenhum comando, e `lubu notes` explica como configurar (a chave e o caminho do `config.yaml`) e sai com erro.
  - `src/store/config.test.ts`: `config given notes accepts the folder`, `notes dir given no notes key returns null`, `notes dir given a tilde path expands it with HOME`, `notes dir given a relative path resolves it against the data folder`, `notes dir given an absolute path keeps it`, `notes dir given a tilde and no HOME throws`.
  - `src/cli/notes.test.ts`: `notes without the notes key explains how to configure it and exits non-zero`, `notes given a tilde folder reads the vault under HOME`.
- **AC-2**: O leitor percorre os `*.md` do vault, ignorando pastas que começam com `.` (em qualquer nível) e `Análises/` e `Propostas/` do topo, e não segue links simbólicos. Lê só o frontmatter YAML (começa na primeira linha `---`, depois de um BOM opcional, e termina na próxima linha `---`; LF ou CRLF). `lubu:` aceita uma string ou uma lista de ids. Devolve o mapa nó → notas (nós na ordem da taxonomia, caminhos relativos ao vault com `/`, em NFC, sem repetição, ordenados por unidade de código). Um `lubu:` num bloco de código do corpo (o `README.md` do vault) é ignorado.
  - `src/notes/frontmatter.test.ts`: `frontmatter given no leading dashes is none`, `frontmatter given an unclosed block is none`, `frontmatter given a block reads the mapping`, `frontmatter given a BOM and CRLF reads the mapping`, `frontmatter given an empty block is an empty mapping`, `lubu ids given a string returns one id`, `lubu ids given a list returns the ids without repeats`, `lubu ids given no lubu key is none`, `lubu ids given a fenced block in the body is none`.
  - `src/notes/vault.test.ts`: `index notes maps each node to its notes sorted by path`, `list vault notes skips dot folders and the top analysis and proposal folders`, `list vault notes skips symbolic links`, `list vault notes normalizes names to NFC`, `read vault given a missing folder throws naming it`, `read vault given a file instead of a folder throws naming it`.
- **AC-3**: Um id que não existe na taxonomia, ou que está obsoleto, vira um aviso com a nota e o id, sem derrubar o comando. Um id obsoleto com `replaced_by` liga ao nó novo. Um frontmatter inválido (YAML inválido ou que não é um mapa) ou um `lubu:` que não é string nem lista de strings vira aviso e a nota é ignorada.
  - `src/notes/frontmatter.test.ts`: `frontmatter given invalid YAML is invalid`, `frontmatter given a list instead of a mapping is invalid`, `lubu ids given a number or a mixed list is invalid`.
  - `src/notes/vault.test.ts`: `index notes given an unknown id warns with the note and the id`, `index notes given an obsolete id warns and links its replacement`, `index notes given an obsolete id without replacement only warns`, `index notes given invalid frontmatter warns and skips the note`.
  - `src/cli/notes.test.ts`: `notes given a vault lists nodes and prints warnings on stderr`.
- **AC-4**: `lubu skills` (`subject` e `idea`) mostra, em cada nó com nota, uma linha a mais depois das linhas do nó, recuada como o `check:`: `nota: <caminho>` (ou `notas: a · b`). `lubu plan` faz o mesmo no item `weak-topic`, depois do motivo (os outros tipos nunca). Sem `notes:` configurado, a saída é idêntica à de hoje; um vault que falta vira aviso no stderr e a saída também não muda.
  - `src/skills/render.test.ts`: `render given notes adds a note line after the node lines`, `render without notes keeps the output unchanged`.
  - `src/plan/render.test.ts`: `render pending plan given notes adds the note line only to weak-topic items`, `render generated plan given notes adds the note line only to weak-topic items`.
  - `src/cli/notes.test.ts`: `skills given a vault adds only note lines to the output`, `skills given a missing notes folder warns and keeps the output`, `plan given a missing notes folder warns and keeps the output`, `plan given a vault adds the note to weak-topic items`.
- **AC-5**: `lubu notes [--missing] [--dimension subject|idea|pitfall] [--min-evidence n]` lista nó → notas (padrão `subject`, árvore recuada como no `skills`). Com `--missing` (só `subject` e `idea`), calcula o modelo de habilidade na hora sem gravar retrato, e lista os nós com evidência ≥ `--min-evidence` (padrão 1) e sem nenhuma nota, da estimativa mais baixa para a mais alta (empate pelo id). Uma pasta configurada que não existe é erro com o nome dela.
  - `src/cli/notes.test.ts`: `notes given a missing folder exits non-zero naming it`, `notes given an empty vault says no node has a note`, `notes missing lists nodes with evidence and no note from the lowest estimate`, `notes missing saves no snapshot`, `notes missing given the pitfall dimension exits non-zero`, `notes missing given every node with a note says so`.
- **AC-6**: Propriedades: a ordem dos arquivos não muda o resultado; ler duas vezes dá o mesmo mapa; nenhum arquivo do vault é aberto para escrita (teste com o vault em pasta temporária só de leitura).
  - `src/notes/vault.prop.test.ts`: `index notes given any file order returns the same index`, `index notes given the same files twice returns the same index`, `lubu ids given any id list written as frontmatter reads it back`.
  - `src/notes/vault.test.ts`: `read vault given a read-only vault reads it twice and leaves it unchanged`.
- **AC-7**: Ajuda com exemplos em `src/cli/help.ts`, e o parágrafo em `AGENTS.md` (comando e regra do vault).
  - `src/cli/help.test.ts`: `help notes shows --missing and the notes key`, e o teste existente `every registered CLI command has examples in lubu help`.

## Out of scope

- Escrever no vault (T26, T27 e T28).
- Ler o corpo das notas ou os wikilinks.

## Files owned

- `src/notes/vault.ts`, `src/notes/frontmatter.ts` e testes
- `src/store/config.ts` (só a chave `notes`) e testes
- `src/skills/render.ts`, `src/plan/render.ts` (só a coluna da nota) e testes
- `src/cli/notes.ts`, `src/cli/program.ts` (registro do comando e repasse do vault), `src/cli/help.ts`, `src/cli/help.test.ts`
- `src/cli/notes.test.ts` (testes de CLI do `notes` e da nota no `skills`/`plan`; *Policies* do batch)
- `vitest.config.ts` (só o limiar novo de `src/notes/**`; *Policies* do batch)
- `AGENTS.md` (o parágrafo do comando e a regra do vault)
- `docs/tasks/T25 Vault de notas (leitura).md` e o `ADR-T25-1`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** M. O grosso do trabalho é o leitor e a renderização sem mudar a saída de hoje.
- **Bloquear se:** um teste atual de `skills` ou `plan` precisar mudar a expectativa quando `notes:` não está configurado.
- **Fatia menor aceitável:** AC-1 a AC-3 e AC-5 (o leitor e o `lubu notes`), sem tocar no `skills` e no `plan`.

## Log

- 2026-12-19: nota criada. O vault já existe, com 30 notas que têm `lubu:` no cabeçalho.
- 2026-12-19: spec final e ADR-T25-1 (batch). UNATTENDED CHOICE: um caminho relativo em `notes:` é relativo à pasta de dados (a do `config.yaml`), não à pasta atual. UNATTENDED CHOICE: um frontmatter sem a linha `---` de fechamento conta como sem frontmatter, sem aviso (como no Obsidian). UNATTENDED CHOICE: `--missing` só vale para `subject` e `idea` (armadilhas não têm estimativa para ordenar); `--dimension pitfall` sem `--missing` lista as notas das armadilhas. UNATTENDED CHOICE: a linha da nota fica no fim do bloco do nó (`skills`, depois do `check:`) e do item (`plan`, depois do motivo), com `nota:`/`notas:`; o `skills --dimension pitfall` não ganha a linha (a renderização é de `src/skills/pitfalls.ts`, fora dos *Files owned*). UNATTENDED CHOICE: o `skills` passa a ler o `config.yaml`; um `config.yaml` inválido derruba o comando como já derrubava o `plan`.
- 2026-12-19: implementação (batch), todos os AC com testes. Leitor em `src/notes/frontmatter.ts` (frontmatter e `lubu:`) e `src/notes/vault.ts` (percurso, índice nó → notas, avisos, `formatNoteRefs`, `compareCodeUnits`), usado pelo `lubu notes` (`src/cli/notes.ts`) e, por `notesForReport`, pelo `skills` e pelo `plan`. O `plan` agora trata `--skip` antes de `--dry-run` (as duas juntas já eram recusadas antes, então nada muda) para só ler o vault quando vai imprimir itens. Os tipos `notes?` dos renderizadores aceitam `undefined` explícito, para o `program.ts` não ganhar ramos novos.
- 2026-12-19: nenhum teste existente de `skills` ou `plan` mudou de expectativa; só ganhou `["notes"]` a lista do teste `help for each command includes usage and examples matching --help` (extensão, não afrouxamento). Os testes de CLI do `plan` com nota usam itens gravados direto em `plan_item`, porque as fixtures dos judges não geram item `weak-topic` (pede evidência ≥ 10).
- 2026-12-19: um teste exploratório descartável (`src/cli/zz-explore.test.ts`, para ver a saída das fixtures) não pôde ser apagado no batch (`rm` negado); ficou no stash `batch-T25-2026-12-19-scratch-explore` e pode ser descartado com `git stash drop`.
- 2026-12-19: gates no último commit: `pnpm check` verde (154 arquivos, 1181 testes), `pnpm coverage` verde (`src/notes/**` novo em 100% nas quatro métricas; `src/cli/**` e `src/store/**` seguem em 100%), `pnpm test:fuzz` verde. Verificação manual para o dono: pôr `notes:` no `config.yaml` real e rodar `lubu notes --missing`.
- 2026-12-20 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
