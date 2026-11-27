---
id: T09
title: Modelo de habilidade
status: in-progress
wave: 0
branch: task/T09-skill-model
depends_on: [T03, T04, T05, T08]
adrs: [ADR-0002, ADR-T03-2, ADR-T03-3, ADR-T04-1, ADR-T08-1, ADR-T09-1]
feature:
tutorial:
tags: [task]
---

# T09 Modelo de habilidade

## Goal

Existe o comando `lubu skills`. Ele estima a minha habilidade em cada nó
da taxonomia (assunto e ideia) **na escala de rating do Codeforces**, com
a incerteza, a partir dos problemas que resolvi e dos que tentei e não
resolvi, ponderando a dificuldade de cada problema e o quão recente é o
resultado. Ao lado de cada estimativa vêm **três problemas do CF ainda não
tentados** daquele tópico (na estimativa −200, nela e +200), com o link,
para eu conferir se a estimativa bate. Cada execução grava um retrato em
`skill_estimate`.

## Decisões do dono (2026-11-26)

1. **Um resultado por problema.** O AC presumido do comp e o AC do judge
   se fundem num "resolvido", com a data mais confiável.
2. **Dificuldade:**
   - CF: o rating do problema;
   - AtCoder: a dificuldade do AtCoder Problems convertida para a escala
     do CF (tabela da ADR-T09-1);
   - CSES: rating ajustado por `ln(resolvedores)` nos problemas do CF
     (rating e `solvedCount`), aplicado ao número de resolvedores do CSES
     com um deslocamento por seção, marcado como estimado e com mais
     incerteza. O deslocamento corrige a evasão: menos gente chega às
     seções do fim (ADR-T09-1);
   - gempro (e `local:`, dmoj): sem dificuldade na T09. Uma task futura,
     com um agente que estima o rating comparando com problemas do CF,
     vem depois que a ferramenta existir.
3. **Falhas:** WA, TLE, MLE, RE (e PE) são negativas; CE e UNKNOWN são
   ignoradas. Tentar e nunca resolver pesa mais que um WA antes do AC.
4. **Recência:** meia-vida de cerca de 6 meses.
5. **Sem peso por modo do contest.** Depois eu digo como encarei cada
   contest (com conhecimento prévio ou não); sem essa informação, tudo
   conta como ao vivo. Na T09, tudo conta igual.
6. **Saída na escala de rating do CF**, com incerteza, e três problemas do
   CF não tentados por nó, para conferência (faz tempo que não faço
   contest no CF).
7. **O específico vale mais que o genérico.** Peso do rótulo pelo nível do
   nó: área 0,3; tópico 0,6; técnica e variação 1,0 (`implementation` é um
   tópico e vale 0,6; `math` é uma área e vale 0,3). Ideias valem 1,0 (são
   uma lista plana de observações específicas).
8. A evidência **sobe** para cada ancestral com metade do peso por nível e
   **nunca desce** para os filhos. Primária e secundária continuam
   confiança × 1 e confiança × 0,3 (ADR-T03-3).
9. **Armadilhas ficam de fora** até a avaliação de tentativas (T07).
10. `lubu skills` imprime a árvore com valor e incerteza; os retratos ficam
    em `skill_estimate`.

## Spec

### Números de partida (banco de desenvolvimento, 2026-11-26)

- 1 364 problemas: 536 CF com rating, 313 AtCoder com dificuldade, 183
  CSES (sem dificuldade até esta task), 49 CF e 54 AtCoder sem
  dificuldade, 56 gempro, 7 dmoj e 166 `local:`.
- 1 343 problemas com AC e 21 tentados sem AC.
- As tentativas do comp têm data `upper-bound` (a do commit); as dos
  judges, `exact`.

### Catálogo dos judges (migração `0004`)

A tabela nova `catalog_problem` guarda os metadados públicos de **todos**
os problemas do problem set do CF e da lista do CSES, e não só dos que eu
tentei: é dela que saem o ajuste do CSES e as sugestões.

