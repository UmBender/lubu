---
id: ADR-T30-1
title: Peer benchmarks across contests
status: proposed
kind: decision
date: 2026-12-20
task: T30
builds_on: [ADR-0003, ADR-T04-1, ADR-T05-1, ADR-T07a-1, ADR-T10-2]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T30-1 Peer benchmarks across contests

## Context

Com a [[T29 Tempos do contest no avaliador]], o `lubu eval` passou a mostrar o
tempo gasto na questão (desde o AC anterior ou o início do contest) comparado ao
p75 pessoal do usuário. Isso responde se uma questão foi lenta para o próprio
histórico, mas não diz se ela era naturalmente demorada naquele contest nem qual
é o ritmo de competidores do mesmo nível e de um nível acima (meta de evolução).

Além disso, o usuário participa de contests em vários judges (Codeforces,
AtCoder, gempro…), com disponibilidade diferente de standings públicos e sem
querer guardar dados pessoais de terceiros no banco (ADR-0003) nem contornar
login ou anti-bot.

## Decision

1. **Armazenamento só de agregados (`contest_peer_benchmark`, migração 0008).**
   Guardamos uma linha por `(problem_id, contest_id, band)` com
   `band ∈ {'peer', 'higher'}` e apenas estatísticas agregadas:
   `median_minutes`, `p25_minutes`, `p75_minutes`, `sample_size`, `rating_low`,
   `rating_high`, `source` e `fetched_at`, com `CHECK` garantindo
   `0 <= p25_minutes <= median_minutes <= p75_minutes`, `sample_size > 0` e
   `rating_high >= rating_low`. Nenhum handle ou submissão individual de
   terceiros é persistido no banco ou retornado fora do adaptador do judge.

2. **Faixas de rating e quantis configuráveis.**
   A função pura `computePeerBenchmarks` recebe pares anônimos
   `(rating, solveMinutes)` e o `userRating`, calculando `p25`, mediana e `p75`
   por interpolação linear (R-7, preservando `min <= p25 <= median <= p75 <= max`
   e simetria em amostras pares) para duas faixas padrão (configuráveis em
   `config.yaml` sob `benchmarks:`):
   - `peer`: `[userRating - 100, userRating + 100]` (`peerHalfWidth: 100`)
   - `higher`: `[userRating + 200, userRating + 400]` (`higherLowOffset: 200`,
     `higherHighOffset: 400`)
   Faixas com menos de `minSampleSize` (padrão `8`) amostras são omitidas.

3. **Definição de `solveMinutes` alinhada à T29.**
   Para cada competidor nos standings, os problemas resolvidos são ordenados por
   `bestSubmissionTimeSeconds` crescente e cada resolução recebe o tempo
   incremental desde o AC anterior (ou desde o início do contest no primeiro AC),
   exatamente como `loadContestTiming` (T29) e `slowSolves` (T10) medem o tempo
   do usuário.

4. **Interface independente de judge (`PeerBenchmarkSource`).**
   Cada judge implementa `PeerBenchmarkSource.fetchContestSamples(request)`
   devolvendo `{ status: "ok", source, samplesByProblem }` ou
   `{ status: "unavailable", reason }`:
   - **Codeforces (`codeforcesBenchmarkSource`)**: consulta
     `contest.ratingChanges` (para obter `oldRating > 0` de cada competidor
     oficial) e, só se houver mudanças de rating, `contest.standings`
     (`showUnofficial=false`), usando o cliente HTTP com cache de 24 h. Contests
     de gym (`contestId >= 100000`), contests sem rating do usuário ou contests
     não-rated devolvem `unavailable` sem falhar o `sync`. Os handles são
     cruzados apenas em memória e descartados antes de retornar.
   - **AtCoder (`atcoderBenchmarkSource`)**: devolve `unavailable`
     explicitamente. A API usada pelo lubu (AtCoder Problems / `kenkoooo`,
     ADR-T04-1) não expõe standings por contest nem ratings por participante, e
     o endpoint do `atcoder.jp` exige sessão/anti-bot, o que fica fora de escopo.
   - **Gempro (`gemproBenchmarkSource`)**: devolve `unavailable`
     explicitamente, pois a API pública do Gempro (ADR-T05-1) não possui sistema
     de rating nem endpoint público de standings com tempos e ratings.

5. **Integração no `lubu sync judges` e no `lubu eval`.**
   - `lubu sync judges` executa os adaptadores para os contests `live`/`virtual`
     participados que têm problemas no banco. Qualquer indisponibilidade ou
     amostra insuficiente é registrada no relatório (`--report`) sem falhar o
     `sync`.
   - `lubu eval` carrega os benchmarks de `(problem_id, contest_id)` junto ao
     `ContestTiming`, exibindo `benchmarks: peers (...); higher (...)` na saída,
     no `--dry-run` e no prompt, e incluindo-os na chave de cache (`inputHash`).
     Quando ausentes, o `eval` mantém intacto o tempo próprio da T29.

## Alternatives considered

- **Guardar tempo acumulado desde o início do contest em vez do delta desde o AC anterior** — não seria diretamente comparável ao `time: 48 min (from previous AC)` exibido pela T29.
- **Scraping autenticado do `atcoder.jp/contests/<id>/standings/json`** — exigiria cookies/login e contornaria proteção anti-bot, violando o escopo e a política de segurança do projeto.
- **Guardar tabelas individuais de standings no SQLite** — violaria ADR-0003 e inflaria o banco com dezenas de milhares de linhas de terceiros por contest.

## Consequences

- Novos judges que exponham standings públicos com ratings podem plugar um
  `PeerBenchmarkSource` sem alterar schema, `sync` nem `lubu eval`.
- Contests sem standings públicos (AtCoder, gempro, CF gyms e unrated) continuam
  com o p75 pessoal da T29 e mostram o motivo da ausência em
  `lubu sync judges --report`.
- A primeira sincronização de um contest rated do Codeforces faz duas chamadas
  extras (`contest.ratingChanges` + `contest.standings`), ambas cacheadas em
  disco por 24 h.

## Rollback plan

Reverter os commits da T30, rodar a migração `down` de `0008-peer-benchmark`
(que apaga `contest_peer_benchmark`) e registrar um ADR `kind: rollback`
apontando para este.
