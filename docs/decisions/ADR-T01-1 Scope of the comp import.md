---
id: ADR-T01-1
title: Scope of the comp import
status: accepted
kind: decision
date: 2026-11-26
task: T01
builds_on: [ADR-0003]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T01-1 Scope of the comp import

## Context

O [[Inventário do comp]] achou 1 277 soluções principais em `~/comp`.
Uma parte delas tem origem desconhecida (commits em massa), é andaime
(templates, versões alternativas) ou não é treino próprio do dono
(seletiva aplicada a outras pessoas). O importador (T02) precisa de um
escopo fechado.

## Decision

O importador **importa** um arquivo principal de solução por problema
(`main.<ext>`, `<letra>.<ext>`, `Main.kt`) dos layouts L1–L7, inclusive
`gempro/refs/contest_5/` (contest 5 do gempro, código do dono).

O importador **exclui**, além do que o ADR-0003 já exclui (`refs/`,
`icpc_prep/`, `advent_of_code/`, `kotlin/`, cópias da AtCoder Library,
`combined.cpp`, `expander.py` e artefatos de build):

- os arquivos criados só pelos commits em massa (`a7b51390` "feat:
  migration to new OS", `0d3ced03` "fix: base stuff", `a909100f` "asdf",
  `991c2b2e` "fix: the questions were in the wrong directory"), sem
  tentar adivinhar a origem;
- os arquivos auxiliares (qualquer fonte que não é a principal da pasta),
  `base.cpp` e `template.cpp`;
- os arquivos que são só o template, sem lógica de solução;
- `algols/` (a biblioteca do dono);
- `gempro/seletiva/` (seletiva aplicada ao pessoal da maratona).

Outras regras:

- **Sites sem API** (usaco, kattis, qoj, uva, teamscode, OBI e outros) ficam
  como problemas com nome e link informados à mão, num arquivo de
  overrides versionado.
- **Rodadas div.1 + div.2 simultâneas do Codeforces:** o id do contest sai
  da divisão escrita no commit e, quando ela falta, da letra.
- **Data da tentativa:** a data do commit, marcada como limite superior.
  A T04 a substitui pela data da submissão aceita no judge, quando houver.

## Alternatives considered

- **Casar os commits em massa por janela de datas e pelo `user.status`**
  — o dono não lembra a origem e prefere não ter dados incertos.
- **Importar os auxiliares como tentativas sem veredicto** — poluiria o
  histórico com rascunhos sem data nem resultado confiáveis.

## Consequences

- Cerca de 1 120 soluções entram; cerca de 30 pastas de contest ficam fora
  do banco.
- As exclusões vivem num arquivo de configuração testado. Mudar de ideia
  é editar esse arquivo, com um ADR que emenda este.

## Rollback plan

Reincluir um grupo é remover a regra do arquivo de exclusões e reimportar
(a importação é idempotente).
