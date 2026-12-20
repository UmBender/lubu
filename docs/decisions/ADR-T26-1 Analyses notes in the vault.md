---
id: ADR-T26-1
title: Analyses notes in the vault
status: accepted
kind: decision
date: 2026-12-20
task: T26
builds_on: [ADR-0002, ADR-0003, ADR-T03-3, ADR-T07a-1, ADR-T07c-1, ADR-T07d-1, ADR-T25-1]
amends: [ADR-T25-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T26-1 Analyses notes in the vault

## Context

Com a T25, o lubu lê o vault de notas do dono (`notes:` no `config.yaml`) e
já fixou em ADR-T25-1 as regras comuns de escrita para T26–T28. A T26 é a
primeira escrita real do lubu fora do `~/comp`: cada avaliação gravada pelo
`lubu eval` (estática, com verificação, stress ou dica) precisa virar uma
nota durável e legível no Obsidian, uma por problema, regenerável a partir
do banco (`lubu vault export --analyses`).

## Decision

- **Escrita atômica compartilhada (`src/notes/write.ts`):**
  `writeVaultFile(vault, relPath, content, allowed)` e
  `previewVaultFile(vault, relPath, content, allowed)` são os utilitários que
  T26, T27 e T28 reutilizam. Eles:
  - exigem que `vault` exista e seja uma pasta;
  - recusam caminhos vazios, absolutos, com `\\`, `\0`, segmento vazio, `.`
    ou `..`, ou fora de uma subpasta de primeiro nível listada em `allowed`
    (comparação em NFC);
  - conferem os caminhos reais (`realpath`) de todo prefixo existente e do
    alvo (recusam links simbólicos quebrados ou que escapam do vault) e
    recusam sobrescrever um diretório;
  - comparam os bytes UTF-8 exatos antes de tocar no disco: se iguais,
    retornam `unchanged` sem criar arquivo temporário nem mudar o mtime;
  - gravam em arquivo temporário na mesma pasta (`.<nome>.<pid>.tmp`),
    preservando o modo se o arquivo já existia, e fazem `rename`, limpando o
    temporário em caso de erro. Retornam `created` ou `changed`.
  - Nunca rodam `git` no vault.
- **Emenda à regra do `AGENTS.md` (primeira escrita fora do `~/comp`):** o
  lubu agora escreve em `Análises/` do vault quando `notes:` está configurado
  (em `lubu eval` e em `lubu vault export --analyses`), sempre via
  `writeVaultFile` com `allowed = ["Análises"]`, atômico e sem `git`. A
  regra do `~/comp` permanece inalterada; `Propostas/` (T27) e o bloco em
  notas com `lubu:` (T28) virão nas respectivas tasks.
- **Caminho da nota:** `Análises/<site>/<código>.md`, onde `<site>` e
  `<código>` vêm do problema já resolvido por `problem_alias`. Qualquer
  caractere fora de `[A-Za-z0-9._-]` vira `_`; um segmento vazio, `.` ou
  `..` é substituído por `_` sanitizado.
- **Formato da nota (chaves em inglês, títulos e rótulos em português):**
  - Frontmatter YAML (gerado com `yaml`): `generated_by: lubu`, `problem`
    (`<site>:<code>`), `name` (se presente), `url` (se presente) e `labels`
    (ids efetivos segundo ADR-T03-3, ordenados por unidade de código).
  - Corpo: título `# <id>` (ou `# <id> — <nome>`), link se houver `url`,
    seção `## Resumo` se houver `summary` já guardado no banco (ADR-0003: só
    link e resumo, nunca código de terceiros), e uma seção por tentativa
    avaliada.
  - Ordem determinística: tentativas da mais nova para a mais antiga
    (`created_at` decrescente, depois `id` decrescente); avaliações de uma
    tentativa da mais antiga para a mais nova (`created_at`, desempate
    independente da ordem de inserção: `schema_id`, `agent`, `model`,
    `prompt_version`, `result_json`, e por fim `id`). Nenhuma data vem do
    relógio atual: regerar dá bytes idênticos.
  - Cada tentativa mostra veredicto, data (`submitted_at` ou `created_at`),
    `source_ref` e `commit_sha` quando presentes.
  - Cada avaliação registra agente, modelo, id e versão do prompt e data
    (ADR-0002) e renderiza `attempt-eval` (resumo, complexidade de tempo e
    espaço, gargalos, armadilhas, revisão do writeup, perguntas socráticas),
    `attempt-hint` (nível, pergunta/resposta anterior, dica, pergunta) e
    `attempt-stress` (status, falha, caso, tamanho, seed, entrada mínima,
    saída esperada/válida, sua saída, detalhe e perguntas socráticas, com
    cerca de código dinâmica para nunca quebrar o Markdown). Uma avaliação de
    schema desconhecido ou inválida é listada com aviso curto, sem falhar a
    exportação.
  - Armadilhas (`pit-*`): `[[<caminho sem .md>|pit-x]]` quando o índice da
    T25 tem nota para o nó (primeira por ordem de caminho se houver várias);
    senão `pit-x` puro.
- **Integração com `lubu eval`:** depois de gravar (ou reusar do cache) uma
  avaliação estática, dica ou stress, se `notes:` estiver configurado e não
  for `--dry-run`, o comando chama `exportProblemAnalysis`. Se a escrita no
  vault falhar, a avaliação continua salva no banco, um aviso sai no stderr
  sugerindo `lubu vault export --analyses`, e o código de saída permanece 0.
  Avisos de notas da T25 também vão para o stderr.
- **`lubu vault export --analyses [--problem <id>] [--dry-run]`:** regera as
  notas a partir do banco (ou de um único problema, seguindo aliases). Sem
  `notes:` falha com código não zero com a mesma mensagem do `lubu notes`.
  Com `--dry-run` não escreve nada e mostra o que seria criado, alterado ou
  mantido igual. Sem `--analyses` falha pedindo a flag.

## Alternatives considered

- **Reescrever a nota inteira no banco e ler do vault** — o banco é a fonte
  da verdade (ADR-0002); o vault é só a cópia durável e legível.
- **Falhar o `lubu eval` quando o vault dá erro** — perder ou confundir uma
  chamada paga/lenta de agente por um erro de pasta local é pior do que
  avisar e sugerir `lubu vault export --analyses`.
- **Desempatar avaliações só por `(created_at, id)`** — dois registros com
  o mesmo instante inseridos em ordem inversa gerariam notas diferentes.
  Desempatar pelos campos do próprio conteúdo garante independência da ordem
  no banco (AC-7).
- **Incluir a hora da exportação no frontmatter** — quebraria a
  idempotência byte a byte e poluiria o `git diff` do vault (ADR-T25-1).

## Consequences

- `src/notes/write.ts` centraliza a escrita segura e atômica no vault para
  T26, T27 e T28.
- Um `lubu eval` com `notes:` configurado lê o índice do vault (T25) para
  transformar `pit-*` em wikilinks e reescreve só a nota do problema.
- `lubu eval` não muda o schema de avaliação nem o fluxo do agente; apenas
  chama a exportação ao final.

## Rollback plan

`revert(T26)`: remove `src/notes/write.ts`, `src/notes/analyses.ts`,
`src/cli/vault.ts`, a chamada final em `src/cli/eval.ts`, a ajuda e o
parágrafo de `AGENTS.md`. O banco não muda; as notas já criadas em
`Análises/` ficam a critério do dono apagar ou manter.