| Coluna | Conteúdo |
|---|---|
| `site`, `code` (chave) | `cf`/`2154B`, `cses`/`1068` |
| `contest_id`, `idx`, `name` | como no problema |
| `rating` | rating do CF (nulo se não há) |
| `solved_count` | `problemStatistics.solvedCount` do CF; resolvedores do CSES (`<span class="detail">r / t</span>`) |
| `category` | seção do CSES (nulo no CF) |
| `tags_json` | tags do CF (lista JSON; `[]` no CSES) |
| `updated_at` | data da gravação |

`lubu sync judges` grava o catálogo (upsert, idempotente) nas fontes
`codeforces` e `cses`, a partir das mesmas respostas que já busca.

### Resultado de cada problema (`src/skills/outcomes.ts`)

Por problema, a partir das tentativas:

- **resolvido** se há algum AC (presumido ou não). A data é a do AC de
  precisão melhor (`exact` > `day` > `upper-bound`); no empate, a mais
  antiga. Sem data, a observação vale como se tivesse uma meia-vida de
  idade.
- **falhas antes do AC:** as tentativas WA/TLE/MLE/RE/PE com data até a
  do AC (ou sem data);
- **não resolvido** se só há falhas; a data é a da última falha;
- CE e UNKNOWN não contam; um problema só com elas não entra.

### Dificuldade (`src/skills/difficulty.ts`)

- `cf-rating`: o próprio valor;
- `atcoder-difficulty`: a tabela linear por partes da ADR-T09-1;
- CSES: `a + b·ln(resolvedores) + deslocamento(seção)`, com `a` e `b` por
  mínimos quadrados nos problemas do catálogo do CF com rating e
  `solved_count ≥ 1`, e
  `deslocamento = 0,5 · b · ln(topo do conjunto / topo da seção)`, em que
  "topo" é o maior número de resolvedores (da seção, ou de todo o CSES);
- tudo é limitado a [800, 3500];
- **confiabilidade**, que multiplica o peso da observação: CF 1,0;
  AtCoder 0,8; CSES 0,6;
- os outros sites ficam sem dificuldade e não entram no ajuste (contam
  como "sem dificuldade" na saída).

### Crédito por nó (`src/skills/credit.ts`)

1. Conjunto efetivo de rótulos do problema (ADR-T03-3: `manual` >
   `agent` > `judge-tag`; agente = execução `ok` mais recente do
   `classify-problem`), só assunto e ideia.
2. **Sucesso** (o AC): cada rótulo vale `papel × confiança × nível`, com
   papel 1 (primária) ou 0,3 (secundária) e nível 0,3/0,6/1,0 (área/
   tópico/técnica e variação; ideia 1,0). Um ancestral a `k` níveis
   recebe esse valor × 0,5^k. Para cada nó, vale o **maior** valor entre
   os rótulos que chegam a ele (um problema conta uma vez por nó).
3. **Falha:** só as primárias, divididas pela confiança
   (`confiança / soma das confianças primárias da dimensão`) × nível; o
   ancestral recebe × 0,5^k, e as parcelas que chegam ao mesmo nó se
   **somam** (nunca passam de 1).
4. Nada desce para os filhos; armadilhas nunca recebem nada.

### Estimativa (`src/skills/estimate.ts`)

Modelo logístico da escala do CF: `P(resolver) = 1 / (1 + 10^((d − s)/400))`.
Para cada nó, `s` é a estimativa MAP de

`Σ wᵢ [yᵢ ln pᵢ + (1 − yᵢ) ln(1 − pᵢ)] − (s − μ)² / (2σ²)`

por Newton (côncava, então converge), com:

- observações de um problema resolvido: `y = 1` com o peso de sucesso;
  e `y = 0` com o peso de falha × 0,25 por falha antes do AC, até 0,75;
