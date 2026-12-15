---
id: ADR-T07e-1
title: Recurring pitfalls from evaluations
status: accepted
kind: decision
date: 2026-12-15
task: T07e
builds_on: [ADR-T09-1, ADR-T07a-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T07e-1 Recurring pitfalls from evaluations

## Context

`lubu eval` (ADR-T07a-1) grava em `evaluation` os `pitfalls` (nós `pit-*` da
taxonomia, com evidência) de cada tentativa avaliada. O ADR-T09-1 deixou
a dimensão `pitfall` fora do modelo de habilidade, porque não existe um
"problema com dificuldade" para uma armadilha: ela não tem escala de
rating. Falta usar esse dado para mostrar quais armadilhas se repetem.

## Decision

- Armadilhas são uma **frequência ponderada pela recência**, calculada na
  hora (função pura sobre as linhas do banco). Nada vai para
  `skill_estimate`, e nada se mistura com a escala de rating de
  `subject`/`idea`. Não há migração.
- Fonte: linhas de `evaluation` com `schema_id = 'attempt-eval'`. Só a
  avaliação **mais nova** de cada tentativa conta (maior `created_at`, depois
  maior `id`), então repetir ou forçar um `lubu eval` não infla a contagem.
  Qualquer `schema_version` serve se `pitfalls[].node_id` ler; a linha que
  não lê é ignorada e contada como `skipped`.
- Cada tentativa conta **no máximo uma vez por armadilha**. Ids fora da
  taxonomia ou que não são da dimensão `pitfall` são ignorados.
- Peso de uma ocorrência = `recencyWeight(data da tentativa)`, com a meia-vida
  de 182,5 dias e o fator 0,5 para tentativa sem data de `params.ts`; é a data
  da **tentativa**, não da avaliação. Todos os veredictos contam.
- Resultado por nó: contagem bruta (`count`), pontuação (soma dos pesos) e a
  última data (`lastAt`, `null` se nenhuma tiver data). Ordem: pontuação
  decrescente, depois id.
- `lubu skills --dimension pitfall` imprime só essa lista (sem a linha de
  rating global, sem snapshot, sem escrever no banco). `--min-evidence`
  filtra pela contagem bruta. Sem dados, diz para rodar `lubu eval`.
- `lubu plan` acrescenta, em todas as saídas que listam itens (pendentes,
  `--new` e `--dry-run`), uma linha final `recurring pitfalls: …` com no
  máximo 3 armadilhas de contagem bruta ≥ 2. Seleção, ordem, motivos e
  `generator_version` não mudam, e sem armadilhas recorrentes a saída é
  idêntica byte a byte à de antes.

## Alternatives considered

- **Gravar em `skill_estimate`** — mistura uma frequência com uma escala de
  rating e exigiria migração; o dono decidiu contra.
- **Contar todas as avaliações da tentativa** — `--force` inflaria a
  contagem.
- **Usar a data da avaliação** — mede quando rodei o `lubu eval`, não
  quando errei.

## Consequences

- Dado derivado e barato, sem estado novo; apagar uma avaliação o corrige.
- Uma armadilha só aparece depois de avaliações; o plano não muda de
  seleção por causa dela (só avisa).

## Rollback plan

Remover `src/skills/pitfalls.ts`, a opção `pitfall` do `lubu skills` e o
rodapé do `lubu plan`; nenhum dado ou migração a desfazer.
