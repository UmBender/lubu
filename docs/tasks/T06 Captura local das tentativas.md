---
id: T06
title: Captura local das tentativas
status: ready
wave: 0
branch: task/T06-local-capture
depends_on: [T02, T03, T04]
adrs: [ADR-0002, ADR-0003, ADR-T03-2, ADR-T04-2]
feature:
tutorial:
tags: [task]
---

# T06 Captura local das tentativas

## Goal

Dá para registrar, sem rede e em um comando curto, qualquer submissão
(inclusive WA, TLE, MLE, RE e CE) com o código usado, e o contest que
estou fazendo, em qualquer site. Depois o `lubu sync judges` completa o
que a API souber, sem duplicar.

## Prioridade (dono, 2026-12-03)

Por causa da graduação há pouco tempo para o lubu, mas ainda saem
contests e questões. As ferramentas de guardar vêm primeiro: submissões
erradas, o contest feito e os commits padronizados ([[T11 Commiter do comp]]).
Análise, plano, propostas e construção de material ficam para depois.

## Já decidido

Em [[Captura local das tentativas]] (2026-11-26): C1, C2, C3 e C6 na
T06; C4 e C5 numa T12 depois; a captura local é a fonte da verdade a
partir de `capture_since`; o veredicto do judge vence o meu; só guardo
caso de teste que seja meu, e a descrição dele.

## Corte proposto

Primeira entrega, a menor que já serve em contest:

1. `lubu submit <arquivo> <veredicto>`: grava a tentativa e o código no
   armazém por hash; problema por flag ou inferido da pasta (C6).
2. `lubu contest start <contest> [--virtual]` e `lubu contest stop`:
   grava a participação e liga as tentativas a ela.
3. `lubu log`: mostra as tentativas recentes.
4. Reconciliação no `sync judges` (C1), com ADR que emende o ADR-T04-2.

Segunda entrega: sessões fora de contest (resto do C2) e os campos
opcionais do C3.

Os ACs são fechados no passo de spec.

## Perguntas para o dono

1. **Ordem.** Recomendo fazer antes a fatia sem banco da T11 (AC-1 a
   AC-5, `lubu commit`): é pequena, já prevista na nota dela, e resolve o
   uso do `~/comp` agora. Depois a T06, e então os AC-6 e AC-7 da T11.
   Isso pede tirar a T06 do `depends_on` da T11 para essa fatia.
2. **Corte.** A primeira entrega acima basta, ou o contest pode esperar?
3. **Contests fora do CF.** Quais sites precisam funcionar já (gempro,
   AtCoder, CodeChef, vjudge, presencial)?

## Out of scope

- Causa da falha e debrief (T12), causa sugerida por agente (C7) e
  `lubu run` (C8).

## Files owned

- A definir no spec.

## Subtasks (one commit each)

- [ ] spec — `docs(T06): …`
- [ ] tests — `test(T06): …`
- [ ] models — `feat(T06): …`
- [ ] behaviour — `feat(T06): …`
- [ ] quality — `chore(T06): …`
- [ ] docs — `docs(T06): …`

## Notas para o batch

- **Tamanho:** M.
- **Bloquear se:** as perguntas acima estiverem sem resposta.
- **Fatia menor aceitável:** `lubu submit` e `lubu log`.

## Log

- 2026-12-03 — Rascunho criado quando o dono mudou a prioridade. Nenhum
  código.
