---
id: T31
title: URLs de contest no lubu contest start para todos os sites
status: done
wave: 0
branch: task/T31-contest-url-all-sites
depends_on: [T06]
adrs: []
feature: ""
tutorial: ""
tags: [task]
---

# T31 URLs de contest no lubu contest start para todos os sites

## Goal

Fazer o `lubu contest start <url>` aceitar URLs de contest de todos os sites suportados pelo `lubu` que possuem páginas de contest com endereço padronizado (`codeforces`, `atcoder`, `gempro`, `codechef`, `dmoj`, `vjudge`, `qoj` e `kattis`), normalizando o código do contest de forma consistente com o layout `L8` e o `lubu listen` (ex.: `https://www.codechef.com/DSAMONDAY034` → `codechef:DSAMONDAY034`), e recusando URLs que não representam um contest (como páginas de problema solto, perfil ou prática).

## Spec

Acceptance criteria. Each one names the test(s) that prove it.

- **AC-1** — `parseContest` reconhece URLs de contest dos sites já suportados (`codeforces.com/contest|gym/<id>`, `atcoder.jp/contests/<code>`, `judge.gempro.group/contests/<code>`) e dos demais sites de `SITE_IDS` com URL de contest padronizada:
  - `codechef.com/<CONTEST>` (e `/<CONTEST>/problems/<PROB>`) → `codechef:<CONTEST>` (código normalizado em maiúsculas, alinhado a `src/ingest/companion.ts`)
  - `dmoj.ca/contest/<code>` → `dmoj:<code>`
  - `vjudge.net/contest/<id>` → `vjudge:<id>`
  - `qoj.ac/contest/<id>` → `qoj:<id>`
  - `<subdomínio>.kattis.com/contests/<code>` (incluindo `open.kattis.com` e `kattis.com`) → `kattis:<code>`
  Preserva a URL original em `spec.url`, aceita `www.`, query strings, fragmentos (`#...`) e barras finais, e trata o hostname sem diferenciar maiúsculas/minúsculas. *Test:* `src/ingest/contest-session.test.ts` › "contest argument parses contest URLs for all supported sites"
- **AC-2** — Rotas que não são contests em sites suportados (ex.: `codechef.com/`, `codechef.com/problems/FOO`, `codechef.com/practice`, `codechef.com/contests`, `codechef.com/users/foo`, `dmoj.ca/problem/aplusb`, `kattis.com/problems/hello`, `vjudge.net/problem/CF-1A`) e hosts desconhecidos são recusados com erro claro (sem criar `contest` nem `local:`). *Test:* `src/ingest/contest-session.test.ts` › "contest argument refuses non-contest URLs on supported sites and unknown hosts"
- **AC-3** — Invariante de propriedade: para toda URL de contest gerada para qualquer site suportado, `parseContest(url)` produz um `ContestSpec` cujo `id` passa em `ProblemId`, começa com `${spec.site}:`, preserva `spec.url === url`, e satisfaz `parseContest(spec.id).id === spec.id`. *Test:* `src/ingest/contest-session.prop.test.ts` › "any supported site contest URL yields a valid round-trippable contest id"
- **AC-4** — `lubu contest start <url>` funciona ponta a ponta no CLI para os novos sites (ex.: CodeChef `https://www.codechef.com/DSAMONDAY034` abre `codechef:DSAMONDAY034` e grava `contest.url` no banco), e `lubu help contest start` / `AGENTS.md` documentam os sites com suporte a URL. *Test:* `src/cli/capture.test.ts` › "contest start accepts a codechef contest URL and records its url"; `src/cli/help.test.ts` › "help contest start lists the sites with contest URL support"

## Out of scope

- Sites de `SITE_IDS` sem URL de contest com path padronizado (`cses`, `uva`, `usaco`, `spoj`, `teamscode`), que continuam sendo abertos via `<site>:<code>` ou nome livre com `--site <site>`.
- Expandir `fromReadme` (`src/ingest/identity.ts`) para URLs de problemas individuais no `lubu submit --problem <url>` ou `README.md`.
- Integração de API/sync ou `PeerBenchmarkSource` para CodeChef, DMOJ, VJudge, QOJ ou Kattis.

