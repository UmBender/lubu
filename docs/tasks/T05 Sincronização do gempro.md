---
id: T05
title: Sincronização do gempro
status: review
wave: 0
branch: task/T05-gempro-sync
depends_on: [T02, T04]
adrs: [ADR-0003, ADR-T02-2, ADR-T04-1, ADR-T04-2, ADR-T05-1]
feature:
tutorial:
tags: [task]
---

# T05 Sincronização do gempro

## Goal

O `lubu sync judges` ganha a fonte `gempro` (e o atalho
`lubu sync gempro`). Ela lê o Gempro Judge, o site do grupo, e:

- cria os contests, as listas ("Tem Que Saber") e os problemas com nome,
  link, contest e letra (ou número do item);
- resolve os 66 provisórios `gempro` da T02 que existem no site;
- importa as minhas submissões com o veredicto real, o tempo, a memória
  e a linguagem, e as participações ao vivo nos contests.

O site é um front-end de uma API JSON (`api.judge.gempro.group/api/v1`),
então não há scraping de HTML ([[ADR-T05-1 Gempro through its JSON API]]).

## Decisões do dono (2026-11-26)

- **Prioridade:** a análise dos dados que já existem vem antes das
  ferramentas do dia a dia; por isso a T05 vem antes da T06.
- **Autorização:** o dono e os colegas são donos do site e autorizam o
  acesso.
- **Credenciais:** `LUBU_GEMPRO_USER` e `LUBU_GEMPRO_PASSWORD` (ou
  `LUBU_GEMPRO_TOKEN`) no ambiente; o dono guarda num arquivo fora do
  repositório (`~/.config/lubu/gempro.env`, modo 600). Nunca no git, nos
  logs, no cache, nas fixtures nem em mensagens de erro.
- **Parte B do roteiro (estudo do vjudge):** fica para uma task própria,
  depois.
- **Código das submissões:** a API não o devolve (só aceita no envio);
  fica de fora.

## Spec

### O que a API dá (consultado em 2026-11-26)

- Público: `GET /contests` (26), `GET /contests/<slug>` (problemas com
  letra), `GET /collections` (5 listas, com os slugs em ordem),
  `GET /problems?limit&offset` (425 problemas: slug, título, número de
  resolvidos).
- Com login: `POST /auth/login` com `{handleOrEmail, password}` →
  `{token, user}`; `GET /me/submissions?limit&cursor` com
  `Authorization: Bearer` (69 submissões: id, problema, linguagem,
  status, veredicto, data, tempo, memória e, durante um contest, o id do
  contest).
- Sem tags e sem dificuldade: os problemas do gempro vão para o
  classificador (T08).

### Módulos

- `src/judges/http.ts` — o GET passa a aceitar método, cabeçalhos e
  corpo; o cache nunca guarda um `POST` (o login devolve o token).
- `src/judges/gempro.ts` — cliente com schemas zod, as credenciais do
  ambiente e o login.
- `src/judges/names.ts` — `sameTitle`: títulos iguais palavra a palavra,
  ignorando "contest" e aceitando palavras com o mesmo começo de pelo
  menos 5 letras ("educational" ~ "educacional").
- `src/judges/verdicts.ts` — `gemproVerdict`.
- `src/judges/sync.ts` — a fonte `gempro`.
- `src/cli/program.ts` — `--only gempro` e `lubu sync gempro`.

### Critérios

- **AC-1** — O cliente HTTP passa método, cabeçalhos e corpo ao GET, e o
  cache nunca guarda uma resposta de `POST`.
  *Test:* `src/judges/http.test.ts` › "polite client passes method,
  headers and body to the getter", "cached client never caches a post".
- **AC-2** — O cliente do gempro lê as respostas gravadas de contests,
  detalhe de contest, coleções, problemas (paginando por `offset` até uma
  página curta) e submissões (paginando por `cursor`), e falha com
  mensagem clara num formato inesperado.
  *Test:* `src/judges/gempro.test.ts` › "gempro client parses the
  recorded contests and a contest detail", "… collections", "gempro
  client pages problems until a short page", "gempro client pages my
  submissions by cursor", "gempro client given an unexpected shape
  throws".
