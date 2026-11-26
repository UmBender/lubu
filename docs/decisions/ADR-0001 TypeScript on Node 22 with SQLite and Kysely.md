---
id: ADR-0001
title: TypeScript on Node 22 with SQLite and Kysely
status: accepted
kind: decision
date: 2026-11-26
task:
builds_on: []
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-0001 TypeScript on Node 22 with SQLite and Kysely

## Context

O lubu é um CLI local que lê um repositório git (`~/comp`), consulta APIs
e páginas de judges, guarda tudo num banco local, chama agentes de IA pela
linha de comando e valida a saída deles com schemas. O núcleo (importação,
métricas, plano) precisa de muitos testes, inclusive de propriedade, sem
rede. O dono não quer Python. Os candidatos foram TypeScript e Go.

Comparação feita para este projeto:

1. Schemas dos agentes: zod gera o JSON Schema e valida a resposta com o
   mesmo objeto; em Go seriam structs mais um schema mantido à parte.
2. Scraping e APIs: cheerio + fetch e goquery + net/http se equivalem;
   Playwright, se um login exigir JavaScript, é nativo em TS.
3. SQLite: better-sqlite3 é síncrono e rápido, mas compila um binário
   nativo; modernc.org/sqlite é Go puro.
4. Distribuição: Go gera um binário único e instantâneo; em TS o comando
   depende do Node e leva ~100 ms a mais para subir.
5. Processo: Vitest + fast-check + coverage-v8 reaproveitam as regras de
   gates e de seed fixa já usadas pelo dono.

## Decision

- **TypeScript 6.0** com `strict`, `noUncheckedIndexedAccess` e
  `exactOptionalPropertyTypes`, no **Node 22 LTS** (`engines >=22.12`).
  O TypeScript 7 ainda não é suportado pelo typescript-eslint (peer
  `<6.1.0`).
- **pnpm 10** (instalado no usuário: o Fedora não traz o corepack). Os
  scripts de build de dependências ficam restritos a `better-sqlite3` e
  `esbuild` (`pnpm.onlyBuiltDependencies`).
- **commander** para o CLI.
- **better-sqlite3 + Kysely** para o banco. Kysely em vez de Drizzle: as
  migrações são arquivos TS explícitos (`up`/`down`) rodados pelo
  `Migrator`, sem codegen nem CLI externo; o SQL fica visível e revisável
  no diff, o que combina com decisões append-only; e as consultas são
  tipadas sem esconder o SQL. O Drizzle gera as migrações por diff do
  schema declarado, o que é cômodo mas tira o controle fino de cada passo.
- **zod 4** para todos os schemas, inclusive a saída dos agentes. O JSON
  Schema sai do próprio zod (`z.toJSONSchema`), nativo na versão 4; o
  pacote zod-to-json-schema, que era a sugestão inicial, ficou redundante
  e não entra.
- **fetch nativo** do Node (undici embutido) para as APIs e **cheerio**
  para HTML. Playwright só se algum login exigir JavaScript, com ADR
  próprio.
- **tsx** em tempo de execução: `bin/lubu.js` registra o tsx e importa
  `src/cli/main.ts`, então o comando instalado sempre roda o código do
  checkout, sem build. O `tsc -p tsconfig.build.json` continua no `check`
  para garantir que o código também compila para JS puro. Os imports
  relativos usam a extensão `.ts` (`rewriteRelativeImportExtensions`).
- Testes: **Vitest 5**, **fast-check** (seed fixa no `check`, nova no
  `test:fuzz`) e **@vitest/coverage-v8**. Qualidade: **ESLint** com
  typescript-eslint (regras com tipos), sem avisos, e **Prettier**.
- Versões fixas (sem `^`) no `package.json`; o `pnpm-lock.yaml` vai para
  o git.

## Alternatives considered

- **Go** (cobra, modernc.org/sqlite, goquery, santhosh-tekuri/jsonschema)
  — binário único e sem dependência nativa, mas schemas dos agentes e
  testes de propriedade dão mais trabalho, e o processo do dono já está
  montado em torno de Vitest.
- **Drizzle** — ver acima.
- **citty** no lugar de commander — mais leve, mas menos maduro em ajuda,
  subcomandos e tratamento de erro.
- **Build para `dist/` como executável** — exigiria rebuild a cada
  mudança para o comando instalado refletir o código.

## Consequences

- O `pnpm install` compila o better-sqlite3 (precisa de toolchain C++,
  presente na máquina). Uma troca de versão do Node exige
  `pnpm rebuild better-sqlite3`.
- O comando sobe um pouco mais devagar (tsx transpila na hora).
- Toda dependência nova exige um ADR.

## Rollback plan

Trocar o Kysely por outra camada afeta só `src/store/`. Trocar a
linguagem seria reescrever o projeto; por isso a decisão foi tomada antes
de qualquer funcionalidade.
