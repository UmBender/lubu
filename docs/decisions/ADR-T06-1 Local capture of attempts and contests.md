---
id: ADR-T06-1
title: Local capture of attempts and contests
status: accepted
kind: decision
date: 2026-12-03
task: T06
builds_on: [ADR-0002, ADR-0003, ADR-T02-2, ADR-T03-2, ADR-T11-1, ADR-T11-2]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T06-1 Local capture of attempts and contests

## Context

O dono precisa registrar, durante um contest e em um comando curto,
qualquer submissão (com o código) e o contest que está fazendo, em
qualquer site, sem rede e sem agente. A proposta
[[Captura local das tentativas]] (C1, C2, C3, C6) foi aceita; o plano do
batch limita o C2 à participação em contest e deixa as sessões fora de
contest, o C4, o C5, o C7 e o C8 de fora.

## Decision

- **Comandos:** `lubu submit <arquivo> <veredicto>`, `lubu contest start
  <contest> [--virtual]`, `lubu contest stop` e `lubu log`. Nenhum usa
  rede nem agente, e nenhum escreve no `~/comp`.
- **Tentativa:** origem `submit`, data `exact` do relógio, veredicto não
  presumido, código no armazém por hash, `source_ref` = o caminho no
  `~/comp` (ou o absoluto, fora dele).
- **Problema**, nesta ordem: `--problem` (id, URL, `2154B` do CF ou a
  letra do contest aberto); a letra do arquivo no contest aberto; o link
  do `README.md`; a tentativa anterior do mesmo arquivo do `~/comp`;
  senão, uma pergunta se houver terminal, ou erro.
- **Letra no contest aberto:** o problema do banco com o mesmo contest e
  letra; senão, no CF, AtCoder e CodeChef, o id sai do contest e da
  letra; nos outros, as regras do `lubu import comp` (e do `lubu commit`):
  link do `README.md` ou provisório `local:` com a pendência em
  `problem_lookup`, para o `sync judges` resolver.
- **Contest:** `<site>:<código>`, um número (CF), uma URL de contest ou um
  nome livre. Um nome livre que a importação reconhece (ex.: `atcoder
  beginner contest 485`) vira o id real; os outros viram `local:<slug>`,
  e o site do nome (ou `--site`) fica no começo do nome.
- **Participação:** a migração `0006` acrescenta `captured_start_at` e
  `captured_end_at` a `participation`; aberta = começo sem fim, e só pode
  haver uma. Todo `submit` entre o `start` e o `stop` entra nela. Um
  `start` durante uma participação que já existe do mesmo contest e modo a
  reabre em vez de criar outra. Participação criada aqui tem `source =
  'lubu'`.
- **Campos opcionais (C3):** `-t`, `--time`, `--memory`, `--msg`,
  `--note` e `--submission <id|URL>`. A migração `0006` acrescenta
  `note`, `claimed_verdict`, `verified_at`, `uncaptured` e `commit_sha` a
  `attempt`.
- **`capture_since`:** o instante do primeiro `lubu submit`, gravado em
  `config.yaml`, sem apagar o resto do arquivo.
- **`lubu commit`** (T11, AC-6) grava uma tentativa AC presumida por
  `Problem`, origem `commit`, com o hash do commit, o código do commit e
  a data `Solved-At` (precisão `day`). Não grava se o mesmo problema e
  código já têm um AC de `comp`, `commit` ou `submit`; nesse caso só
  completa o `commit_sha`.
- **Importação** (T11, AC-7): um arquivo listado nos trailers de um commit
  `Lubu-Commit` usa o id do trailer, com confiança `exact` e data
  `Solved-At`, sem o parser do título. Um override manual ainda vence. Um
  AC de `submit` com o mesmo problema e código conta como já importado.

## Escolhas sem o dono

Para o dono revisar:

- UNATTENDED CHOICE: um contest aberto não fecha sozinho; depois de 12 h
  o `lubu submit` só avisa.
- UNATTENDED CHOICE: `lubu submit --submission` de uma submissão que o
  `sync judges` já trouxe completa aquela tentativa com o código em vez de
  criar outra.
- UNATTENDED CHOICE: para a data `day`, grava-se o instante do commit se
  ele cai no dia `Solved-At` (o plano precisa saber que o AC veio depois
  dele) e, senão, o meio-dia UTC do dia.
- UNATTENDED CHOICE: `lubu contest start` aceita `--site` para um nome
  livre.

## Alternatives considered

- **Arquivo de estado para o contest aberto** — o banco já guarda a
  participação, e um arquivo à parte poderia discordar dele.
- **Inventar ids de gempro por contest e letra** — recusado no
  ADR-T11-2.
- **Gravar a tentativa só no `commit`** — perde os WA, TLE e RE, que são o
  motivo da task.

## Consequences

- Dá para registrar um contest inteiro de qualquer site sem rede.
- Um problema provisório criado aqui é resolvido pelo `sync judges` como
  os do comp; as tentativas de `submit` nunca são apagadas por isso.
- Um commit feito antes do `lubu submit` do mesmo código deixa as duas
  tentativas.

## Rollback plan

Reverter os commits da T06. A migração `0006` só acrescenta colunas; as
tentativas `submit` e `commit` e as participações `lubu` são apagáveis por
origem.
