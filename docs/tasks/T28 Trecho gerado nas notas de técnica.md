---
id: T28
title: Trecho gerado nas notas de técnica
status: done
wave: 3
branch: task/T28-vault-note-block
depends_on: [T25, T26]
adrs: [ADR-T28-1]
feature:
tutorial:
tags: [task]
---

# T28 Trecho gerado nas notas de técnica

## Goal

Nas notas do dono que têm `lubu:` no cabeçalho, o lubu mantém um único trecho entre `<!-- lubu:start -->` e `<!-- lubu:end -->`. O trecho mostra, para cada nó da nota, a estimativa de habilidade, os problemas resolvidos (com link para a análise) e os erros recorrentes. É a única escrita do lubu em notas que não são dele.

Base: ADR-T25-1, ADR-T26-1, [[ADR-T09-1 Skill model on the Codeforces rating scale]] e [[ADR-T07e-1 Recurring pitfalls from evaluations]]. Pede o ADR-T28-1 (o trecho gerado: marcadores, onde ele entra, o que fazer quando a nota é editada à mão).

## Spec (final — [[ADR-T28-1]])

- **AC-1**: `lubu vault export --notes [--dry-run]` atualiza o trecho em cada nota com `lubu:`. Uma nota sem marcadores ganha o trecho no fim, depois de uma linha em branco. O conteúdo fora dos marcadores fica byte a byte igual, inclusive o frontmatter, o BOM, o final de linha (LF ou CRLF) e a presença ou ausência de quebra final. Edições manuais dentro dos marcadores são sobrescritas sem aviso.
  - Testes: `src/notes/block.test.ts` (`spliceLubuBlock appends a blank line and block preserving LF, CRLF, BOM and final newline`, `spliceLubuBlock replaces only the text between markers leaving outside bytes identical`), `src/cli/vault.test.ts` (`vault export notes updates notes, overwrites edits inside markers and supports dry-run`, `vault export analyses and notes together links freshly exported analyses`), `tests/vault-notes.test.ts` (`lubu vault export --notes updates technique notes through the real binary`).
- **AC-2**: O trecho tem, por nó: nome e id, a estimativa e a incerteza do último `skill_estimate` (ou "sem estimativa"), até N problemas resolvidos (com AC e rótulo efetivo primary ou secondary segundo ADR-T03-3), os mais recentes primeiro, com link para `Análises/…` quando existir no vault, e as armadilhas `pit-*` vistas nas avaliações `attempt-eval` desses problemas. N vem de `config.yaml` (`notes_block: {problems: 10}`).
  - Testes: `src/notes/block.test.ts` (`renderNoteBlock renders estimate, solved problems with analysis links and pitfalls`, `renderNoteBlock renders sem estimativa and empty sections when absent`, `loadNoteBlockData picks latest skill estimate, effective labels, newest N solved problems and attempt pitfalls`, `notes_block config defaults to problems 10 and auto false and validates values`).
