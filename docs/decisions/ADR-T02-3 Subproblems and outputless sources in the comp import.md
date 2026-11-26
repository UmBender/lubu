---
id: ADR-T02-3
title: Subproblems and outputless sources in the comp import
status: accepted
kind: decision
date: 2026-11-26
task: T02
builds_on: [ADR-T01-1]
amends: [ADR-T01-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T02-3 Subproblems and outputless sources in the comp import

## Context

O [[ADR-T01-1 Scope of the comp import]] exclui os arquivos auxiliares,
citando `c2.cpp`, e os arquivos "só com o template". Ao desenhar o
importador apareceram dois problemas:

- `c1.cpp`, `c2.cpp`, `d1.cpp`, `d2.cpp`, `c1/` e `c2/` (9 arquivos nos
  contests 74, 112, 127, 135 e 149) parecem as versões easy/hard do
  Codeforces (C1 e C2), que são problemas separados. O contest 127 só tem
  `c1.cpp`.
- "Só o template" não tem definição objetiva. A regra testável é "a
  fonte não escreve nada na saída". Ela pega os cerca de 12 templates
  puros e mais cerca de 20 tentativas com lógica e sem saída (por exemplo
  `questions/final_countdown/main.cpp`, 128 linhas sem `cout`).

## Decision

O dono escolheu, em 2026-11-26:

- **`<letra><dígito>` é subproblema.** O nome `c1.cpp` (ou a pasta `c1/`)
  dá a letra `C1`. Continuam auxiliares os nomes que não são letra (por
  exemplo `b_easy`, `b_hard`, `d-ez`, `c_ref`, `oldmain`); um override
  reinclui o que for problema de verdade.
- **Sem saída fica de fora.** Uma fonte sem nenhuma escrita na saída
  (`cout <<`, `printf`, `puts`, `putchar`, `fwrite`, `print`, `println`,
  `System.out`, `sys.stdout`), com os comentários ignorados, não pode ter
  sido AC. Ela sai com o motivo `no-output`, e um override pode
  reincluí-la.

## Alternatives considered

- **Manter `c1`/`c2` como auxiliares** — perde problemas resolvidos (o
  contest 127 ficaria sem o C).
- **Importar as tentativas sem saída como `UNKNOWN`** — exigiria separar
  "template puro" de "lógica sem saída" por outra heurística, e o
  veredicto desconhecido não ajuda o modelo de habilidade.

## Consequences

- Entram até 9 soluções que o ADR-T01-1 excluía; algumas podem ser
  versões alternativas (`c.cpp` e `c2.cpp` no mesmo contest), e a
  consulta da T04 aponta as que não existem.
- Saem cerca de 30 fontes principais em vez de 12.

## Rollback plan

As duas regras ficam no classificador de layout e no detector de saída
(`src/ingest/`). Voltar atrás é um ADR novo e a reimportação.
