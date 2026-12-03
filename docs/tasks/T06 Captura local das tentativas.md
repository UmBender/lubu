---
id: T06
title: Captura local das tentativas
status: review
wave: 0
branch: task/T06-local-capture
depends_on: [T02, T03, T04]
adrs: [ADR-0002, ADR-0003, ADR-T03-2, ADR-T04-2, ADR-T06-1, ADR-T06-2]
feature:
tutorial:
tags: [task]
---

# T06 Captura local das tentativas

## Goal

Dá para registrar, sem rede e em um comando curto, qualquer submissão
(inclusive WA, TLE, MLE, RE e CE) com o código usado, e o contest que
estou fazendo, em qualquer site. Depois o `lubu sync judges` completa o
que a API souber, sem duplicar.

## Prioridade (dono, 2026-12-03)

Por causa da graduação há pouco tempo para o lubu, mas ainda saem
contests e questões. As ferramentas de guardar vêm primeiro: submissões
erradas, o contest feito e os commits padronizados ([[T11 Commiter do comp]]).
Análise, plano, propostas e construção de material ficam para depois.

## Já decidido

Em [[Captura local das tentativas]] (2026-11-26): C1, C2, C3 e C6 na
T06; C4 e C5 numa T12 depois; a captura local é a fonte da verdade a
partir de `capture_since`; o veredicto do judge vence o meu; só guardo
caso de teste que seja meu, e a descrição dele.

No planejamento do batch (2026-12-03): a primeira entrega inteira, para
todos os judges e o CF; os campos opcionais `-t`, `--time`, `--memory`,
`--msg` e `--note` entram por último; sessões fora de contest (resto do
C2), C4, C5, C7 e C8 ficam de fora; os AC-6 e AC-7 da T11 entram aqui.

## Spec

Decisões: [[ADR-T06-1 Local capture of attempts and contests]] e
[[ADR-T06-2 Local attempts first, the judge completes them]].

- **AC-1** — `lubu submit <arquivo> <veredicto>` (AC, WA, TLE, MLE, RE, CE,
  PE, UNKNOWN, em qualquer caixa) grava uma tentativa `submit` com o
  código no armazém por hash, a data `exact` do relógio e, no primeiro, o
  `capture_since` em `config.yaml` sem apagar o resto. *Test:*
  `src/ingest/submit.test.ts`, `src/store/config.test.ts`,
  `src/cli/capture.test.ts` e `tests/capture.test.ts` (o binário).
- **AC-2** — O problema sai, nesta ordem, de `--problem` (id, URL, `2154B`
  ou letra do contest), da letra no contest aberto (mesmas regras de id do
  `lubu commit`), do `README.md`, da tentativa anterior do mesmo arquivo
  do `~/comp`; senão pergunta, se houver terminal, ou falha. *Test:*
  `src/ingest/capture-problem.test.ts`,
  `src/ingest/capture-problem.prop.test.ts` e `src/cli/capture.test.ts`.
- **AC-3** — `lubu contest start <contest> [--virtual] [--site]` e `lubu
  contest stop` gravam a participação em qualquer site (id do CF, de outro
  judge, URL ou nome livre); os `submit` do intervalo entram nela; só há
  um contest aberto. *Test:* `src/ingest/contest-session.test.ts`,
  `src/ingest/contest-session.prop.test.ts` e `src/cli/capture.test.ts`.
- **AC-4** — `lubu log` mostra as tentativas recentes, da mais nova para a
  mais antiga, com o contest, os detalhes, o id da submissão, a
  divergência de veredicto e as não capturadas. *Test:*
  `src/ingest/attempt-log.test.ts` e `src/cli/capture.test.ts`.
- **AC-5** — O `sync judges` completa a tentativa local pelo id da
  submissão ou pelo candidato único em ±10 min, com o veredicto do judge
  vencendo o meu e sem apagar o que escrevi; sem candidato, cria a da API,
  marcada como não capturada depois do `capture_since`. *Test:*
  `src/judges/reconcile.test.ts` e `src/judges/sync-capture.test.ts`.
- **AC-6** — Sincronizar duas vezes não duplica nem muda nada, e cada
  tentativa local e cada submissão entram em um vínculo no máximo. *Test:*
  `src/judges/reconcile.prop.test.ts` e `src/judges/sync-capture.test.ts`.
- **AC-7** — A participação do judge reusa a do `contest start`, e resolver
  um provisório nunca apaga uma tentativa de `submit`. *Test:*
  `src/judges/sync-capture.test.ts`.
- **AC-8** (T11 AC-6) — `lubu commit` grava um AC `commit` por `Problem`,
  com o hash do commit, o código e `Solved-At`, sem repetir um AC já
  capturado (mesmo problema e código); `--dry-run` não grava; uma
  importação depois não duplica. *Test:* `src/ingest/committer.test.ts` e
  `src/cli/commit.test.ts`.
- **AC-9** (T11 AC-7) — Commits com `Lubu-Commit` são importados com
  confiança `exact` pelos trailers. *Test:*
  `src/ingest/comp-import.test.ts` › "commit with lubu trailers is
  imported as exact", `src/ingest/lubu-trailers.test.ts` e
  `src/ingest/git-log.test.ts`.
