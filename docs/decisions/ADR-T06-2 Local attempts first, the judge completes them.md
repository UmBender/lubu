---
id: ADR-T06-2
title: Local attempts first, the judge completes them
status: accepted
kind: decision
date: 2026-12-03
task: T06
builds_on: [ADR-T04-2, ADR-T05-1, ADR-T06-1]
amends: [ADR-T04-2]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T06-2 Local attempts first, the judge completes them

## Context

O ADR-T04-2 cria uma tentativa por submissão da API. Com a captura local
([[ADR-T06-1 Local capture of attempts and contests]]), a mesma submissão
existiria duas vezes. O dono aceitou, em 2026-11-26, a ideia C1 de
[[Captura local das tentativas]] e as decisões 1, 2 e 6.

## Decision

Vale para o CF, o AtCoder e o gempro. Para cada submissão da API:

1. **Mesmo `external_id`:** uma tentativa local (`submit` ou `commit`) com
   o id da submissão é completada, mesmo que o problema dela seja outro (o
   sync avisa).
2. **Candidato único:** senão, uma tentativa local do mesmo problema, sem
   `external_id`, a no máximo 10 minutos e com veredicto compatível. Os
   de veredicto igual vêm antes. Compatível: os dois AC, os dois falhas,
   ou um deles `UNKNOWN`. Só vincula quando há um candidato só; cada
   vínculo tira a tentativa dos outros, e o mais próximo no tempo é
   decidido primeiro.
3. **Senão,** cria a tentativa da API como antes. Se a submissão é de
   depois do `capture_since`, ela fica marcada como não capturada
   (`uncaptured = 1`).

**Completar** grava `external_id`, `verified_at` e o veredicto do judge
(decisão 2: o meu fica em `claimed_verdict`; um `UNKNOWN` do judge não
substitui o meu), e preenche só o que está vazio: teste que falhou, tempo,
memória, mensagem, linguagem e participação. Nunca apaga o que eu escrevi.

Uma tentativa **não capturada** continua disponível: se depois aparece a
tentativa local dela (pelas regras 1 ou 2), a local é completada e a da
API é apagada. O histórico anterior ao `capture_since` não muda.

**Participações:** a do judge reusa a do `lubu contest start` do mesmo
contest e modo cujo começo cai entre 1 h antes e o fim do contest do
judge, sem mudar o começo que eu gravei.

**Provisórios resolvidos:** uma tentativa de `submit` nunca é apagada como
duplicata; só as derivadas do comp (`comp`, `commit`) são, quando o
problema real já tem o mesmo código em `comp`, `commit` ou num AC de
`submit`.

Sincronizar duas vezes não duplica, não desvincula e não muda nada.

## Escolhas sem o dono

Para o dono revisar:

- UNATTENDED CHOICE: uma tentativa de `commit` (data só com o dia) é
  candidata a um AC do judge do mesmo problema e do mesmo dia local,
  quando nenhuma com horário serve. Sem isso, todo `lubu commit` viraria
  um AC duplicado no sync.
- UNATTENDED CHOICE: a tentativa não capturada pode ser fundida depois com
  a local (acima).
- **A confirmar:** pela regra "só candidato único" da C1, duas falhas do
  mesmo problema a menos de 10 minutos uma da outra ficam ambíguas: nada é
  vinculado, o sync avisa e as do judge entram como não capturadas. O
  `--submission` no `lubu submit` evita isso. Recomendação para o dono:
  quando o número de candidatos e de submissões é igual, parear em ordem
  de tempo.

## Alternatives considered

- **Parear em ordem de tempo já agora** — contraria a regra aceita na C1;
  fica como recomendação.
- **Não criar a tentativa ambígua** — contraria o passo 3 e esconde a
  submissão.

## Consequences

- A tentativa local guarda o que eu escrevi e ganha o que a API sabe.
- `lubu log` mostra o vínculo (id da submissão) e a divergência de
  veredicto; o debrief (T12) pode perguntar pelas não capturadas.

## Rollback plan

Reverter o vínculo no `sync judges`; `claimed_verdict` diz o que eu tinha
registrado antes do veredicto do judge.