- **AC-3** — O login manda `handleOrEmail` e `password` por `POST` e
  devolve o token; com `LUBU_GEMPRO_TOKEN` não há login; sem credenciais
  não há nada; um login recusado vira erro **sem** o usuário, a senha ou
  o token na mensagem.
  *Test:* `src/judges/gempro.test.ts` › "gempro credentials come from the
  environment", "gempro login posts the handle and password and returns
  the token", "gempro login refused keeps secrets out of the error".
- **AC-4** — `sameTitle` casa os títulos do comp com os do site e é
  reflexiva e simétrica.
  *Test:* `src/judges/names.test.ts` › "same title ignores contest, case and
  punctuation and accepts educational for educacional";
  `src/judges/names.prop.test.ts` › "same title is reflexive and
  symmetric".
- **AC-5** — Veredictos do gempro: `accepted`→AC, `wrong_answer`→WA,
  `time_limit_exceeded`→TLE, `memory_limit_exceeded`→MLE,
  `runtime_error`→RE, `compilation_error`→CE, `presentation_error`→PE;
  outro vira `UNKNOWN` com o original; status diferente de `finished` é
  ignorado.
  *Test:* `src/judges/verdicts.test.ts` › "gempro verdict maps the known
  verdicts", "gempro verdict of an unfinished submission is null";
  `src/judges/verdicts.prop.test.ts` › "any verdict string maps to null or
  a database verdict" (passa a cobrir o gempro).
- **AC-6** — Provisórios `gempro`: contest + letra (pelo título do
  contest e o rótulo do problema), lista + item (pelo título da coleção e
  o número no fim do slug) e nome (título único no catálogo, preferindo
  os que eu submeti) viram o problema real; sem match, ficam com o
  motivo.
  *Test:* `src/judges/sync.test.ts` › "sync resolves a gempro contest
  provisional by title and letter", "sync resolves a gempro list item by
  its number", "sync resolves a gempro problem by its title", "sync
  leaves a gempro contest missing from the site unresolved".
- **AC-7** — Metadados: os problemas `gempro:` do banco ganham nome,
  link, contest (ou lista) e letra (ou item); contests com início e
  duração, listas com `kind = 'list'`.
  *Test:* `src/judges/sync.test.ts` › "sync fills gempro problems and
  creates contests and lists".
- **AC-8** — Submissões viram tentativas `gempro` (id externo, veredicto,
  data exata, linguagem, tempo, memória); rodar de novo não duplica; uma
  submissão dentro da janela do contest do problema aponta para a
  participação `live` desse contest.
  *Test:* `src/judges/sync.test.ts` › "sync imports my gempro submissions
  as attempts", "sync links gempro submissions during a contest to a live
  participation", "sync run twice adds nothing the second time" (passa a
  incluir o gempro).
- **AC-9** — Sem credenciais, a fonte roda só a parte pública e avisa;
  com o login recusado, a fonte falha sem gravar nada e as outras
  seguem.
  *Test:* `src/judges/sync.test.ts` › "sync without gempro credentials
  skips my submissions with a warning", "sync given a refused gempro
  login fails only the gempro source".
- **AC-10** — `lubu sync judges --only gempro` e `lubu sync gempro` usam
  as credenciais do ambiente; nada do segredo aparece na saída, no cache
  ou no banco.
  *Test:* `src/cli/program.test.ts` › "sync gempro command syncs with the
  credentials from the environment", "sync gempro never writes the
  credentials to the cache or the output".
- **AC-11** — Execução real (`LUBU_HOME=.lubu`) com o resumo no *Log*.
  *Prova:* o *Log*.

## Out of scope

- Estudo do vjudge (parte B do Prompt 5): task própria.
- Código das submissões (a API não devolve).
- Colocação no placar (não há endpoint documentado no front-end).
- Enunciados: só o link (ADR-0003).
- Os contests de 2024 ("gempro contest 5", "contest6_div-1") que não
  existem no site atual: ficam pendentes para o `lubu fix`.

## Files owned

- `src/judges/gempro.ts` e teste; `src/judges/http.ts`, `fetch.ts`,
  `names.ts`, `verdicts.ts`, `sync.ts`, `report.ts` e os seus testes
- `src/cli/program.ts`, `src/cli/program.test.ts`
- `tests/fixtures/judges/gempro/**` e `tests/fixtures/judges.ts`
- `AGENTS.md` (a fonte `gempro` e as variáveis de ambiente)
- `docs/decisions/ADR-T05-1 …`

