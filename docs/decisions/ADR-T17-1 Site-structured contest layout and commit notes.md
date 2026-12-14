---
id: ADR-T17-1
title: Site-structured contest layout and commit notes
status: accepted
kind: decision
date: 2026-12-14
task: T17
builds_on: [ADR-T01-1, ADR-T02-2, ADR-T11-2]
amends: [ADR-T01-1, ADR-T11-2]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T17-1 Site-structured contest layout and commit notes

## Context

O layout numerado de contests do `~/comp` (`contest/<n>/<letra>.cpp`, `L1`–`L3`) tem
duas limitações práticas:

1. A numeração sequencial quebra sempre que um contest fica para trás ou é
   recuperado fora de ordem, e exige que a mensagem de commit ou o `README.md`
   carregue qual judge e qual contest aquele número representa.
2. Judges que identificam problemas por código próprio (como o CodeChef, ex.:
   `INCMEX`, `HOSTLAMPS`) não cabem no padrão de letra única (`^[a-z]\d?$`) do
   `L1`–`L3`.

Além disso, cada contest passa a ter dois arquivos padrão de estudo na própria
pasta da unidade: notas visuais (`*.draw`) e um relato/writeup (`writeup.md`,
contendo também o campo `video:` com o link não listado da gravação no OBS).
Hoje o `lubu commit` deixa ambos em `left out`.

## Decision

1. **Novo layout `L8` sob `contest/`**:
   `contest/<site>/<contest>/<problema>.<ext>`, onde `<site>` é um id canônico
   em minúsculas de `SITE_IDS` (ex.: `cf`, `atcoder`, `codechef`), `<contest>` é
   o código do contest (ex.: `2293`, `abc488`, `START268B`) e `<problema>` é o
   código do problema:
   - Para `cf` e `atcoder`, `<problema>` continua sendo letra de problema
     (`^[a-z]\d?$`, ex.: `a.cpp`, `c1.cpp`), mantendo arquivos auxiliares como
     `gen.cpp` ou `brute.cpp` fora dos mains.
   - Para `codechef` e outros sites de código próprio, `<problema>` aceita
     identificadores alfanuméricos (`^[A-Za-z0-9][A-Za-z0-9_-]*$`, ex.:
     `INCMEX.cpp`).
   - O `L8` entra em `CONTEST_LAYOUTS` e mantém compatibilidade total com
     `L1`–`L7` (incluindo `contest/USACO/...`, cujo segmento maiúsculo não
     colide com `SITE_IDS`).

2. **Identidade Grade A direto do caminho**:
   Em `resolveIdentity`, uma solução `L8` sem override nem link de `README.md`
   recebe identidade exata (`grade: "A"`, `confidence: "exact"`):
   - `cf`: problema `cf:<contest><LETTER>`, contest `cf:<contest>`.
   - `atcoder`: problema `atcoder:<contest>_<letter>`, contest `atcoder:<contest>`.
   - `codechef`: problema `codechef:<PROBLEM>`, contest `codechef:<CONTEST>`.
   - Demais sites: `problemInContest(site, contest, problem)`, contest
     `<site>:<contest>`.

3. **Arquivos de notas no `lubu commit`**:
   Além de `README.md`, o `lubu commit` inclui automaticamente `writeup.md` e
   qualquer arquivo regular `*.draw` que esteja na pasta da unidade (ou ao lado
   de uma solução pendente da unidade). Sem solução pendente na unidade, eles
   ficam em `left out` com o mesmo motivo (`no pending solution next to it`).

4. **Sem migração de banco por enquanto**:
   O `writeup.md` (incluindo o campo `video:` no cabeçalho) e os `*.draw` são
   versionados no git do `~/comp`, sem alterar o schema do `lubu.db` nesta task.

## Alternatives considered

- **Colocar `<site>/<contest>/...` na raiz do `~/comp`** — deixaria a raiz
  poluída com uma pasta por judge; manter sob `contest/<site>/<contest>/`
  agrupa todos os contests e preserva a estrutura atual do repositório.
- **Extrair o campo `video:` para o `lubu.db` já nesta task** — exigiria nova
  migração SQLite sem caso de uso consumidor imediato; pode ser adicionado numa
  task futura sem quebrar o formato do `writeup.md`.

## Consequences

- `lubu commit` e `lubu import comp` passam a inferir site, contest e id exato
  dos problemas direto do caminho `contest/<site>/<contest>/<problema>.<ext>`,
  sem precisar de `--site`, `--contest` ou `--problem`.
- Contests do CodeChef passam a usar os códigos reais dos problemas como nome
  de arquivo.
- `writeup.md` e `*.draw` deixam de ficar esquecidos fora do commit do contest.
- O `lubu import comp` continua ignorando `.md` e `.draw` como não-código, sem
  efeito colateral na importação.

## Rollback plan

Reverter os commits da task `T17`, remover `L8` de `src/ingest/layout.ts` e
`src/ingest/identity.ts`, voltar `src/ingest/committer.ts` para aceitar apenas
`README.md`, e registrar um ADR de rollback apontando para `ADR-T17-1`.
