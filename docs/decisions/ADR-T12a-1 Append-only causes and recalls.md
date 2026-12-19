---
id: ADR-T12a-1
title: Append-only causes and recalls
status: accepted
kind: decision
date: 2026-12-16
task: T12a
builds_on: [ADR-T03-1, ADR-T03-2, ADR-T03-3, ADR-T19a-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T12a-1 Append-only causes and recalls

## Context

O debrief (T12) guarda duas coisas que só eu sei: a causa de uma falha (e o
que a consertou) e se eu ainda lembro a ideia de um problema na releitura. A
causa às vezes é uma armadilha da taxonomia, às vezes não ("li errado", "a
ideia estava errada", "não sei"), e o dono decidiu que a taxonomia não muda e
que os agentes nunca veem esses códigos. O banco apaga tentativas duplicadas,
resolve provisórios e limpa provisórios órfãos, com chaves estrangeiras
ligadas e sem `CASCADE` (ADR-T19a-1).

## Decision

- Migração `0007-review`, só com tabelas novas:
  - `attempt_cause`: `attempt_id`, `role` (`failure` ou `fix`), `node_id`
    **ou** `code`, `note`, `created_at`. Um `CHECK` exige exatamente um dos
    dois; `node_id` começa com `pit-`; `code` é `misread`, `wrong-idea`,
    `implementation` ou `unknown`.
  - `problem_recall`: `problem_id`, `plan_item_id` opcional, `result`
    (`remembered` ou `forgot`), `note`, `created_at`.
- **Uma causa por linha.** A mesma lista de valores serve aos dois papéis.
- **Append-only.** Corrigir é gravar outra linha. Vale a mais nova por
  tentativa e papel: maior `created_at`, depois maior `id`. Das releituras
  valem todas, em ordem de `created_at` e `id`.
- **Validação antes do banco** em `src/review/causes.ts` (`parseCause`): um
  dos códigos, ou um nó que existe, é da dimensão `pitfall` e não está
  obsoleto. Um nó obsoleto é recusado com o nome do substituto, como no
  classificador.
- **Mover, nunca apagar:** a tentativa substituída entrega as causas à que
  fica (entrada em `ATTEMPT_REFERENCES`), e o provisório resolvido entrega as
  releituras ao problema real. Se as duas tentativas têm causa, as linhas se
  juntam e vale a mais nova.
- Uma releitura é uma referência: o `import comp` não apaga um provisório que
  tem uma.

## Alternatives considered

- **Causas extras como nós da taxonomia** — recusado pelo dono: mudaria o
  que os agentes veem.
- **Uma coluna só, com nó ou código no mesmo texto** — o banco não saberia
  separar os dois, e um id novo da taxonomia poderia colidir com um código.
- **`UNIQUE (attempt_id, role)` e atualizar a linha** — perde o histórico e
  cria um choque ao fundir duas tentativas.
- **Reusar `evaluation` ou `problem_label`** — a primeira exige uma execução
  de agente, e a segunda é do problema, não da tentativa.

## Consequences

- Fundir tentativas com causas nunca falha nem perde uma resposta.
- Quem lê usa `currentCauses` e `listRecalls`; nenhum outro módulo repete a
  regra da linha mais nova.
- Um banco migrado para `0007` não abre num checkout sem essa migração.

## Rollback plan

`revert(T12a)` mais a descida da `0007`, que apaga as duas tabelas e as
respostas gravadas nelas. Nenhuma tabela existente muda.