- problema não resolvido: `y = 0` com o peso de falha × 1;
- `w = crédito × confiabilidade × 2^(−idade / 182,5 dias)`;
- prior: primeiro uma estimativa **global** com todos os problemas (peso
  1 cada) e prior N(1500, 500²); depois cada nó com prior
  N(global, 300²), que puxa nós com pouca evidência para o global;
- incerteza = `1 / √(informação de Fisher + 1/σ²)` no ponto MAP;
- `evidence_count` = problemas com dificuldade e peso > 0 no nó;
  `last_evidence_at` = a data mais recente entre eles.

### Sugestões para conferência (`src/skills/recommend.ts`)

Para um nó com estimativa `s`, os alvos são `r = round(s/100)·100 − 200`,
`r` e `r + 200`, limitados a [800, 3500]. Para cada alvo: entre os
problemas do catálogo do CF com rating exatamente `r`, que eu **nunca
tentei** e cujas tags mapeiam (`data/taxonomy.yaml`, `mappings.codeforces`)
para o nó ou um descendente dele, o de maior `solved_count` (o mais
"clássico"); no empate, o contest mais recente, depois a letra. Sem
candidato, o alvo fica vazio. O link é
`https://codeforces.com/contest/<contest>/problem/<letra>`.

### Retrato e saída

- `skill_estimate`: uma linha por nó com evidência, `model_version = 1`,
  `computed_at` do relógio, valor, incerteza, contagem, última evidência
  e versão da taxonomia. `--dry-run` não grava.
- `lubu skills [--dimension subject|idea] [--min-evidence n] [--dry-run]
  [--report]`: a árvore da dimensão só com os nós que têm evidência (e os
  ancestrais deles), uma linha por nó `id  valor ± incerteza  (n)`, e
  embaixo a linha das três sugestões. O cabeçalho diz a versão do modelo,
  a data, quantos problemas têm dificuldade e quantos não têm, por site.
  `--min-evidence` (padrão 1) esconde nós com menos problemas. `--report`
  acrescenta o ajuste do CSES (`a`, `b`, desvio do resíduo) e a mediana
  estimada por seção.

### Critérios

- **AC-1** — A migração `0004` cria `catalog_problem`, e o `sync judges`
  grava nela o problem set do CF (rating, `solvedCount`, tags) e a lista
  do CSES (seção e resolvedores), sem duplicar ao rodar de novo.
  *Test:* `src/store/migrations.test.ts`; `src/judges/codeforces.test.ts`
  › "codeforces problemset given statistics returns the solved counts";
  `src/judges/cses.test.ts` › "cses list given task details returns the
  solver counts"; `src/judges/sync.test.ts` › "sync judges writes the
  codeforces and cses catalogs once".
- **AC-2** — Um resultado por problema: AC presumido e AC do judge
  fundidos com a data mais confiável; falhas antes do AC contadas; CE e
  UNKNOWN ignorados; não resolvido com a data da última falha.
  *Test:* `src/skills/outcomes.test.ts`; `src/skills/outcomes.prop.test.ts`
  › "outcome of a problem does not depend on attempt order".
- **AC-3** — Dificuldade: CF direto; AtCoder pela tabela (monótona e
  contínua); CSES pelo ajuste com o deslocamento de evasão; limites
  [800, 3500]; confiabilidade por site; outros sites sem dificuldade.
  *Test:* `src/skills/difficulty.test.ts`;
  `src/skills/difficulty.prop.test.ts` › "atcoder conversion is
  monotonic", "log fit recovers an exact line".
- **AC-4** — Crédito: pesos por papel, confiança e nível; metade por
  nível ao subir; nada desce; maior valor no sucesso, soma das parcelas
  primárias na falha; armadilhas fora; conjunto efetivo da ADR-T03-3.
  *Test:* `src/skills/credit.test.ts`; `src/skills/credit.prop.test.ts` ›
  "an ancestor never gets more credit than the labelled node", "failure
  credit at a node never exceeds 1".