## Subtasks (one commit each)

- [x] spec — `docs(T05): specify gempro sync acceptance criteria`
- [x] tests — `test(T05): add failing tests for gempro sync`
- [x] models — `feat(T05): add gempro client, schemas and request options`
- [x] behaviour — `feat(T05): implement the gempro source of sync judges`
- [x] quality — `chore(T05): pass lint, format and coverage ratchet`
- [x] docs — `docs(T05): record gempro sync log`

## Notas para o batch

- **Tamanho:** M. O grosso é o match de títulos e as submissões.
- **Bloquear se:** o login exigir algo além de usuário e senha.
- **Fatia menor aceitável:** AC-1, AC-2, AC-4, AC-6 e AC-7 sem as
  submissões.

## Log

- 2026-11-26 — Decisões do dono antes do código, registradas acima. A API
  foi mapeada lendo os scripts públicos do front-end e consultada uma vez
  com o login do dono, só para o formato (respostas no scratchpad da
  sessão, fora do repositório). Dos 66 provisórios `gempro`, 55 têm
  contest, lista ou título no site; 11 são de contests de 2024 que não
  existem mais.
- 2026-11-26 — Testes: os testes da T04 que listam todas as fontes
  padrão (`sync fills name, url and difficulty of known problems`, `sync
  given a failing source records the failure and runs the others`, `sync
  run twice adds nothing the second time` e o do CLI que conta as
  requisições e as pastas do cache) passaram a esperar também o `gempro`,
  porque ele virou uma fonte padrão. Nenhuma asserção foi afrouxada: as
  listas cresceram, e o "run twice" agora também prova a idempotência
  das submissões do gempro.
- 2026-11-26 — Fixtures: recortes das respostas reais (6 contests com o
  detalhe, a lista `tqs-bfs`, 59 problemas e 10 das minhas submissões,
  com AC, WA, RE, CE e TLE, dentro e fora de contest). A resposta do
  login é inventada (a real tem o meu e-mail), com o token
  `fixture-token`. Nenhum enunciado: o catálogo só tem slug e título.
- 2026-11-26 — Comportamento: todos os testes passaram com o código do
  passo 5. Detalhes que os testes não fixam:
  - os detalhes de todos os contests são buscados (26 requisições na
    primeira execução, 1 s entre elas, depois do cache de 24 h);
  - contests e listas só são criados quando um problema do banco aponta
    para eles;
  - um problema que está num contest e numa lista fica com o contest.
- 2026-11-26 — Qualidade: o erro do login não leva `cause` de propósito
  (o pedido tinha a senha, e um erro de rede pode descrevê-lo); a regra
  `preserve-caught-error` foi desligada só nessa linha, com o motivo.
  Testes novos para os ramos que faltavam: resposta que não é JSON,
  título de contest com dois matches no site e o erro do
  `lubu sync gempro`. Cobertura de `src/judges/**`: linhas 99,7,
  statements 98,2, funções 100, branches 84,4 (limiares mantidos).
- 2026-11-26 — AC-11, execução real (`LUBU_HOME=.lubu`, credenciais de
  `~/.config/lubu/gempro.env`, `lubu sync gempro --report`):
  - 56 problemas criados, 69 tentativas (47 AC, 18 WA, 2 RE, 1 CE,
    1 TLE), 9 participações ao vivo, 43 tentativas ligadas a elas;
  - 55 dos 66 provisórios `gempro` resolvidos; os 11 pendentes são
    "gempro contest 5" (6) e "contest6_div-1" (5), contests de 2024 que
    não existem no site atual;
  - os 56 problemas do gempro não têm rótulos (o site não tem tags) e
    vão para o classificador; no total, 642 problemas precisam dele;
  - segunda execução (do cache): nada novo; `lubu import comp` depois:
    0 novas, 1 100 inalteradas; o `~/comp` ficou igual;
  - a senha e o token não aparecem em nenhum arquivo de `.lubu/`.
- 2026-11-26 — Gates: `pnpm check` verde (45 arquivos, 248 testes, build
  ok), `pnpm coverage` verde, `pnpm test:fuzz` verde.
- 2026-11-26 — Review: o dono aprovou e pediu o merge. ADR-T05-1 vai
  para `accepted`.
