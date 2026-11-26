---
title: Taxonomia
task: "[[T03 Taxonomia e modelo de dados]]"
adrs: [ADR-T03-1]
tags: [architecture, taxonomy]
---

# Taxonomia

A taxonomia vive em `data/taxonomy.yaml`; decisões em
[[ADR-T03-1 Topic taxonomy in a versioned YAML file]]. Para ver a árvore
sem abrir o YAML: `lubu taxonomy` (ou `--dimension idea|pitfall`).

## Três dimensões

Um problema recebe rótulos das três, cada um com papel (`primary` ou
`secondary`) e confiança:

| Dimensão | Seção | Pergunta que responde | Exemplo |
|---|---|---|---|
| Assunto | `subjects` | *o que* a solução usa | Grafos → Caminhos mínimos → Dijkstra → 0-1 BFS |
| Ideia | `ideas` | *como* enxergar o problema | argumento de troca, fixar uma ponta, pensar ao contrário |
| Armadilha | `pitfalls` | *onde* a implementação costuma errar | overflow, multitest sem limpar, precisão |

Exemplo: "contar subarrays com soma k" seria rotulado assim:
- assunto `prefix-sums` (primary) e `hash-map` (secondary);
- ideia `idea-prefix-difference` (primary) e `idea-fix-one-end`
  (secondary);
- armadilha `pit-overflow` (secondary).

## Vários rótulos por problema

Um problema pode ter vários rótulos em cada dimensão. As regras estão no
[[ADR-T03-3 Several labels per problem]]:

- rotula-se o nó mais específico, e os ancestrais contam implicitamente;
- cada fonte grava até 3 primárias por dimensão; as secundárias são livres;
- tags de judge entram sempre como secundárias;
- quando as fontes discordam, vale `manual` > `agent` > `judge-tag`.

## Tamanho (versão 1)

249 nós: 205 assuntos, 24 ideias e 20 armadilhas. Os assuntos se dividem
assim:

| Área | Tópicos | Técnicas | Variações | Nós |
|---|---:|---:|---:|---:|
| Fundamentos (`basics`) | 8 | 15 | 4 | 28 |
| Gulosos (`greedy`) | 2 | 5 | 0 | 8 |
| Programação dinâmica (`dp`) | 9 | 17 | 3 | 30 |
| Grafos (`graphs`) | 8 | 13 | 8 | 30 |
| Árvores (`trees`) | 3 | 7 | 2 | 13 |
| Estruturas de dados (`data-structures`) | 5 | 13 | 7 | 26 |
| Strings (`strings`) | 4 | 7 | 1 | 13 |
| Matemática (`math`) | 6 | 17 | 11 | 35 |
| Geometria (`geometry`) | 4 | 5 | 3 | 13 |
| Técnicas gerais (`general-techniques`) | 4 | 4 | 0 | 9 |

Um tópico pode não ter filhos quando ele mesmo já é específico (DP em
dígitos, Caminhos eulerianos, Construtivos). Uma técnica que só existia
como cópia do tópico foi removida: em "DP em intervalos", os filhos são
as técnicas "Fusão de intervalos" e "Remoção em intervalos".

## Hierarquia dos assuntos

O nível vem da profundidade em `children`:

1. **Área**: grandes blocos (Grafos, Programação dinâmica, Strings…).
2. **Tópico**: um assunto que se estuda junto (Caminhos mínimos, DP em
   intervalos, DP com bitmask).
3. **Técnica**: um algoritmo ou método concreto (Dijkstra, SOS DP,
   rerooting, convex hull trick).
4. **Variação**: um caso particular ou uma extensão da técnica (0-1 BFS
   sob Dijkstra, árvore Li Chao sob convex hull trick).

Um rótulo pode ficar em qualquer nível: na dúvida, use o nível mais
específico de que você tem certeza.

## Regras dos ids

- kebab-case ASCII e únicos em todas as dimensões; as ideias começam com
  `idea-` e as armadilhas com `pit-`.
- **Um id nunca muda nem some.** Mover um nó na árvore mantém o id. Um nó
  que perde o sentido ganha `deprecated: true` e `replaced_by: <id>`.
- Todo id publicado entra em `data/taxonomy-ids.txt` (append-only), e os
  testes conferem a lista contra o YAML.

## Como crescer a taxonomia

1. Adicione o nó no lugar certo do YAML, com `name` e `description` (até
   200 caracteres, em português).
2. Acrescente o id ao fim de `data/taxonomy-ids.txt`.
3. Suba `version` no topo do YAML.
4. Se uma tag externa passou a ter um nó melhor, atualize `mappings`.
5. `pnpm check`.

## Mapeamentos

`mappings.<fonte>.<tag>` dá a lista de nós que a tag sugere:

- **Codeforces:** as 37 tags (`dp`, `graphs`, `two pointers`…).
- **CSES:** as 18 categorias do problem set.
- **AtCoder:** vazio. O AtCoder Problems não expõe tags de tópico (ver o
  ADR).

Lista vazia quer dizer "tag conhecida, sem informação de assunto" (por
exemplo `*special` e "Additional Problems"). Uma tag que não está no mapa
aparece como "não mapeada".
