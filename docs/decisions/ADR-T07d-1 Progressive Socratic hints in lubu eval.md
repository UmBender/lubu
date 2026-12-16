---
id: ADR-T07d-1
title: Progressive Socratic hints in lubu eval
status: accepted
kind: decision
date: 2026-12-15
task: T07d
builds_on: [ADR-T07a-1, ADR-0002]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T07d-1 Progressive Socratic hints in lubu eval

## Context

A avaliação estática do [[ADR-T07a-1 Static attempt evaluator with socratic feedback and claude runner]]
devolve tudo de uma vez (complexidade, armadilhas, perguntas). Para trabalhar
uma falha ou um upsolve sem ver a solução, falta um modo em que eu peça só o
quanto preciso, em níveis, e responda à pergunta anterior.

## Decision

1. **Interface.** `lubu eval <alvo> --hint <1|2|3>`, sem comando separado
   (decisão do dono). Qualquer outro valor de `--hint` é erro de uso.
   - Nível 1: pergunta de direção (qual invariante ou propriedade observar).
   - Nível 2: aponta a região, o caso de borda ou a armadilha.
   - Nível 3: esboço conceitual do ajuste. Nunca código.
2. **Sem terminal** (`deps.ask` ausente): imprime só o nível pedido.
   **Com terminal**: imprime a dica e a pergunta de volta, lê a minha
   resposta (vazia pula) e oferece o próximo nível. Recusar, ou terminar o
   nível 3, encerra normalmente. O nível 3 só aparece se pedido (flag ou
   "sim" explícito). `--dry-run` imprime uma vez e não pergunta nada.
3. **Schema próprio** `attempt-hint` (versão 1) em `agent_run` e `evaluation`:
   as linhas `attempt-eval`, o cache delas e a leitura da T07e ficam
   intocados. A resposta do agente tem `level`, `hint` e `follow_up_question`;
   o resultado guardado acrescenta `previous_question` e `previous_answer`
   (ambos `null` no primeiro nível), o que registra a progressão.
4. **Chave de cache** (`input_sha256`): as entradas da avaliação estática
   (tentativa, hash do código, veredicto, writeup, esforço) mais o nível, a
   pergunta anterior e a minha resposta. Assim cada nível tem cache próprio.
   `--force` e `--dry-run` se comportam como na avaliação.
5. **Sem código.** O prompt proíbe código em qualquer nível. Uma resposta cujo
   `hint` ou `follow_up_question` contenha um bloco de código cercado (```)
   é rejeitada como `invalid-output` (gravada em `agent_run`, sem
   `evaluation`). Não se tenta detectar código em prosa. O `level` devolvido
   deve ser o pedido.
6. **Agentes.** Funciona com os dois runners pelos `--agent`, `--model` e
   `--effort` de sempre e por `agents.eval` do `config.yaml`.

## Consequences

- Nenhuma migração: `agent_run` e `evaluation` já comportam o schema novo.
- A progressão fica reconstituível pelas linhas `attempt-hint` da tentativa,
  na ordem de `id`.
- Um bloco de código cercado é o único sinal de spoiler barrado por código;
  o resto depende do prompt e da minha avaliação (verificação manual).