- **AC-5** — Estimativa: Newton converge; um AC a mais nunca baixa a
  estimativa, uma falha a mais nunca a sobe, um AC mais difícil nunca dá
  estimativa menor, mais evidência nunca aumenta a incerteza; peso de
  recência é 1 hoje e 0,5 em 182,5 dias; sem evidência, a estimativa é o
  prior.
  *Test:* `src/skills/estimate.test.ts`; `src/skills/estimate.prop.test.ts`.
- **AC-6** — Sugestões: alvos −200/0/+200 arredondados; só problemas do CF
  não tentados, com tag que mapeia para o nó ou um descendente; maior
  `solved_count` com desempate estável; alvo sem candidato fica vazio.
  *Test:* `src/skills/recommend.test.ts`.
- **AC-7** — O modelo lê o banco (problemas, tentativas, rótulos,
  catálogo), calcula a global e os nós, e grava um retrato em
  `skill_estimate` (nada com `--dry-run`); a mesma entrada e o mesmo
  relógio dão o mesmo resultado.
  *Test:* `src/skills/model.test.ts`.
- **AC-8** — A saída: árvore só com nós com evidência e ancestrais,
  `valor ± incerteza (n)`, a linha das sugestões com link, o cabeçalho
  com as contagens por site, `--min-evidence` e o bloco do `--report`.
  *Test:* `src/skills/render.test.ts`.
- **AC-9** — `lubu skills [--dimension subject|idea] [--min-evidence n]
  [--dry-run] [--report]` liga tudo.
  *Test:* `src/cli/program.test.ts`.
- **AC-10** — Execução real (`LUBU_HOME=.lubu`, depois de um
  `lubu sync judges` que enche o catálogo), com o resumo no *Log* e a
  conferência do dono em alguns nós. *Prova:* o *Log*.

## Out of scope

- Dificuldade de gempro, `local:` e dmoj (task futura, por agente).
- Declarar como um contest foi encarado (conhecimento prévio); peso por
  modo de contest.
- Armadilhas e o crédito guiado por avaliação (T07).
- Plano de estudos e recomendações de treino (T10): as sugestões daqui
  são só para conferir a estimativa.
- Histórico/gráfico dos retratos.

## Files owned

- `src/skills/**` (o `src/skills/index.ts` vazio da fundação sai)
- `src/store/migrations/0004-catalog-problem.ts`, `src/store/migrations/index.ts`,
  `src/store/schema.ts`, `src/store/migrations.test.ts`, `src/store/db.test.ts`
- `src/judges/codeforces.ts`, `src/judges/cses.ts`, `src/judges/sync.ts` e
  os testes deles; `tests/fixtures/judges/**` (só se faltar algum campo)
- `src/cli/program.ts`, `src/cli/program.test.ts`
- `docs/architecture/Modelo de dados.md` (a tabela `catalog_problem`)
- `vitest.config.ts` (limiar de `src/skills/**`)
- `AGENTS.md` (o comando `lubu skills`)
- `docs/decisions/ADR-T09-1 …`

## Subtasks (one commit each)

- [ ] spec — `docs(T09): specify skill model acceptance criteria`
- [ ] tests — `test(T09): add failing tests for the skill model`
- [ ] models — `feat(T09): add skill model types and catalog migration`
- [ ] behaviour — `feat(T09): implement lubu skills`
- [ ] quality — `chore(T09): pass lint, format and coverage ratchet`
- [ ] docs — `docs(T09): record skill model log`

## Notas para o batch

- **Tamanho:** L. O grosso é o crédito, a estimativa e o catálogo.
- **Bloquear se:** o catálogo do CF não trouxer `problemStatistics`; ou a
  execução real der estimativas sem sentido (ex.: tudo no prior).
- **Fatia menor aceitável:** AC-1 a AC-9 sem a execução real.

## Log

- 2026-11-26 — Nota escrita a partir das respostas do dono (sessão
  anterior). Duas escolhas novas nesta sessão: o deslocamento do CSES
  corrige a evasão pela metade, e a tabela AtCoder → CF da ADR-T09-1 foi
  aceita como heurística.
