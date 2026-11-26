---
id: ADR-T03-2
title: SQLite data model
status: accepted
kind: decision
date: 2026-11-26
task: T03
builds_on: [ADR-0001, ADR-0002, ADR-0003, ADR-T01-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T03-2 SQLite data model

## Context

O lubu guarda problemas, tentativas (com ou sem código), participações em
contests, rótulos da taxonomia, avaliações de agentes, estimativas de
habilidade e itens do plano. Os dados vêm de várias fontes (`~/comp`, APIs
dos judges, o gempro, `lubu submit`, `lubu commit`, agentes). Cada fonte
precisa poder ser reimportada sem duplicar nada, e todo dado de agente
precisa da proveniência (ADR-0002). O diagrama está em [[Modelo de dados]].

## Decision

- **SQLite** com better-sqlite3 e Kysely. As migrações são código TS em
  `src/store/migrations/`, registradas numa lista explícita (sem leitura
  de pasta), com SQL escrito à mão e `up`/`down`.
- **Tabelas `STRICT`**, chaves estrangeiras ligadas em toda conexão
  (`PRAGMA foreign_keys = ON`) e WAL nos bancos em arquivo.
- **Entidades:**
  - `contest` e `problem` usam id textual `<site>:<código>` (`cf:2154`,
    `cf:2154B`, `atcoder:abc485`, `atcoder:abc485_a`, `cses:1142`,
    `codechef:START265A`, `gempro:<id>`, `local:<slug>`), com o código
    nativo do judge;
  - `local:` serve para os problemas sem API (ADR-T01-1): nome e link
    informados à mão;
  - as outras tabelas usam inteiro autoincrementado.
- **Domínios estáveis no banco** (`CHECK`): veredicto (`AC`, `WA`, `TLE`,
  `MLE`, `RE`, `CE`, `PE`, `UNKNOWN`), origem da tentativa, papel e
  confiança do rótulo, status do item do plano e agente (`claude`, `agy`).
  Os domínios que crescem (sites, linguagens) são validados no código, com
  zod.
- **Tentativa (`attempt`):**
  - o veredicto pode ser presumido (`verdict_presumed = 1`, o "AC
    (presumido)" do comp);
  - a data tem precisão (`exact`, `day`, `upper-bound`): a data de commit
    do comp é `upper-bound`;
  - a confiança da identificação do problema é `exact`, `heuristic` ou
    `unknown`;
  - o código fica fora do banco, num arquivo por hash; o banco guarda
    `code_sha256` e `code_path`, sempre juntos.
- **Armazém de código:** `<dados>/code/<2 primeiros hex>/<sha256>.<ext>`,
  com SHA-256 do conteúdo em bytes. O arquivo nunca é sobrescrito, porque
  o mesmo hash quer dizer o mesmo conteúdo.
- **Idempotência por índices únicos:**
  - `(problem_id, code_sha256)` para as origens `comp` e `commit`, que
    deduplicam entre si (T02, T11);
  - `(origin, external_id)` para as submissões dos judges;
  - `(problem_id, node_id, source, agent_run_id)` para os rótulos.
- **Proveniência dos agentes:** a tabela `agent_run` guarda agente, modelo,
  `prompt_id`, `prompt_version`, hash da entrada, status, saída validada
  (JSON) ou bruta, erro e horários:
  - `evaluation` sempre aponta para um `agent_run`;
  - `problem_label` aponta para um `agent_run` se, e só se, veio de agente;
  - o índice por `(prompt_id, prompt_version, model, input_sha256)` é o
    cache das avaliações (T07).
- **Rótulos (`problem_label`)** guardam o id do nó da taxonomia, o papel
  (`primary` ou `secondary`), a confiança em (0, 1], a fonte (`judge-tag`,
  `manual`, `agent`), o detalhe da fonte (a tag original) e a versão da
  taxonomia.
- **Datas:** texto ISO 8601 em UTC, vindas do `Clock` injetado.
- **Diretório de dados:**
  - `LUBU_HOME`, se definido;
  - senão `$XDG_DATA_HOME/lubu`;
  - senão `~/.local/share/lubu`.

  Dentro dele ficam `lubu.db`, `code/` e `cache/`. Em desenvolvimento,
  `LUBU_HOME=.lubu` (ignorado pelo git). A implementação fica com a T02.

## Alternatives considered

- **Código dentro do banco (BLOB)** — o banco incharia e os arquivos não
  poderiam ser abertos no editor nem passados a compilador e agentes.
- **Proveniência em colunas repetidas** em cada tabela de agente —
  duplicaria dados e perderia a saída bruta e os erros das execuções
  inválidas.
- **Tabela da taxonomia no banco com chave estrangeira** — exigiria
  sincronizar o YAML a cada mudança. Os ids estáveis (ADR-T03-1) já
  garantem a integridade.
- **Ids textuais em todas as tabelas** — as tentativas não têm um id
  natural universal; inteiro mais índices únicos por fonte é mais simples.

## Consequences

- Toda fonte nova escolhe sua chave de idempotência entre as existentes ou
  traz uma migração nova.
- Uma tentativa sem código (`cf-api`) tem `code_sha256` nulo.
- Mudar um domínio do `CHECK` (por exemplo, um veredicto novo) exige uma
  migração que recria a tabela, como é comum no SQLite.

## Rollback plan

As migrações têm `down`. Um modelo diferente entra como migração nova com
ADR que emenda este; os dados existentes são migrados, nunca apagados.
