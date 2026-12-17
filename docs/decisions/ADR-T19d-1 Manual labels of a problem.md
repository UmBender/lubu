---
id: ADR-T19d-1
title: Manual labels of a problem
status: accepted
kind: decision
date: 2026-12-16
task: T19d
builds_on: [ADR-T03-3, ADR-T19c-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T19d-1 Manual labels of a problem

## Context

O ADR-T03-3 diz que a fonte `manual` vence `agent` e `judge-tag` no
conjunto efetivo e que "uma correção manual nunca precisa apagar nada", mas
nada grava rótulos `manual` ainda. `lubu fix label` é esse caminho. Falta
decidir o que o comando declara, quem valida e o que ele mostra.

## Decision

- **O comando declara o conjunto manual inteiro.** `lubu fix label <problema>
  <nó...> [--secondary <nó...>]` grava os nós posicionais como `primary` e
  os de `--secondary` como `secondary`, e **substitui** os rótulos manuais
  anteriores do problema. Os rótulos de `agent` e de `judge-tag` nunca são
  lidos para decidir nem alterados. Confiança `1`, `source_detail` e
  `agent_run_id` nulos, `taxonomy_version` da taxonomia carregada.
- **Só a diferença é escrita.** O comando apaga os manuais que saíram do
  conjunto (ou mudaram de papel) e insere os que faltam, numa transação.
  Aplicar o mesmo conjunto duas vezes não muda nenhuma linha (nem o
  `created_at`).
- **Validação antes de gravar, em `src/store/manual-labels.ts`,** por um
  `Taxonomy` passado de fora (o módulo só importa o tipo). As regras são as
  do ADR-T03-3, aplicadas a esta única fonte:
  - o nó existe na taxonomia, em qualquer dimensão (a dimensão vem do nó);
  - até 3 primárias por dimensão;
  - sem ancestral e descendente juntos como primários na mesma dimensão
    (secundárias não têm essa regra);
  - sem nó repetido, nem entre primárias e secundárias (o índice
    `problem_label_unique` só admite uma linha manual por nó).
  - **Nó obsoleto é recusado** com a dica do `replaced_by`, como o
    classificador faz (`validateLabelling`). _Escolha sem o dono (batch):_ o
    escopo não diz nada sobre obsoletos; recusar é o que o validador do
    classificador já faz e evita rótulo manual em id que a taxonomia
    aposentou.
  - Todas as razões saem juntas, uma por linha, cada uma com o nó. Se há
    alguma, nada é gravado.
- **`--clear` apaga só os manuais** e não combina com nós. Sem nós e sem
  `--clear` (e sem `--secondary`), o comando só lê e imprime os rótulos do
  problema por fonte (`manual`, `agent`, `judge-tag`).
- **Saída ao gravar:** os rótulos manuais antes e depois, um por linha
  (`primary <nó>`/`secondary <nó>`), e a contagem de linhas.
- **O problema:** o id passa por `followAlias` (como o `fix resolve`); se
  a linha não existe em `problem`, o comando falha sem gravar. Um `local:`
  é aceito: o rótulo manual é do problema, e a resolução (T19a) o move.
- **Sem `rejected`:** negar rótulo fica fora (ADR-T03-3).

## Alternatives considered

- **Acrescentar em vez de substituir** — a pessoa teria de apagar rótulos
  errados um a um, e não há como remover um rótulo manual sozinho.
- **Apagar todos os manuais e reinserir** — muda o `created_at` e os ids sem
  motivo, e o comando deixaria de ser idempotente nas linhas.
- **Aceitar nó obsoleto** — a taxonomia diz para usar o substituto.

## Consequences

- O conjunto efetivo (T08/T09) passa a ver rótulos `manual` por cima dos de
  agente, sem mudança de cálculo.
- Não há desfazer além de `--clear` ou de declarar o conjunto de novo.
- O `lubu classify` (rodar de novo) não apaga rótulos manuais: só grava
  `agent`.

## Rollback plan

Remover o subcomando e `manual-labels.ts` com um commit `revert(T19d)`. As
linhas `manual` de `problem_label` são dados válidos e ficam.
