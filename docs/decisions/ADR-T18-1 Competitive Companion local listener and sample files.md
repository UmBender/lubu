---
id: ADR-T18-1
title: Competitive Companion local listener and sample files
status: accepted
kind: decision
date: 2026-12-14
task: T18
builds_on: [ADR-T11-1, ADR-T17-1]
amends: [ADR-T11-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T18-1 Competitive Companion local listener and sample files

## Context

Durante um contest, copiar manualmente os casos de teste de exemplo das páginas
dos judges é lento e propenso a erro. Fazer scraping HTTP direto a partir do
`lubu` esbarra em proteção anti-bot/Cloudflare (403 no Codeforces e no AtCoder)
e exige sessão autenticada durante contests ao vivo.

A extensão de navegador **Competitive Companion** resolve isso enviando um
`POST` JSON local (`127.0.0.1`) com a URL do problema e os exemplos
(`tests: [{ input, output }]`) diretamente da página já aberta no navegador.

O [[ADR-T11-1 Comp commit is the only writer of ~/comp]] restringia escritas no
`~/comp` apenas ao `lubu commit`.

## Decision

1. **Comando `lubu listen [--port <n>] [--path <dir>] [--once]`**:
   - Escuta apenas em `127.0.0.1` (porta padrão `10043`, compatível com
     Competitive Companion).
   - Valida cada payload recebido com **zod** (`CompanionPayloadSchema`). JSON
     inválido ou fora do schema recebe `400` sem derrubar o servidor.
   - Com `--once`, encerra automaticamente assim que o primeiro lote termina
     (`batch.size` problemas do mesmo `batch.id`, ou 1 problema sem lote).
   - O servidor HTTP real vive apenas na borda (`src/cli/main.ts`), injetado em
     `ProgramDeps` (`listenCompanion`) para manter o núcleo 100% determinístico
     e testável sem sockets.

2. **Mapeamento URL → layout `L8` / `L4`**:
   - Codeforces (`contest`, `problemset`, `gym`) → `contest/cf/<contest>`,
     problema `<letra>` em minúsculas (`a`, `c1`).
   - AtCoder (`contests/<c>/tasks/<task>`) → `contest/atcoder/<contest>`,
     problema `<sufixo>` em minúsculas (`a`, `b`).
   - CodeChef (`/<contest>/problems/<problem>`) →
     `contest/codechef/<CONTEST>`, problema `<PROBLEM>` em maiúsculas
     (`INCMEX`).
   - Demais URLs (ex.: CSES, problemas avulsos) → `questions/<slug>`, problema
     `main`.

3. **Nova exceção controlada de escrita no `~/comp` (emenda ADR-T11-1)**:
   Ao receber um problema, `lubu listen` escreve apenas:
   - `<unit>/samples/<problem>/<k>.in` e `<unit>/samples/<problem>/<k>.out`
     (1-indexado);
   - `<unit>/writeup.md` com o cabeçalho padrão (`video:` no frontmatter)
     **somente se o arquivo ainda não existir**.
   Nunca altera nem cria arquivos de código-fonte (`.cpp`, `.py`, etc.) e nunca
   executa comandos `git`. Os arquivos `samples/` não são commitados pelo
   `lubu commit` (ficam fora de fontes/README/writeup/draw).

## Alternatives considered

- **Scraping HTTP direto dos judges** — bloqueado por anti-bot/Cloudflare e
  inviável em contests privados/ao vivo que exigem login.
- **Salvar `.in`/`.out` direto na raiz da pasta do contest** — polui o
  diretório das soluções; a subpasta `samples/<problema>/` mantém tudo
  organizado e fácil de ignorar no `.gitignore`.

## Consequences

- Um clique no Competitive Companion prepara a pasta `L8`, todos os testes de
  exemplo em `samples/<problema>/1.in`, `1.out` e o esqueleto do `writeup.md`.
- Nenhum teste automatizado abre sockets ou toca no `~/comp` real.
- `lubu commit` continua limpo e nunca commita arquivos de `samples/`.

## Rollback plan

Reverter os commits de `T18`, remover `src/ingest/companion.ts`,
`src/cli/listen.ts` e o registro do comando `listen` em `program.ts`/`main.ts`,
e registrar um ADR de rollback apontando para `ADR-T18-1`.
