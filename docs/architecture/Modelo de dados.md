---
title: Modelo de dados
task: "[[T03 Taxonomia e modelo de dados]]"
adrs: [ADR-T03-2, ADR-T12a-1]
tags: [architecture, store]
---

# Modelo de dados

O banco é SQLite (`<dados>/lubu.db`). A migração inicial fica em
`src/store/migrations/0001-initial.ts`, e os tipos do Kysely em
`src/store/schema.ts`. Decisões em [[ADR-T03-2 SQLite data model]].

## Entidades

```mermaid
erDiagram
    contest ||--o{ problem : "tem"
    contest ||--o{ participation : "tem"
    problem ||--o{ attempt : "recebe"
    participation |o--o{ attempt : "durante"
    problem ||--o{ problem_label : "rotulado por"
    agent_run |o--o{ problem_label : "gerou (se agente)"
    problem ||--o{ difficulty_estimate : "estimado em"
    agent_run ||--o{ difficulty_estimate : "gerou"
    attempt ||--o{ evaluation : "avaliada por"
    agent_run ||--o{ evaluation : "gerou"
    problem |o--o{ plan_item : "sugerido em"
    attempt |o--o{ plan_item : "concluiu"
    attempt ||--o{ attempt_cause : "explicada por"
    problem ||--o{ problem_recall : "relembrado em"
    plan_item |o--o{ problem_recall : "perguntou"
    taxonomy_node |o--o{ attempt_cause : "id (pit-*)"
    taxonomy_node ||--o{ problem_label : "id em data/taxonomy.yaml"
    taxonomy_node ||--o{ skill_estimate : "id"
    taxonomy_node |o--o{ plan_item : "id"

    contest {
        text id PK "site:código (cf:2154)"
        text site
        text name
        text kind "contest | list | training"
        text starts_at
    }
    problem {
        text id PK "site:código (cf:2154B)"
        text site
        text code
        text contest_id FK
        text idx "letra no contest"
        text name
        integer difficulty
        text difficulty_scale
        text summary "resumo, nunca o enunciado"
    }
    participation {
        integer id PK
        text contest_id FK
        text mode "live | virtual | practice"
        integer rank
        integer rating_before
        integer rating_after
        text source
        text captured_start_at "do lubu contest start"
        text captured_end_at "nulo enquanto aberto"
    }
    attempt {
        integer id PK
        text problem_id FK
        integer participation_id FK
        text origin "comp | commit | submit | cf-api | ..."
        text verdict "AC | WA | TLE | ..."
        integer verdict_presumed
        text submitted_at
        text submitted_at_precision
        text code_sha256
        text code_path
        text identity_confidence
        text external_id
        text note
        text claimed_verdict "o que eu disse"
        text verified_at "quando o judge confirmou"
        integer uncaptured
        text commit_sha
    }
    agent_run {
        integer id PK
        text agent "claude | agy"
        text model
        text prompt_id
        integer prompt_version
        text input_sha256
        text status
        text output_json
        text started_at
    }
    problem_label {
        integer id PK
        text problem_id FK
        text node_id "taxonomia"
        text role "primary | secondary"
        real confidence "(0, 1]"
        text source "judge-tag | manual | agent"
        integer agent_run_id FK
        integer taxonomy_version
    }
    evaluation {
        integer id PK
        integer attempt_id FK
        integer agent_run_id FK
        text schema_id
        integer schema_version
        text result_json
    }
    skill_estimate {
        integer id PK
        text node_id "taxonomia"
        integer model_version
        text computed_at
        real value
        real uncertainty
        integer evidence_count
    }
    difficulty_estimate {
        integer id PK
        text problem_id FK
        integer rating "[800, 3500], múltiplo de 100"
        real confidence "(0, 1]"
        integer agent_run_id FK
        text created_at
    }
    plan_item {
        integer id PK
        text kind "upsolve | weak-topic | review | new-problem"
        text problem_id FK
        text node_id "taxonomia"
        text reason "justificativa"
        text status
        integer completed_by_attempt_id FK
    }
    attempt_cause {
        integer id PK
        integer attempt_id FK
        text role "failure | fix"
        text node_id "pit-*, ou nulo"
        text code "misread | wrong-idea | implementation | unknown, ou nulo"
        text note
        text created_at
    }
    problem_recall {
        integer id PK
        text problem_id FK
        integer plan_item_id FK "opcional"
        text result "remembered | forgot"
        text note
        text created_at
    }
```

