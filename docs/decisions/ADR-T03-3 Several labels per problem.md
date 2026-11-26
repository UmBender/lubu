---
id: ADR-T03-3
title: Several labels per problem
status: accepted
kind: decision
date: 2026-11-26
task: T03
builds_on: [ADR-T03-1, ADR-T03-2]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T03-3 Several labels per problem

## Context

Um problema quase nunca é de um tópico só: "busca binária na resposta +
BFS de várias fontes" usa duas técnicas, uma ideia e tem uma armadilha
típica. A tabela `problem_label` (ADR-T03-2) já aceita quantos rótulos
forem precisos, cada um com papel (`primary` ou `secondary`), confiança e
fonte (`judge-tag`, `agent`, `manual`). Faltava decidir como esses
rótulos são *usados*:

- quantas primárias fazem sentido;
- qual fonte vale quando duas discordam;
- como um resultado (AC, WA, TLE…) vira evidência para o modelo de
  habilidade.

Sem essas regras, o importador (T04), o classificador (T08) e o modelo de
habilidade (T09) decidiriam cada um à sua maneira.

## Decision

### Escrita dos rótulos

- **Nó mais específico, ancestrais implícitos.** Rotula-se o nó mais
  específico de que se tem certeza. Ex.: `multi-source-bfs` conta para
  `bfs`, `graph-traversal` e `graphs`, sem gravar o caminho.
- **Até 3 primárias por dimensão, por fonte.** Cada fonte grava no máximo
  três rótulos `primary` por dimensão (assunto, ideia, armadilha) para um
  problema. As secundárias não têm limite.
- **Tags de judge são sempre secundárias.** Rótulos com fonte `judge-tag`
  têm papel `secondary`, porque as tags são rasas ("graphs" não diz qual
  técnica).
- **Sem ancestral e descendente juntos como primários.** Dentro de uma
  fonte, um nó primário não pode ser ancestral de outro primário da mesma
  dimensão; fica só o mais específico.

### Conjunto efetivo de rótulos

Várias fontes convivem no banco, e ninguém apaga o rótulo de outra fonte.
O conjunto **efetivo** de um problema, que é o que o modelo de habilidade
e o plano usam, é calculado assim:

1. Precedência das fontes: `manual` > `agent` > `judge-tag`.
2. **Primárias:** em cada dimensão, valem as primárias da fonte de maior
   precedência que tem alguma primária nessa dimensão. As primárias das
   fontes menores nessa dimensão passam a contar como secundárias. Assim o
   conjunto efetivo também tem no máximo 3 primárias por dimensão.
3. **Mesmo nó em várias fontes:** vale o rótulo da fonte de maior
   precedência (papel e confiança dela).
4. **Agente:** entre várias execuções, vale a mais recente com status
   `ok`, para o mesmo `prompt_id`.

### Crédito no modelo de habilidade

As regras são estruturais; os números são o ponto de partida e a T09 pode
ajustá-los com um ADR próprio.

- **Peso de um rótulo efetivo:** confiança × 1 se primário, ou
  confiança × 0,3 se secundário.
- **AC:** cada nó rotulado recebe evidência positiva com o seu peso.
- **Falha (WA, TLE, MLE, RE):**
  - se uma avaliação (T07) aponta os nós em que o erro aconteceu, a
    evidência negativa vai para eles;
  - senão, ela é dividida entre as primárias, proporcional à confiança, e
    as secundárias não recebem nada;
  - **armadilhas** só recebem evidência negativa quando a avaliação aponta
    a armadilha. Um WA sozinho não diz que foi overflow.
- **Ancestrais:** um nó agrega a evidência dos descendentes; quanto ela
  vale em cada nível fica com a T09.

### Fora desta decisão

Não há como **negar** um rótulo (por exemplo, "a tag `greedy` do
Codeforces está errada aqui"). Se fizer falta, isso entra como um papel
`rejected`, por migração nova e ADR que emenda este.

## Alternatives considered

- **Uma primária só por problema** — força uma escolha artificial em
  problemas que combinam técnicas, e o crédito de um AC iria todo para um
  tópico só.
- **Primárias ilimitadas** — rótulos de agente tendem a inflar, e o
  crédito se dilui em tópicos periféricos.
- **Unir todas as fontes sem precedência** — a tag rasa do judge pesaria
  igual a uma correção manual.
- **Gravar os ancestrais junto** — duplica dados e deixa rótulos
  inconsistentes quando um nó muda de lugar na árvore.

## Consequences

- As regras de escrita são aplicadas por quem grava rótulos: a T04 (tags
  dos judges), a T08 (classificador) e o `lubu fix` manual. Cada uma
  testa as suas. O banco continua aceitando qualquer combinação, e o
  conjunto efetivo é calculado no código, testado na task que o criar
  (T08 ou T09).
- Uma correção manual nunca precisa apagar nada: ela vence pela
  precedência.
- Mudar os pesos é decisão da T09. Mudar a precedência ou o limite de
  primárias exige um ADR novo.

## Rollback plan

As regras vivem no código que grava rótulos e no cálculo do conjunto
efetivo. Trocá-las não exige migração, só um ADR novo e o recálculo das
estimativas.
