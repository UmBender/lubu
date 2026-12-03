---
id: ADR-T13-1
title: Agent difficulty estimation
status: accepted
kind: decision
date: 2026-11-27
task: T13
builds_on: [ADR-0002, ADR-0003, ADR-T08-1, ADR-T09-1]
amends: [ADR-T09-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T13-1 Agent difficulty estimation

## Context

No modelo de habilidade da T09 (ADR-T09-1), problemas do `local:`,
gempro e dmoj — além de cerca de 54 do AtCoder e 49 do Codeforces sem
rating — ficam fora da estimativa por não terem dificuldade na escala do
CF. Os 183 do CSES já têm dificuldade estimada pelo ajuste em
`catalog_problem` (ADR-T09-1). Ao mesmo tempo, um rating estimado por
agente tem mais incerteza que um rating de judge e nunca pode
sobrescrever um rating oficial que apareça depois.

## Decision

- **Sites incluídos:** `local`, `gempro`, `dmoj`, e problemas de `cf` e
  `atcoder` com `difficulty IS NULL`. O `cses` fica de fora (já tratado
  pela T09). Um rating de judge que aparecer depois em `problem.difficulty`
  sempre vence a estimativa do agente.
- **Entrada por problema:** igual à T08 (ADR-T08-1) — o código de AC
  mais recente do dono (cortado em 24 KB) e as tags do judge quando
  existem; sem código de AC, o enunciado lido na hora em memória e
  nunca gravado em disco, cache HTTP, banco ou logs (ADR-0003).
- **Referências no prompt:** para cada problema, 6 problemas do CF que o
  dono resolveu (com código de AC e rating conhecido), escolhidos de forma
  determinística nos mesmos nós da taxonomia (rótulos efetivos da T08),
  espalhados entre `estimativa global − 400` e `+ 400`. Se faltarem
  referências nos nós do problema, completa pelos nós ancestrais e, por
  fim, por qualquer problema resolvido do CF na faixa de rating (e fora
  dela se ainda faltar). Cada referência leva título, rating e o código
  do dono cortado em 6 KB — nunca enunciado de terceiro guardado.
- **Modelo e lotes:** modelo padrão `gemini-4-neon-high` (tier forte da
  T08), configurável em `config.yaml` (`agents: {estimate: …}`), em
  lotes de 4 problemas por chamada ao `agy -p`. Reutiliza o runner, o
  cache por item em `agent_run` / `agent_run_item` (prompt
  `estimate-difficulty`, versão 1) e o tratamento de `quota` da T08.
- **Saída estruturada:** `{ problem, rating, confidence, comparable,
  reason }`, com `rating` inteiro múltiplo de 100 em `[800, 3500]`,
  `confidence` em `(0, 1]` e `comparable` subconjunto dos ids de
  referência enviados para aquele problema. Saída inválida é rejeitada e
  tentada uma vez mais, nunca consertada.
- **Armazenamento:** nova tabela `difficulty_estimate` (migração `0005`:
  `id`, `problem_id`, `rating`, `confidence`, `agent_run_id`,
  `created_at`), append-only. `problem.difficulty` nunca é escrito pelo
  estimador. O modelo de habilidade lê a estimativa mais recente de cada
  problema como fonte `agent-estimate`.
- **Piloto e confiabilidade (emenda ADR-T09-1):** `--pilot n` estima às
  cegas `n` problemas resolvidos do CF e do AtCoder com rating conhecido
  (rating ocultado; o próprio problema excluído de suas referências) e
  calcula MAE, viés, correlação de Pearson e piores erros. Se `MAE ≤ 250`
  no piloto de 40 problemas, a fonte `agent-estimate` entra no modelo de
  habilidade com confiabilidade `0.5` (ou valor menor indicado pelo
  piloto); se `MAE > 250`, a confiabilidade fica em `0` (fonte não usada)
  e a execução real é pulada.

## Alternatives considered

- **Escrever em `problem.difficulty`** — mistura estimativa de agente
  com rating de judge, perde histórico e dificulta substituir quando o
  judge publicar rating.
- **Mandar só títulos e tags nas referências** — economiza tokens, mas o
  código do dono mostra a complexidade real da implementação.
- **Estimar sem piloto** — arrisca poluir o modelo de habilidade com
  ruído caso o agente erre muito a calibração na escala do CF.

## Consequences

- Problemas de `local:`, gempro, dmoj e sem rating do CF/AtCoder passam
  a contribuir para `lubu skills` se o piloto validar o erro.
- Cada lote de 4 problemas consome cerca de 30–40 mil tokens de entrada;
  o cache por item evita rechamar o agente para problemas cuja entrada
  não mudou.

## Rollback plan

Remover a fonte `agent-estimate` de `src/skills/params.ts` e
`src/skills/difficulty.ts`, adicionar uma migração que remova
`difficulty_estimate` e reverter os commits da T13 com um ADR
`kind: rollback`.