`taxonomy_node` não é uma tabela: representa os ids de
`data/taxonomy.yaml` ([[Taxonomia]]), guardados como texto e validados
pelo código.

## Tabelas

| Tabela | Uma linha é… | Chave natural / idempotência |
|---|---|---|
| `contest` | um contest, lista ou treino de um judge | `id` = `<site>:<código>` |
| `problem` | um problema | `id` = `<site>:<código>`; `(site, code)` único |
| `participation` | uma participação minha num contest (ao vivo, virtual ou treino) | `(contest_id, mode, started_at)` |
| `attempt` | uma tentativa: submissão, solução do comp, registro do `lubu submit`/`lubu commit` | `(problem_id, code_sha256)` para `comp`/`commit`; `(origin, external_id)` para judges |
| `agent_run` | uma chamada a `claude -p`/`agy -p` | cache por `(prompt_id, prompt_version, model, input_sha256)` |
| `problem_label` | um nó da taxonomia atribuído a um problema | `(problem_id, node_id, source, agent_run_id)` |
| `evaluation` | a avaliação de uma tentativa por um agente | `(attempt_id, agent_run_id)` |
| `skill_estimate` | a estimativa de habilidade num nó, num instante | `(node_id, model_version, computed_at)` |
| `plan_item` | um item do plano de estudos, com a justificativa | — |
| `problem_lookup` | a pendência de um problema provisório `local:` (fonte, site alvo, método, contest, divisão, letra, nome), migração `0002` ([[ADR-T02-2 Provisional problems for comp solutions]]) | `problem_id` |
| `agent_run_item` | um problema de uma chamada em lote a um agente, com o hash da entrada do problema e o status do item; migração `0003`, sem chave estrangeira para `problem` (é histórico) ([[ADR-T08-1 Agent classifier with two model tiers]]) | `(agent_run_id, problem_id)` |
| `catalog_problem` | os metadados públicos de um problema do problem set do CF ou da lista do CSES, tentado ou não (rating, resolvedores, seção, tags); migração `0004`, gravada pelo `lubu sync judges`, sem chave estrangeira para `problem` ([[ADR-T09-1 Skill model on the Codeforces rating scale]]) | `(site, code)` |
| `difficulty_estimate` | estimativa de dificuldade na escala do CF feita por agente, append-only; migração `0005` ([[ADR-T13-1 Agent difficulty estimation]]) | `id` (histórico por problema) |
| `problem_alias` | um id antigo (em geral `local:`) e o problema real em que ele virou; a importação segue o alias | `alias` |
| `attempt_cause` | uma causa que eu dei para uma tentativa (por que falhou ou o que consertou), append-only; migração `0007` ([[ADR-T12a-1 Append-only causes and recalls]]) | `id` (vale a mais nova por tentativa e papel) |
| `problem_recall` | uma releitura: se eu ainda lembrava o problema, append-only; migração `0007` ([[ADR-T12a-1 Append-only causes and recalls]]) | `id` (valem todas, em ordem de data) |

## Regras que o banco garante

- Chaves estrangeiras ligadas em toda conexão.
- `attempt`:
  - veredicto em `AC`, `WA`, `TLE`, `MLE`, `RE`, `CE`, `PE` ou `UNKNOWN`;
  - `code_sha256` (64 hex) e `code_path` ou existem juntos ou faltam
    juntos;
  - `submitted_at` e a precisão andam juntos;
  - `claimed_verdict` na mesma lista de veredictos (migração `0006`).
- `participation`: no máximo uma aberta (`captured_start_at` preenchido e
  `captured_end_at` nulo) em todo o banco (migração `0006`).
- `problem_label`:
  - confiança em (0, 1];
  - `agent_run_id` presente se, e só se, `source = 'agent'`.
- `agent_run`: status `ok` exige `output_json`, e `output_json` é JSON
  válido.
- `problem`: `id = site || ':' || code`; dificuldade e escala andam
  juntas.
- `plan_item`: aponta para um problema, para um nó ou para os dois;
  `done` exige `completed_at`.