## Files owned

- `src/ingest/contest-session.ts`
- `src/ingest/contest-session.test.ts`
- `src/ingest/contest-session.prop.test.ts`
- `src/cli/capture.test.ts`
- `src/cli/help.ts`
- `src/cli/help.test.ts`
- `tests/fixtures/capture.ts` (URLs de fixture para os novos sites — nunca URLs literais em arquivos de teste)
- `AGENTS.md`

## Subtasks (one commit each)

- [x] spec — `docs(T31): spec contest URLs for all supported sites`
- [x] tests — `test(T31): add failing tests for multi-site contest URL parsing`
- [x] models — pulado (ver *Log*)
- [x] behaviour — `feat(T31): parse contest URLs for codechef dmoj vjudge qoj and kattis`
- [x] quality — pulado, nada a mudar (ver *Log*)
- [x] docs — `docs(T31): document supported contest URLs in help and AGENTS.md`

## Notas para o batch

- **Tamanho:** S — alteração concentrada em `CONTEST_URLS` / `fromUrl` de `src/ingest/contest-session.ts`, fixtures em `tests/fixtures/capture.ts`, testes unitários/propriedade/CLI e ajuda.
- **Bloquear se:** nenhuma dependência externa; apenas garantir que rotas reservadas do CodeChef (`/problems`, `/practice`, `/contests`, `/users`, `/rankings`, `/ide`, `/courses`, `/learn`, `/roadmap`, `/submit`, `/status`, `/login`, `/signup`) não sejam confundidas com códigos de contest.
- **Fatia menor aceitável:** `codechef`, `dmoj`, `vjudge`, `qoj` e `kattis` suportados no `parseContest` com testes unitários, de propriedade e de CLI verdes.

## Log

Motivação: ao tentar iniciar um contest do CodeChef com `lubu contest start https://www.codechef.com/DSAMONDAY034` (2026-12-21), o comando recusou a URL porque `CONTEST_URLS` só reconhecia Codeforces, AtCoder e Gempro.

### 2026-12-22 — implementação

- **Testes (correção):** `contest start accepts a codechef contest URL and
  records its url` esperava `contest codechef:DSAMONDAY034 (live) started`,
  mas o CLI só rotula participações virtuais (`(virtual)`); um start ao vivo
  imprime `contest <id> started`. A AC-4 não pede mudar essa saída e
  `src/cli/capture.ts` não está em *Files owned*, então a expectativa estava
  errada: corrigida em commit próprio
  (`test(T31): match the live contest start output in the codechef test`),
  antes do código.
- **Modelos:** pulado. A mudança não cria tipo público, schema nem
  assinatura: o tipo interno `ContestUrl` (predicado de host, regex do path e
  normalizador opcional) nasceu junto com o comportamento em
  `src/ingest/contest-session.ts`.
- **Comportamento:** `CONTEST_URLS` virou uma lista de matchers por site;
  o Kattis aceita `kattis.com` e qualquer subdomínio; o CodeChef sai em
  maiúsculas (como o `lubu listen`) e ignora as rotas reservadas
  (`problems`, `practice`, `contests`, `users`, `rankings`, `ide`,
  `courses`, `learn`, `roadmap`, `submit`, `status`, `login`, `signup`).
  Todo código precisa começar com letra ou dígito, para o id passar em
  `ProblemId`.
- **Qualidade:** pulado, sem mudança: `pnpm check` verde (174 arquivos,
  1446 testes) e `pnpm coverage` verde sem tocar nos limiares.
- **Docs:** `lubu help contest start` ganhou a tabela de URLs por site e
  `AGENTS.md` descreve os sites aceitos. A descrição do argumento em
  `src/cli/program.ts` ("a URL") ficou como estava, por não estar em
  *Files owned*.
- 2026-12-22 — Integrada na `main` com `git merge --no-ff` e marcada como `done`.
