---
id: ADR-T27-1
title: Proposals notes in the vault
status: accepted
kind: decision
date: 2026-12-20
task: T27
builds_on: [ADR-T10-1, ADR-T10-2, ADR-T25-1, ADR-T26-1]
amends: [ADR-T26-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T27-1 Proposals notes in the vault

## Context

Com a T25 e a T26, o lubu lê as notas de técnicas do vault e escreve notas
em `Análises/` via `src/notes/write.ts`. A T27 estende a mesma regra de
escrita atômica para `Propostas/`: cada plano gravado por `lubu plan --new`
vira uma nota com caixas de seleção em `Propostas/<AAAA-MM-DD>.md`, e
`lubu plan` / `lubu plan --skip` / `lubu plan --new` /
`lubu vault export --proposals` mantêm as notas sincronizadas com `plan_item`.

## Decision

- **Emenda ao ADR-T26-1 (escopo de escrita no vault):** além de `Análises/`,
  o lubu passa a escrever em `Propostas/` do vault quando `notes:` está
  configurado, sempre via `writeVaultFile` / `previewVaultFile` de
  `src/notes/write.ts` com `allowed = ["Propostas"]`, atômico e sem `git`.
- **Nome e identidade da nota:**
  - Uma nova proposta recebe `Propostas/<AAAA-MM-DD>.md`, onde a data é
    `created_at.slice(0, 10)` (o mesmo formato do `lubu plan`). Se o arquivo
    já existir na pasta (comparação em NFC, gerada ou manual), acrescenta o
    primeiro sufixo livre `-2`, `-3`…, nunca sobrescrevendo outra nota.
  - Depois de criada, a nota de um plano é encontrada exclusivamente pelos
    `item_ids` do frontmatter YAML em notas de `Propostas/` com
    `generated_by: lubu`, nunca pelo nome do arquivo. Uma nota renomeada ou
    com sufixo `-2` continua ligada ao seu plano e nunca recebe itens de
    outro plano (AC-6).
  - Notas sem `generated_by: lubu` (ou sem `item_ids` válido) são ignoradas
    na sincronização e nunca são sobrescritas.
- **Formato da nota (chaves em inglês, títulos e rótulos em português):**
  - Frontmatter YAML: `generated_by: lubu`, `generator_version`, `date`
    (`AAAA-MM-DD`) e `item_ids` (inteiros positivos únicos, em ordem
    crescente).
  - Cabeçalho: `# Proposta de estudo — <AAAA-MM-DD>` e um aviso explícito
    de que marcar caixas no Obsidian **não** altera o banco de dados e que a
    nota é regerada pelo `lubu plan` e pelo `lubu vault export --proposals`.
  - Seção `## Itens` (ordem determinística: `priority` decrescente, depois
    `id` crescente), uma linha por item:
    - `pending`: `- [ ]`
    - `done`: `- [x]` com `— concluído em <AAAA-MM-DD> (tentativa #<id>)`
    - `skipped`: `- [-]` com `— pulado`
    - `expired`: `- [-]` com `— expirado`
    - Campos na linha: `**<#id>**`, tipo (`[kind]`), problema (nome e link
      quando houver), nó (`nó: \`<id>\``), motivo (`motivo: <reason>`),
      prazo (`prazo: <AAAA-MM-DD>`), wikilinks para a(s) nota(s) do nó
      (`[[<caminho sem .md>|<nodeId>]]`, T25) e wikilink para a análise do
      problema (`[[Análises/<site>/<code>|análise]]`, T26) quando o arquivo
      existir em `Análises/`.
  - Seção `## Armadilhas recorrentes` (quando houver), reutilizando
    `formatPitfallStat` de `src/plan/render.ts` com rótulo `última` e
    wikilink do nó quando existir nota no índice da T25.
- **Determinismo byte a byte (AC-4):** nenhuma data vem do relógio atual.
  O cálculo de `computePitfalls` usa `fixedClock(Date.parse(plan.createdAt))`
  para que regerar a mesma proposta em qualquer dia produza bytes idênticos.
- **Integração com `lubu plan`:**
  - `lubu plan --dry-run` nunca escreve em `Propostas/`.
  - `lubu plan` e `lubu plan --skip <id>` sincronizam apenas as notas
    `generated_by: lubu` já existentes em `Propostas/` (se `notes:` estiver
    configurado).
  - `lubu plan --new` sincroniza as notas existentes (marcando os itens do
    plano anterior como expirados) e grava a nota do plano novo.
  - Se a escrita falhar depois que o banco já foi atualizado, emite um aviso
    no stderr sugerindo `lubu vault export --proposals`, preserva o banco e
    sai com código 0 (mesmo comportamento do `lubu eval` em ADR-T26-1).
- **Integração com `lubu vault export`:** adiciona `--proposals`. Exige
  `--analyses` ou `--proposals`; `--problem` só funciona com `--analyses`.
  `--dry-run` mostra o que seria criado, alterado ou mantido igual sem
  escrever. Sem `notes:`, sai com erro não zero. Para `--proposals`,
  primeiro atualiza as notas `generated_by: lubu` existentes (cada uma só
  com os próprios `item_ids`) e depois exporta os itens ainda não cobertos,
  agrupados por `(created_at, generator_version)` em ordem cronológica.

## Alternatives considered

- **Encontrar a nota pelo nome `Propostas/<data>.md`** — quebra quando há
  dois planos no mesmo dia (`-2`) ou quando o dono renomeia o arquivo.
- **Usar o relógio atual nas armadilhas recorrentes da proposta** — faria a
  mesma nota mudar de bytes com o passar dos dias, violando o ADR-T25-1 e o
  AC-4.
- **Falhar `lubu plan --new` quando a escrita no vault falha** — o plano já
  está gravado no banco; avisar no stderr e sugerir
  `lubu vault export --proposals` evita estado confuso e segue o ADR-T26-1.
- **Ler caixas marcadas no Obsidian de volta para o banco** — fora de escopo
  da T27; o banco é a fonte da verdade.

## Consequences

- `src/notes/proposals.ts` concentra leitura de cabeçalhos de propostas,
  renderização, sincronização e exportação, reutilizando `writeVaultFile`,
  `readFrontmatter`, `analysisPath` e `formatPitfallStat`.
- `src/plan/render.ts` exporta `formatPitfallStat` sem alterar nenhum byte
  da saída do CLI `lubu plan`.
- `lubu plan` continua idêntico quando `notes:` não está configurado.

## Rollback plan

`revert(T27)`: remove `src/notes/proposals.ts`, os testes novos, a flag
`--proposals` de `src/cli/vault.ts`, a sincronização em `src/cli/program.ts`,
a exportação de `formatPitfallStat` em `src/plan/render.ts`, a ajuda e o
parágrafo de `AGENTS.md`. O banco não muda; as notas já criadas em
`Propostas/` ficam a critério do dono manter ou apagar.