- `problem_lookup`: só aceita um problema provisório (`local:`).
- `problem_alias`: aponta para um problema existente e nunca para si
  mesmo.
- `attempt_cause` (migração `0007`): exatamente um entre `node_id` e
  `code`; `node_id` começa com `pit-` (o código confere se ele existe na
  taxonomia) e `code` está na lista fixa; papel `failure` ou `fix`.
- `problem_recall` (migração `0007`): `result` é `remembered` ou `forgot`;
  o item do plano, se houver, existe.

## Código das tentativas

`<dados>/code/<aa>/<sha256>.<ext>`: `aa` são os dois primeiros
caracteres do hash, e o hash é o SHA-256 do conteúdo em bytes. O
`code_path` no banco é relativo ao diretório de dados. Um arquivo nunca é
sobrescrito.

## Diretório de dados

`LUBU_HOME`, senão `$XDG_DATA_HOME/lubu`, senão `~/.local/share/lubu`.
Dentro dele:

- `lubu.db`;
- `code/`;
- `cache/<host>/<sha256 da url>.json`: respostas das APIs com url e data
  ([[ADR-T04-1 Judge sync - network, cache and sources]]);
- `config.yaml`: as configurações do usuário, fora do git, como
  `handles: {codeforces: …, atcoder: …}` para o `lubu sync judges` e
  `capture_since`, gravado pelo primeiro `lubu submit`.

## Dados dos judges (T04)

- `problem.metadata_source`: `codeforces`, `atcoder-problems` ou `cses`
  quando os metadados vieram do judge; `comp` quando vieram só do comp.
- Tentativas com origem `cf-api` e `atcoder-api`: sem código, data
  `exact`, `external_id` = id da submissão.
- `participation` com `source = 'cf-api'` e `external_id` = id do contest.
- `problem_alias` com `source = 'sync-judges'`: provisórios resolvidos
  ([[ADR-T04-2 Resolving provisional problems and judge attempts]]).
- `problem_label` com `source = 'judge-tag'` e `source_detail`
  `<fonte>:<tags>`.

## Captura local (T06)

Decisões em [[ADR-T06-1 Local capture of attempts and contests]] e
[[ADR-T06-2 Local attempts first, the judge completes them]]; colunas da
migração `0006`.

- `lubu submit` grava `origin = 'submit'`, data `exact`, o código no
  armazém e `source_ref` = caminho no `~/comp` (ou absoluto fora dele).
- `lubu commit` grava `origin = 'commit'`, AC presumido, data `day` e
  `commit_sha`; um AC já capturado do mesmo problema e código só ganha o
  `commit_sha`.
- `lubu contest start` grava a participação com `source = 'lubu'`; a do
  judge reusa essa linha e só preenche o `external_id` e o rating.
- O `sync judges` completa a tentativa local: `external_id`,
  `verified_at`, o veredicto do judge em `verdict` (o meu em
  `claimed_verdict`) e os campos vazios. `uncaptured = 1` marca a
  submissão de depois do `capture_since` sem registro local.

## Debrief (T12)

Decisão em [[ADR-T12a-1 Append-only causes and recalls]]; tabelas da
migração `0007`, lidas e gravadas por `src/review/`.

- `attempt_cause`: corrigir é gravar outra linha; vale a de maior
  `created_at`, depois maior `id`, por tentativa e papel. Quando uma
  tentativa é trocada por outra, as causas vão para a que fica.
- `problem_recall`: todas as linhas contam. Resolver um provisório leva as
  releituras para o problema real, e o `import comp` não apaga um
  provisório que tem uma.

## Modelo de habilidade (T09)

- `catalog_problem`: o problem set inteiro do CF (rating, `solvedCount`,
  tags) e a lista do CSES (seção, resolvedores), atualizados a cada
  `sync judges`.
- `skill_estimate`: um retrato por execução de `lubu skills`, uma linha
  por nó com evidência, `model_version = 1`
  ([[ADR-T09-1 Skill model on the Codeforces rating scale]]).
- `difficulty_estimate`: estimativas por agente de problemas sem rating de
  judge (`lubu estimate`), nunca sobrescreve `problem.difficulty`
  ([[ADR-T13-1 Agent difficulty estimation]]).