- **AC-3**: Recusa a nota inteira, sem escrever e nomeando o arquivo, quando há marcadores repetidos, um marcador sem o par, fechamento antes da abertura, marcador dentro de bloco de código cercado (```` ``` ```` ou `~~~`), marcador no frontmatter ou bloco de código não fechado ao anexar.
  - Testes: `src/notes/block.test.ts` (`spliceLubuBlock refuses duplicate, unmatched, reversed, frontmatter and fenced-code markers`), `src/cli/vault.test.ts` (`vault export notes refuses malformed notes naming the file and leaves them byte-identical`).
- **AC-4**: Escrita atômica (temporário + `rename`), e só quando o trecho muda (não altera `mtime` quando igual). Não toca em notas sem `lubu:`, nem em nada de `Análises/` e `Propostas/`, nem em pastas ocultas ou links simbólicos. Nunca roda `git`.
  - Testes: `src/notes/block.test.ts` (`writeOwnerNote writes atomically, preserves unchanged mtime and refuses unsafe paths`, `exportNoteBlocks skips notes without lubu, dot folders, lubu folders and symlinks`).
- **AC-5**: `lubu skills` sem `--dry-run` chama a mesma atualização no fim, quando `notes:` está configurado e `notes_block.auto` é `true` (padrão `false`). Com falha ou nota recusada, avisa no stderr sem falhar o `lubu skills`.
  - Testes: `src/cli/program.test.ts` (`skills updates technique notes when notes_block.auto is true and not dry-run`, `skills does not touch notes when notes_block.auto is false or dry-run or pitfall`, `skills warns without failing when auto note update refuses a note or cannot write`).
- **AC-6**: Propriedades: aplicar duas vezes dá o mesmo arquivo; para qualquer texto fora dos marcadores (fast-check, inclusive marcadores falsos em código), o texto sai igual (ou a nota é recusada e fica byte a byte igual).
  - Testes: `src/notes/block.prop.test.ts` (`applying spliceLubuBlock twice produces identical bytes`, `for any text outside markers including fake markers in fenced code, outside bytes never change`).
- **AC-7**: Ajuda com exemplos e o parágrafo em `AGENTS.md`.
  - Testes: `src/cli/help.test.ts` (`help vault, help vault export and help skills document --notes and notes_block`, `every registered CLI command has examples in lubu help`).

## Out of scope

- Editar qualquer coisa fora dos marcadores, criar notas novas para nós sem nota (isso é o `lubu notes --missing` da T25) e ler o trecho de volta.

## Files owned

- `src/notes/block.ts` e testes (`src/notes/block.test.ts` e `src/notes/block.prop.test.ts`)
- `src/notes/vault.ts` (só exportar `walkVault` e `VaultEntry` para reuso)
- `src/store/config.ts` (só `notes_block`)
- `src/cli/vault.ts` e `src/cli/vault.test.ts` (`--notes` e testes)
- `src/cli/program.ts` (repasse no `skills`) e `src/cli/program.test.ts` (testes do `auto` no `skills`)
- `src/cli/help.ts`, `src/cli/help.test.ts`
- `tests/vault-notes.test.ts` (teste CLI do `lubu vault export --notes` em pasta temporária)
- `AGENTS.md` (parágrafo e regra de escrita)
- `docs/tasks/T28 Trecho gerado nas notas de técnica.md` e `docs/decisions/ADR-T28-1 Generated block in technique notes.md`

## Subtasks (one commit each)

- [x] spec
- [x] tests
- [x] models
- [x] behaviour
- [x] quality
- [x] docs

## Notas para o batch

- **Tamanho:** M. O grosso do trabalho é a propriedade de não tocar fora dos marcadores.
- **Bloquear se:** sempre que uma decisão mudar o que o lubu pode escrever em notas do dono: isso exige o dono presente.
- **Fatia menor aceitável:** AC-1 a AC-4, sem o `auto` no `skills`.

## Log

- 2026-12-19: nota criada.
- 2026-12-20: implementada na branch `task/T28-vault-note-block` (base `task/T26-vault-analyses`, [[ADR-T28-1]]).
  - `src/notes/block.ts`: `spliceLubuBlock` (preservação byte a byte fora dos marcadores `<!-- lubu:start -->` e `<!-- lubu:end -->`, LF/CRLF, BOM, quebra final, recusa inteira em marcadores duplicados, sem par, invertidos, no frontmatter, em código cercado ```` ``` ````/`~~~` ou cerca aberta ao anexar), `renderNoteBlock` (títulos e rótulos em português, ids em inglês, sem hora atual), `loadNoteBlockData` (último `skill_estimate`, problemas com AC e rótulos efetivos ADR-T03-3 mais recentes primeiro com link para `Análises/<site>/<code>.md` quando existir no vault, armadilhas `pit-*` das avaliações `attempt-eval` mais recentes por tentativa), `writeOwnerNote` (escrita atômica em nota existente do dono, confinamento no caminho real do vault, sem tocar em `mtime` quando igual, sem `git`) e `exportNoteBlocks`.
  - `src/store/config.ts`: schema e resolução de `notes_block: {problems: 10, auto: false}`.
  - `src/cli/vault.ts`: flag `--notes` em `lubu vault export` (combinável com `--analyses`, suporte a `--dry-run`, deduplicação de avisos e saída não zero listando notas recusadas).
  - `src/cli/program.ts`: atualização automática ao final de `lubu skills` (sem `--dry-run` e fora de `--dimension pitfall`) quando `notes:` está configurado e `notes_block.auto` é `true`; notas recusadas ou falhas de escrita viram aviso no stderr sem falhar `lubu skills`.
  - `src/cli/help.ts` e `AGENTS.md`: ajuda com exemplos e emenda à regra de escrita do vault.
  - Arquivos além do rascunho (permitidos pelas políticas do plano): `src/notes/vault.ts` (apenas exportação de `walkVault` e `VaultEntry` para reuso), `src/cli/vault.test.ts`, `src/cli/program.test.ts` e `tests/vault-notes.test.ts` (testes CLI e de integração).
  - Desvios: nenhum. Dois ajustes de teste foram registrados em commits `test(T28)` próprios: o nome do nó `math` na taxonomia (`Matemática`) em `src/cli/program.test.ts`, e a verificação da quebra de linha final real da entrada gerada em `src/notes/block.prop.test.ts` (encontrado no fuzz de 20.000 casos).
  - Gates: `pnpm check` ok (typecheck, `eslint --max-warnings 0`, `prettier --check .`, 161 arquivos / 1240 testes, `pnpm build`), `pnpm coverage` ok (`src/notes/**`, `src/cli/**` e `src/store/**` em 100% nas quatro métricas), fuzz de 20.000 execuções em `src/notes/block.prop.test.ts` ok.
  - Checagem manual deixada para o dono: rodar `lubu vault export --notes --dry-run`, depois `lubu vault export --notes`, e revisar o `git diff` no vault.
- 2026-12-20 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
