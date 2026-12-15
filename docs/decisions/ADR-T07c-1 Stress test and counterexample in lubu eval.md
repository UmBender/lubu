---
id: ADR-T07c-1
title: Stress test and counterexample in lubu eval
status: accepted
kind: decision
date: 2026-12-15
task: T07c
builds_on: [ADR-T07a-1, ADR-T07b-1, ADR-T07d-1, ADR-0002, ADR-0003]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T07c-1 Stress test and counterexample in lubu eval

## Context

Um `WA` sem o caso que falha é difícil de estudar. O jeito clássico de achar o
caso é o stress test: gerador de casos pequenos, solução ingênua e comparação.
Um agente consegue escrever os dois programas, mas para isso precisa do
enunciado (que não pode ser guardado, ADR-0003), e os programas dele rodam na
minha máquina. O sandbox do
[[ADR-T07b-1 Sandboxed local verification in lubu eval]] já resolve a
execução.

## Decision

1. **`lubu eval <alvo> --stress`** só vale para tentativa em C++ com veredicto
   `WA`, `RE` ou `TLE`. Não combina com `--hint` nem com `--no-verify`.
2. **Tudo que pode falhar sem agente falha antes dele**, com mensagem clara e
   nesta ordem: veredicto, linguagem, sandbox (decisão do dono: sem `bwrap`,
   `--stress` falha), cache, enunciado, compilação da minha solução.
3. **Enunciado** lido na hora com `fetchStatement`, sem cache em disco, e usado
   só no prompt da primeira chamada. Para ele nunca ser guardado: uma resposta
   que repete 60 ou mais caracteres seguidos do enunciado no código ou nas
   perguntas é rejeitada, sem guardar o texto; e quando a chamada falha, ou a
   resposta não passa no schema, o `agent_run` guarda só o tipo da falha, sem
   `raw_output`, porque a saída crua pode repetir o prompt. A mensagem do
   agente aparece só no terminal.
4. **Primeira chamada (proposta)**: `unique_output` e ou `generator_cpp`,
   `brute_cpp` e `max_tests`, ou um contraexemplo direto (`input` e
   `expected_output`). O objeto é a raiz do schema e a alternativa fica em um
   campo, porque os agentes pedem um objeto na raiz.
5. **Execução**: os três programas usam a mesma compilação e o mesmo sandbox da
   verificação local, cada um na sua pasta. O gerador recebe a seed e o tamanho
   em `argv`. As seeds vêm do `Rng` injetado; o tamanho vai de 1 a 20 e nunca
   diminui. Para no primeiro caso que falha, então "mínimo" quer dizer o menor
   tamanho tentado que falha; não há redutor. Seed e tamanho são relatados.
6. **Limites**: no máximo 500 casos, 2 s por execução e 2 min para os samples e
   os casos juntos. Acabar o tempo é um fim normal.
7. **Proposta rejeitada** (`invalid-output`), nunca um contraexemplo: gerador ou
   brute force que não compila, quebra, estoura o tempo ou a saída; e brute
   force que discorda de um sample com `unique_output` verdadeiro. Os samples
   rodam no brute force antes dos casos.
8. **O que é falha minha**: `RE`, `TLE` e, só com `unique_output` verdadeiro,
   saída diferente (`WA`). Não há checker. O contraexemplo direto só conta
   depois que a execução local confirma a falha. O relatório diz em que a
   resposta esperada se apoia: no brute force (e em quantos samples ele
   acertou) ou só no que o agente afirmou.
9. **Segunda chamada (perguntas)**, só com contraexemplo provado: recebe o
   código e o caso, sem o enunciado, e devolve de 1 a 5 perguntas socráticas.
   Bloco de código na resposta é rejeitado, como nas dicas. Se ela falha, o
   contraexemplo é impresso mesmo assim e o comando termina em erro.
10. **Gravação**: um `agent_run` por chamada (`attempt-stress-proposal` e
    `attempt-stress`) e uma `evaluation` com `schema_id = 'attempt-stress'`,
    versão 1, com a proposta inteira (para repetir a execução), a contagem de
    casos, o contraexemplo e as perguntas. Não achar contraexemplo é um
    resultado normal, também gravado. Entrada e saídas do contraexemplo são
    cortadas em 2048 caracteres.
11. **Cache** pela tentativa, código, veredicto, esforço, samples, flags e
    versão do compilador. A seed fica de fora: rodar de novo devolve o mesmo
    resultado e `--force` tenta com outras seeds.
12. **`--dry-run`** faz as checagens do item 2 (menos cache e compilação) e para
    antes do agente, sem gravar nada. O `writeup.md` não é usado.

## Consequences

- Nenhuma migração e nenhuma dependência npm nova.
- Um `TLE` que só aparece com entrada grande raramente é achado: os casos são
  pequenos e o brute force tem de terminar em 2 s.
- A resposta esperada vale tanto quanto o brute force do agente; sem samples, ela
  não foi conferida com nada, e o relatório diz isso.
- Com `raw_output` vazio nas falhas, a investigação depende da mensagem que
  apareceu no terminal.
- Um contraexemplo direto pode ser igual a um sample do enunciado e fica gravado:
  é dado de teste, não texto do enunciado.
