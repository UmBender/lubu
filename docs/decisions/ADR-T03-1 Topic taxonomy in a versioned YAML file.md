---
id: ADR-T03-1
title: Topic taxonomy in a versioned YAML file
status: accepted
kind: decision
date: 2026-11-26
task: T03
builds_on: [ADR-0001]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T03-1 Topic taxonomy in a versioned YAML file

## Context

As tags do Codeforces são rasas demais para o plano de estudos: "dp" não
separa DP em intervalos de DP com bitmask, nem de DP com convex hull
trick. O lubu precisa de uma taxonomia própria que:

- diferencie técnicas e variações;
- separe *o que* se usa (assunto) de *como se enxerga* o problema (ideia)
  e de *onde se erra* (implementação e armadilhas);
- tenha ids que nunca quebram os rótulos já gravados no banco;
- seja editável à mão e revisável no diff;
- traduza as tags dos judges.

## Decision

- **Arquivo:** `data/taxonomy.yaml`, versionado, com um campo `version`
  (inteiro). Ele sobe a cada nó adicionado, movido ou tornado obsoleto.
  Rótulos e estimativas gravam a versão com que foram feitos.
- **Três dimensões, em seções separadas:**
  - `subjects`: a hierarquia aninhada por `children`, com o nível dado pela
    profundidade (1 área, 2 tópico, 3 técnica, 4 variação; no máximo 4);
  - `ideas`: ideias e observações, lista plana;
  - `pitfalls`: implementação e armadilhas, lista plana.
- **Nó:** `id`, `name` (português) e `description` (até 200 caracteres).
  Os campos opcionais são `deprecated: true` e `replaced_by: <id>`.
- **Ids:**
  - kebab-case ASCII e únicos em todas as dimensões;
  - os de ideia começam com `idea-` e os de armadilha com `pit-`;
  - um id **nunca muda nem é apagado**: mover um nó de lugar mantém o id,
    e um nó que perde o sentido fica `deprecated` apontando para o
    substituto;
  - `data/taxonomy-ids.txt` é a lista append-only de todos os ids
    publicados, e um teste exige que lista e arquivo concordem.
- **Mapeamentos:** a seção `mappings` tem uma chave por fonte
  (`codeforces`, `cses`, `atcoder`). Cada tag externa leva a uma lista de
  ids de qualquer nível ou dimensão:
  - lista vazia quer dizer "tag conhecida e sem informação de assunto";
  - uma tag ausente do mapa é "não mapeada" e vai para o relatório e para
    o classificador (T08);
  - o papel e a confiança dos rótulos vindos de tags ficam com quem
    importa (T04).
- **AtCoder:** o AtCoder Problems não expõe tags de tópico na API, só
  dificuldade e o tipo do contest. A seção `atcoder` começa vazia. A T04
  avalia fontes comunitárias, e sem uma fonte confiável os problemas do
  AtCoder vão para o classificador.
- **Dependência nova:** `yaml` (eemeli/yaml), para ler YAML 1.2. Ela não
  tem dependências e traz os tipos TypeScript. O conteúdo lido é validado
  por um schema zod e depois pelas regras de integridade em
  `src/taxonomy/`.

## Alternatives considered

- **JSON** — dispensa dependência, mas não tem comentários, e a hierarquia
  aninhada fica ilegível.
- **Lista plana com `parent`** — facilita mover nós sem reindentar, mas
  esconde a árvore na revisão. A forma aninhada mostra a árvore, e o
  validador a achata.
- **Ids hierárquicos** (`graphs.shortest-paths.dijkstra`) — legíveis, mas
  mentem quando o nó muda de lugar, e mudar o id quebraria os rótulos.
- **Usar as tags do Codeforces como taxonomia** — rasas demais, que é o
  problema de partida.

## Consequences

- Rótulos no banco guardam só o id (texto), sem chave estrangeira para a
  taxonomia: a integridade é garantida pelo código e pela lista de ids.
- Crescer a taxonomia é editar o YAML, registrar os ids novos na lista e
  subir `version`.
- Uma tag nova do Codeforces aparece como "não mapeada" até alguém
  mapeá-la.

## Rollback plan

Trocar o formato (por exemplo, para JSON) é converter o arquivo e o
leitor em `src/taxonomy/`. Ids e rótulos continuam valendo.
