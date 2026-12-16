---
id: ADR-T07b-1
title: Sandboxed local verification in lubu eval
status: accepted
kind: decision
date: 2026-12-15
task: T07b
builds_on: [ADR-T07a-1, ADR-T18-1, ADR-0002, ADR-0003]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T07b-1 Sandboxed local verification in lubu eval

## Context

A avaliação do [[ADR-T07a-1 Static attempt evaluator with socratic feedback and claude runner]]
só lê o código. Compilar e rodar a solução nos samples que o `lubu listen`
grava ([[ADR-T18-1 Competitive Companion local listener and sample files]])
dá fatos ao agente: warnings, erros de sanitizer, saídas diferentes. Isso
significa executar programas na minha máquina, e a `T07c` vai executar
programas escritos por um agente com o mesmo módulo.

## Decision

1. **`bwrap` obrigatório** (decisão do dono) para toda compilação, toda
   execução e até para o `g++ --version`: sem rede, sistema só leitura, sem a
   pasta pessoal, escrita só em uma pasta temporária montada em `/work`. O
   ambiente é limpo, e o próprio `bwrap` só recebe o `PATH`, para que nenhum
   segredo do ambiente fique ao alcance do programa. Sem `bwrap` (ou se ele
   falhar), a verificação é pulada com um aviso e a avaliação estática segue.
   **Nunca** se roda fora do sandbox.
2. **Compilação**: `-std=gnu++20 -O1 -g -Wall -Wextra
   -fsanitize=address,undefined -fno-sanitize-recover=undefined`. Só C++
   (`.cpp`, `.cc`, `.cxx`); outra linguagem é relatada como não verificada.
   Compila-se o código **guardado** da tentativa, não o arquivo atual do
   `~/comp`.
3. **Memória** pelo `hard_rss_limit_mb=1024` do ASan, e não por `prlimit
   --as`, que quebra o ASan. `detect_leaks=0`: memória não liberada é normal em
   solução de contest, e o LeakSanitizer faria um AC virar `RE`.
4. **Samples**: pares `<k>.in` e `<k>.out` de `samples/<problema>/` na unidade
   da tentativa, com o nome da pasta comparado sem diferenciar maiúsculas
   (`main` nos layouts de questão). Um `.in` sem `.out` é ignorado. O `~/comp` é
   lido, nunca montado no sandbox nem escrito. Sem samples, só compila, e o
   relatório diz isso.
5. **Limites**: 60 s para compilar, 10 s por sample, 1 MiB por saída (o resto é
   descartado e o sample nunca passa). No estouro de tempo, o grupo de
   processos inteiro é morto.
6. **Status por sample**: `PASS`, `WA` (saída diferente, ignorando espaços no
   fim das linhas e linhas vazias no fim), `RE` (código de saída diferente de
   zero, com o diagnóstico do sanitizer) ou `TLE`.
7. **Prompt**: o relatório entra como fato, com as ressalvas: os sanitizers
   deixam o programa mais lento e gastam mais pilha, então tempos, `TLE` e
   estouro de pilha são indicativos; um problema pode aceitar várias
   respostas, então "diferente do sample" não é prova de erro; passar nos
   samples não prova nada. Os textos são cortados.
8. **Chave de cache**: entram os dados que decidem a verificação (conteúdo dos
   samples, flags, versão do compilador ou o motivo de não rodar), nunca os
   resultados, porque tempos e endereços mudam a cada execução. O cache é
   consultado antes de compilar. A versão do prompt vai para 2; o `schema_id`
   `attempt-eval` e o schema da resposta (versão 1) não mudam.
9. **Interface**: ligada por padrão; `--no-verify` pula; `--dry-run` não
   compila. `LUBU_CXX_BIN` (padrão `g++`) e `LUBU_BWRAP_BIN` (padrão `bwrap`)
   trocam os executáveis, injetados por `ProgramDeps`. O compilador tem de
   estar em `/usr`, a única parte do sistema visível no sandbox.

## Consequences

- Nenhuma migração e nenhuma dependência npm nova; `g++` e `bwrap` são
  opcionais na máquina.
- As avaliações em cache de antes (prompt 1) são refeitas na próxima vez que
  forem pedidas.
- O relatório não é gravado no banco: aparece no terminal quando a verificação
  roda; em um resultado vindo do cache, só o aviso de verificação pulada.
- O conteúdo dos samples vai no prompt, e só o hash dele fica guardado
  (ADR-0003).
- A `T07c` reusa o mesmo sandbox para o gerador e o brute force.
