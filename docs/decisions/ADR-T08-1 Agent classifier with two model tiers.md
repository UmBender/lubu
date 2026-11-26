---
id: ADR-T08-1
title: Agent classifier with two model tiers
status: accepted
kind: decision
date: 2026-11-26
task: T08
builds_on: [ADR-0002, ADR-0003, ADR-T03-1, ADR-T03-3]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T08-1 Agent classifier with two model tiers

## Context

Nenhum problema do banco tem rótulo primário: as tags de judge são sempre
secundárias (ADR-T03-3), e AtCoder, gempro e os provisórios não têm tag
nenhuma. Sem primárias, o modelo de habilidade (T09) não sabe a que
tópico atribuir um AC ou um WA. São cerca de 1 364 problemas; 1 092 têm
uma solução AC com código do dono, e 272 só têm o enunciado.

## Decision

- **Um classificador por agente**, `agy -p`, chamado pelo runner comum de
  `src/agents/` (ADR-0002), que esta task cria. O runner usa
  `--json-schema` com o schema zod convertido e valida a resposta de
  novo do lado do lubu.
- **Só classificação**, nas dimensões assunto e ideia: até 3 primárias e
  secundárias livres por dimensão, cada uma com confiança. Gravadas como
  `problem_label` com `source = 'agent'` e o `agent_run` que as gerou.
- **Validação contra a taxonomia** além do formato (nó existente, ativo e
  da dimensão certa; limites de primárias; sem ancestral e descendente
  como primários). Saída inválida é rejeitada e registrada, nunca
  consertada.
- **Entrada:** com AC e código, o código mais recente (até 24 KB) e as
  tags como pista; sem isso, o enunciado lido na hora, que fica só em
  memória: não vai ao banco, ao cache HTTP nem aos logs (ADR-0003).
- **Dois níveis de modelo**, configuráveis em `config.yaml`:
  - **simples** para os problemas com AC e código;
  - **forte** para os sem código de AC e como escalada quando o simples
    erra o formato duas vezes ou dá menos de 0,6 de confiança na melhor
    primária de assunto.
  Os modelos padrão saíram do piloto registrado no *Log* da T08
  (2026-11-26): **simples `gemini-4-neon-low`** (30/30 saídas válidas de
  primeira) e **forte `gemini-4-neon-high`** (10/10 válidas, 82% de
  concordância com as tags dos judges).
- **Lotes.** O `agy -p` gasta cerca de 10 700 tokens de entrada fixos por
  chamada, mais a lista da taxonomia. Uma chamada classifica até 10
  problemas no modelo simples e até 4 no forte; cada item é validado,
  gravado e escalado sozinho. `agent_run` é a chamada; `agent_run_item`
  (migração `0003`) liga cada problema à chamada, com o hash da entrada
  do problema e o status do item.
- **Cache** por item: um problema com item `ok` para o mesmo
  `(prompt_id, prompt_version, hash da entrada)` não volta ao agente;
  `--force` ou uma versão nova do prompt refazem. Os rótulos de agente
  do mesmo prompt são substituídos pelos da classificação mais recente;
  o histórico fica em `agent_run`.
- **Fila sequencial e retomável:** cada problema é gravado na sua própria
  transação; um limite de uso para a fila, e a próxima execução continua
  pelos que faltam.

## Alternatives considered

- **Um modelo só, forte, para tudo** — mais caro em cerca de 1 100
  problemas em que o código já mostra a técnica.
- **Uma chamada por problema** — mais simples de validar, mas paga o
  custo fixo do agente 1 364 vezes.
- **Classificar junto com a revisão da solução** — economiza entrada, mas
  o dono preferiu só a classificação agora; a avaliação de tentativas fica
  na T07, quando houver código das falhas.
- **Guardar o enunciado para não buscar de novo** — fere o ADR-0003.

## Consequences

- Todo problema com código ou enunciado ganha primárias; o modelo de
  habilidade pode começar.
- Os rótulos de agente mudam quando o prompt ou o modelo mudam; o
  histórico fica em `agent_run`, e vale a execução `ok` mais recente
  (ADR-T03-3).
- A T07 reaproveita o runner.

## Rollback plan

Apagar os `problem_label` com `source = 'agent'` e os `agent_run` com
`prompt_id = 'classify-problem'`, e reverter os commits da T08.
