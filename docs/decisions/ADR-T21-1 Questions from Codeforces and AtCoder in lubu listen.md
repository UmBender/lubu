---
id: ADR-T21-1
title: Questions from Codeforces and AtCoder in lubu listen
status: accepted
kind: decision
date: 2026-12-19
task: T21
builds_on: [ADR-T17-1, ADR-T18-1]
amends: [ADR-T18-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T21-1 Questions from Codeforces and AtCoder in lubu listen

## Context

O [[ADR-T18-1 Competitive Companion local listener and sample files]] manda
todo link do Codeforces (inclusive `/problemset/`) e do AtCoder para a pasta de
contest `contest/<site>/<contest>/`. Mas boa parte das soluções do `~/comp` são
questões avulsas (upsolve, treino): `questions/<slug>/main.cpp` com um
`README.md` cuja linha `refs: "<url>"` dá a identidade ao `lubu submit` e ao
`lubu commit` (`readmeLink`). O Companion manda o mesmo link de problema de
contest dentro e fora de um contest, então a URL sozinha não diz se é questão,
exceto o `/problemset/` do CF.

## Decision

1. **Quando é questão** (decisão do dono, 2026-12-19):
   - `lubu listen --question` manda **todo** problema recebido para
     `questions/<slug>/`, de qualquer judge.
   - Sem a flag, `codeforces.com/problemset/problem/<c>/<l>` passa a ser
     questão; os links de contest (`/contest/`, `/gym/`, AtCoder, CodeChef)
     continuam indo para `contest/<site>/<contest>/` como no ADR-T18-1.
2. **Pasta da questão**: `questions/<slug>/`, com o `slugify` atual (o mesmo
   do fallback do ADR-T18-1) aplicado ao nome do Companion sem o prefixo de
   letra do CF (`C. `) e do AtCoder (`E - `). Os samples ficam em
   `samples/main/<k>.in|.out`. Questões do CodeChef sem contest continuam com
   o slug do código da URL.
3. **`README.md` na questão (emenda o ADR-T18-1)**: em toda pasta de questão o
   `lubu listen` cria, **só se ainda não existir**, um `README.md` no modelo
   do `~/comp`: `# <Nome>`, `<br>`, `refs: "<url>"`, `<br>` e `## Solução`.
   Pasta de questão não recebe `writeup.md`; pasta de contest continua sem
   `README.md`.
4. **Nome repetido**: se o `README.md` da pasta já tem um link em `refs:`
   diferente da URL recebida, o problema é recusado (`400`, com a pasta e o
   link existente) sem escrever nada, para nunca misturar samples de dois
   problemas.

5. **`sketch.draw` vazio (emenda o ADR-T18-1)**: em toda pasta que recebe um
   problema, de contest ou de questão, o `lubu listen` cria um `sketch.draw`
   vazio **só se ainda não existir**, para as notas visuais terem sempre o
   mesmo nome (pedido do dono, 2026-12-19). Um `*.draw` com outro nome já
   existente não impede a criação. Como o `lubu commit` inclui todo `*.draw`
   da unidade (ADR-T17-1), o `sketch.draw` entra no commit, mesmo vazio.

Continua valendo o resto do ADR-T18-1: nenhum código-fonte é criado nem
alterado, nenhum `git` é executado e os `samples/` nunca são commitados.

## Alternatives considered

- **Questão pelo tamanho do lote do Companion** (lote de 1 = questão) — erra
  quando se parseia um problema por vez durante um contest.
- **Só a flag, sem o `/problemset/` automático** — o `/problemset/` nunca é um
  contest em andamento; mandá-lo para `contest/cf/<c>/` cria pastas de contest
  para treino.
- **Slug com `_`** (como a maioria das pastas antigas do `~/comp`) — mudaria o
  fallback já publicado no ADR-T18-1; fica para outra decisão.

## Consequences

- Um clique no Companion numa questão do CF ou do AtCoder deixa a pasta pronta
  para `lubu submit main.cpp …` e `lubu commit` sem `--problem` nem `--link`.
- Toda pasta criada pelo listen tem um `sketch.draw`; um vazio que não for
  usado é commitado junto com a unidade, a menos que seja apagado ou deixado de
  fora com `--except sketch.draw`.
- O link do `/problemset/` do CF muda de destino; quem quiser a pasta de
  contest usa o link `/contest/<c>/problem/<l>`.

## Rollback plan

Reverter os commits da `T21` (flag `--question`, ramo de questão de
`targetForCompanion`, escrita do `README.md` e do `sketch.draw`) e registrar um ADR de rollback
apontando para `ADR-T21-1`.