- **AC-10** (C3) — `-t`, `--time`, `--memory`, `--msg`, `--note` e
  `--submission` ficam na tentativa; valores malformados são recusados.
  *Test:* `src/ingest/capture-input.test.ts`,
  `src/ingest/capture-input.prop.test.ts` e `src/cli/capture.test.ts`.
- **AC-11** — `submit`, `contest` e `log` funcionam sem rede e sem agente.
  *Test:* `src/cli/capture.test.ts` (o judge e o agente falham se
  chamados).

## Out of scope

- Sessões fora de contest (resto do C2), causa da falha e debrief (C4 e
  C5, T12), causa sugerida por agente (C7), `lubu run` (C8).
- Os campos `--local`, `--sure` e `--case` e a diff entre tentativas.
- Escrever no `~/comp` além do que o `lubu commit` já faz.

## Files owned

- `src/ingest/capture-input.ts`, `src/ingest/capture-problem.ts`,
  `src/ingest/contest-session.ts`, `src/ingest/submit.ts`,
  `src/ingest/attempt-log.ts`, `src/ingest/problem-rows.ts`,
  `src/ingest/lubu-trailers.ts`, `src/ingest/commit-record.ts` e testes
- `src/ingest/comp-import.ts`, `src/ingest/committer.ts`,
  `src/ingest/git.ts`, `src/ingest/git-log.ts`, `src/ingest/identity.ts` e
  testes
- `src/judges/reconcile.ts`, `src/judges/sync.ts`,
  `src/judges/report.ts` e testes (`src/judges/sync-capture.test.ts`)
- `src/store/migrations/0006-capture.ts`, `src/store/migrations/index.ts`,
  `src/store/schema.ts`, `src/store/config.ts` e testes
- `src/core/clock.ts` e teste (a data local de um instante)
- `src/cli/capture.ts`, `src/cli/commit.ts`, `src/cli/program.ts` e testes
- `tests/capture.test.ts`, `tests/commit.test.ts`,
  `tests/fixtures/capture.ts`
- `AGENTS.md`, `vitest.config.ts`, `docs/architecture/Modelo de dados.md`

## Subtasks (one commit each)

- [x] spec — `docs(T06): specify local capture acceptance criteria`
- [x] tests — `test(T06): add failing tests for local capture`
- [x] models — `feat(T06): add capture types and migration`
- [x] behaviour — `feat(T06): implement local capture and reconciliation`
- [x] quality — `chore(T06): pass lint, format and coverage ratchet`
- [x] docs — `docs(T06): record local capture log`

## Notas para o batch

- **Tamanho:** L.
- **Fatia menor aceitável:** `submit`, `contest`, `log` e os AC-6 e AC-7 da
  T11; a reconciliação registrada como pendente.

## Log

- 2026-12-03 — Rascunho criado quando o dono mudou a prioridade. Nenhum
  código.
- 2026-12-03 — Spec fechado no batch com as respostas do plano. Branch
  criada a partir de `task/T11-comp-committer`.
- 2026-12-03 — Entrega completa (AC-1 a AC-11), sem usar a fatia menor.
  `pnpm check` e `pnpm coverage` verdes (748 testes) e `pnpm test:fuzz`
  verde. Limiares de ramos subiram: `ingest` 87 → 89, `judges` 84 → 86.
- 2026-12-03 — Teste corrigido em commit próprio (`test(T06): fix the file
  without a letter case`): `/tmp/x/main.cpp` é o problema X pela regra da
  pasta com letra; o caso sem letra passou a usar `/tmp/work/main.cpp`.
- 2026-12-03 — Mudanças em testes antigos, no commit `test`: os do `lubu
  commit` passam a usar um `LUBU_HOME` temporário (agora ele grava no
  banco) e a lista de migrações ganhou a `0006-capture`. No passo de
  qualidade entraram testes para os ramos da linha de comando que
  faltavam.
- 2026-12-03 — Escolhas sem o dono (`UNATTENDED CHOICE`) estão nos dois
  ADRs. **Para o dono decidir:** com a regra "só candidato único", duas
  falhas do mesmo problema a menos de 10 minutos ficam ambíguas no sync
  (nada é vinculado, ele avisa e as do judge entram como não capturadas);
  o `--submission` evita. Recomendação no
  [[ADR-T06-2 Local attempts first, the judge completes them]]: parear em
  ordem de tempo quando os números batem.
- 2026-12-03 — Limites: o `lubu log` não mostra diff entre tentativas; não
  há comando para corrigir ou apagar uma tentativa; `--local`, `--sure` e
  `--case` ficaram fora.
- 2026-12-03 — **Não verificado:** a rodada de fumaça na cópia dos dados
  (`LUBU_HOME=.lubu/t06 node bin/lubu.js log`) foi recusada pelas
  permissões do batch. A migração `0006` só rodou em bancos de teste. Para
  o dono: rodar esse comando antes de usar nos dados reais.
