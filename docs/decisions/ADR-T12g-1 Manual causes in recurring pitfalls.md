---
id: ADR-T12g-1
title: Manual causes in recurring pitfalls
status: accepted
kind: decision
date: 2026-12-19
task: T12g
builds_on: [ADR-T03-3, ADR-T12a-1]
amends: [ADR-T07e-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T12g-1 Manual causes in recurring pitfalls

## Context

O ADR-T07e-1 conta as armadilhas recorrentes só a partir das avaliações do
`lubu eval`. O ADR-T12a-1 passou a guardar em `attempt_cause` a causa que eu
mesmo aponto para uma falha. O dono quer que as duas fontes contem em
`lubu skills --dimension pitfall` e no rodapé do `lubu plan`, e o ADR-T03-3
já diz que o manual vence o agente.

## Decision

- Vale **uma fonte por tentativa**, a mais forte. A causa `failure` atual
  (`currentCauses`, ADR-T12a-1) decide:
  - nó `pit-*`: a tentativa conta só esse nó, uma vez, e as armadilhas da
    avaliação saem;
  - `misread`, `wrong-idea` ou `implementation`: não foi armadilha; a
    tentativa não conta nada, e a avaliação não volta;
  - `unknown`: vale a avaliação, como se não houvesse causa.
- Linhas `fix` não contam.
- Uma tentativa com causa conta mesmo sem avaliação.
- A data e o peso continuam os da **tentativa**, como no ADR-T07e-1; a data
  em que registrei a causa não entra.
- Um nó fora da taxonomia é ignorado no placar. A causa que o aponta
  continua sendo a resposta manual: ela ainda substitui a avaliação. Um nó
  obsoleto continua na taxonomia e conta sob o próprio id, como nas
  avaliações.
- A lista mostra as duas origens (`3 attempts: 1 manual, 2 eval`) em todas
  as linhas quando alguma armadilha dela veio de causa manual. Sem isso, a
  saída é idêntica byte a byte à do ADR-T07e-1.
- A lista vazia manda rodar o `lubu eval` ou registrar causas com o
  `lubu review`.
- Segue sem estado novo, sem migração e sem efeito sobre `subject` e `idea`.
  O `--min-evidence`, o limite do rodapé e os itens do plano não mudam: o
  rodapé só muda pelo que o `computePitfalls` devolve.

## Alternatives considered

- **Somar causa e avaliação** — a mesma falha contaria por duas fontes, e o
  agente desfaria a minha correção.
- **Deixar `misread` e afins caírem na avaliação** — ignoraria que eu disse
  que o erro não foi aquela armadilha.
- **Ignorar a causa cujo nó saiu da taxonomia** — faria voltar a avaliação
  que eu já tinha substituído. O caso é só defensivo: os ids publicados não
  somem (`data/taxonomy-ids.txt`).
- **Mostrar sempre as duas origens** — mudaria a saída de quem não registrou
  nenhuma causa sem informar nada.

## Consequences

- Uma causa corrige uma avaliação errada sem rodar o agente de novo.
- O "N evaluated attempts" do cabeçalho conta só as tentativas com
  avaliação lida; as que só têm causa aparecem nas linhas.

## Rollback plan

`revert(T12g)`: `computePitfalls` volta a ler só `evaluation`. Nenhum dado
ou migração a desfazer.
