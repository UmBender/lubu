---
id: ADR-T04-1
title: Judge sync - network, cache and sources
status: accepted
kind: decision
date: 2026-11-26
task: T04
builds_on: [ADR-0002, ADR-0003, ADR-T03-2, ADR-T03-3]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T04-1 Judge sync - network, cache and sources

## Context

A T04 é a primeira que usa a rede. O AGENTS.md pede cache em disco,
limite de requisições, timeout e repetição com espera, e que uma fonte
que falha não derrube as outras. O Codeforces pede no máximo uma
requisição a cada 2 s; o AtCoder Problems pede pelo menos 1 s entre
requisições. Os testes não podem usar a rede.

## Decision

- **Camadas.** `HttpGet` (um GET cru; o real, com `fetch`, fica só em
  `src/judges/fetch.ts` e é ligado pelo `main.ts`) → `politeClient`
  (intervalo e repetição) → `cachedClient` (disco). Os testes trocam o
  `HttpGet` por um falso que serve `tests/fixtures/judges/`.
- **Intervalo mínimo por host:** `codeforces.com` 2 s, `kenkoooo.com`
  1 s, `cses.fi` 1 s, medido pelo `Clock`; a espera é uma função
  injetada.
- **Timeout** de 60 s por requisição. **Repetição:** até 3, esperando 2,
  4 e 8 s, em erro de rede, 429 e 5xx. Outro 4xx falha na hora.
- **Cache:** `<dados>/cache/<host>/<sha256 da url>.json` com url, data
  (ISO) e corpo. Catálogos (problemas, contests, lista do CSES) valem
  24 h; dados do usuário (submissões, rating) valem 1 h; `--refresh`
  ignora o cache. Só respostas 2xx entram no cache.
- **Fontes:** Codeforces (API oficial: `problemset.problems`,
  `contest.list` normal e de gym, `user.status` e `user.rating`; o
  `contest.standings` exige autenticação nos gyms), AtCoder
  Problems (`problems.json`, `problem-models.json`, `contests.json`,
  `contest-problem.json`, e as submissões da API v3 paginadas de 500 em
  500; o contest de um problema é o de início mais antigo que o contém,
  porque o `problems.json` aponta para o último reuso) e a página do problem
  set do CSES (HTML, cheerio). CodeChef fica de fora: não há API pública
  estável.
- **Uma transação por fonte.** Cada fonte busca tudo antes de escrever;
  se uma requisição falha, a fonte inteira não grava nada e aparece como
  falha no relatório. Exceção: um gym que não está no `contest.list`
  (mashup privado) vira aviso e é nomeado `Gym <id>`.
- **Dificuldade.** CF: o `rating` (escala `cf-rating`). AtCoder: a
  dificuldade do modelo do kenkoooo com o mesmo ajuste que o site mostra
  para valores baixos (`d >= 400 ? d : 400 / e^(1 - d/400)`), arredondada
  (escala `atcoder-difficulty`); assim é sempre positiva.
- **Rótulos.** Tags do CF e categorias do CSES passam pelo
  `mappings` da taxonomia e viram `judge-tag`, `secondary`, confiança 1
  (o judge afirma a tag; o peso baixo vem do papel secundário, ADR-T03-3),
  com a tag em `source_detail`. A sincronização apaga e regrava só os
  seus próprios rótulos.
- **`metadata_source`:** `codeforces`, `atcoder-problems` ou `cses`.
  Os dados do judge substituem nome, url e dificuldade vindos do comp.
- **Dados de terceiros (ADR-0003):** dos membros de um time só se usa a
  minha participação; nenhum outro handle ou nome de time é gravado, e
  as fixtures têm handles trocados por nomes genéricos.

## Alternatives considered

- **Uma tabela de cache no SQLite** — mistura dados descartáveis com o
  banco e complica apagar o cache.
- **Gravar o que chegou antes da falha** — deixa a fonte meio
  sincronizada; a transação por fonte é mais simples de entender e
  rodar de novo resolve.
- **`contest.standings` por gym** — uma requisição por gym, e a API
  exige autenticação nos gyms.

## Consequences

- Rodar `lubu sync judges` duas vezes seguidas não toca a rede.
- Uma mudança de formato de uma API derruba só aquela fonte, com o erro
  do zod no relatório.
- O `fetch.ts` fica fora da cobertura, como o `main.ts`.

## Rollback plan

Apagar `<dados>/cache/` e reverter os commits da T04; os dados gravados
têm `metadata_source`, origem (`cf-api`, `atcoder-api`) e
`source = 'judge-tag'`, então dá para removê-los por consulta.
