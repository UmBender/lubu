---
id: ADR-T05-1
title: Gempro through its JSON API
status: proposed
kind: decision
date: 2026-11-26
task: T05
builds_on: [ADR-0003, ADR-T04-1, ADR-T04-2]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T05-1 Gempro through its JSON API

## Context

O roteiro previa um scraper do Gempro Judge com cheerio (ou Playwright).
O site (`judge.gempro.group`) é um app Next.js que só desenha a página no
navegador; os dados vêm de uma API JSON em `api.judge.gempro.group/api/v1`.
Os contests, as listas e os problemas são públicos; as minhas submissões
exigem login, que devolve um token Bearer. O dono e os colegas são donos
do site e autorizam o acesso.

## Decision

- **Usar a API JSON**, não HTML: `GET /contests`, `/contests/<slug>`,
  `/collections`, `/problems?limit=100&offset=…` (até uma página curta) e,
  com login, `/me/submissions?limit=100&cursor=…`. Schemas zod como nos
  outros judges; uma mudança de formato derruba só a fonte `gempro`.
- **Uma fonte do `lubu sync judges`** (`gempro`), com as mesmas regras do
  ADR-T04-1: intervalo de 1 s para `api.judge.gempro.group`, cache em
  disco (24 h para catálogos, 1 h para as minhas submissões), uma
  transação por fonte. `lubu sync gempro` é um atalho para
  `--only gempro`.
- **Login:** `POST /auth/login` com `{handleOrEmail, password}` vindos de
  `LUBU_GEMPRO_USER` e `LUBU_GEMPRO_PASSWORD`, ou o token pronto em
  `LUBU_GEMPRO_TOKEN`. O token só vive na memória durante a execução: o
  cache nunca guarda um `POST`, o cabeçalho `Authorization` não entra na
  chave nem no arquivo do cache, e os erros citam só a url e o status.
  Sem credenciais, a fonte roda a parte pública e avisa.
- **Ids:** problema `gempro:<slug>`; contest `gempro:<slug>` com
  `kind = 'contest'`; lista `gempro:<slug da coleção>` com
  `kind = 'list'`. Link para a página do site; nunca o enunciado
  (ADR-0003).
- **Provisórios (`method = 'gempro'`, ADR-T02-2):** contest + letra pelo
  título do contest e o rótulo do problema; lista + item pelo título da
  coleção e o número no fim do slug (`tqs-bfs-09` é o item 9); só nome
  pelo título único no catálogo, preferindo os que eu submeti. Títulos
  são comparados palavra a palavra depois de normalizados, ignorando
  "contest" e aceitando palavras com o mesmo começo de 5 letras ou mais
  ("gempro educational contest 1" ~ "GEMPRO Educacional 1"). Só match
  único resolve.
- **Submissões → tentativas** com origem `gempro`, `external_id` = id da
  submissão, data `exact`, tempo e memória; status diferente de
  `finished` é ignorado. Uma submissão dentro da janela
  `[início, fim)` do contest do problema aponta para a participação
  `live` desse contest (`source = 'gempro'`, `started_at` = início).
  O código não vem (a API não o devolve).

## Alternatives considered

- **Scraping com cheerio** — o HTML não tem os dados; seria preciso
  executar o JavaScript (Playwright), que é uma dependência grande para
  ler o que a API já entrega pronto.
- **Guardar o token no cache ou no `config.yaml`** — evita um login por
  execução, mas põe um segredo em disco sem keyring.

## Consequences

- Um login por execução do sync com credenciais (uma requisição).
- A API não é documentada: se mudar, os schemas acusam e só a fonte
  `gempro` falha. As fixtures gravadas mostram o formato de 2026-11-26.
- Os problemas do gempro não têm tags nem dificuldade: entram no
  classificador (T08).

## Rollback plan

Tirar `gempro` de `SOURCES` e reverter os commits da T05. Os dados têm
`metadata_source = 'gempro'`, origem `gempro` nas tentativas e
`source = 'gempro'` nas participações, então saem por consulta.
