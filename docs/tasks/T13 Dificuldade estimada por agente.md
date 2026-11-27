---
id: T13
title: Dificuldade estimada por agente
status: ready
wave: 0
branch: task/T13-agent-difficulty
depends_on: [T08, T09]
adrs: [ADR-0002, ADR-0003, ADR-T08-1, ADR-T09-1]
feature:
tutorial:
tags: [task]
---

# T13 Dificuldade estimada por agente

## Goal

Existe o comando `lubu estimate`. Ele pede ao `agy -p` um **rating
presumido na escala do CF** para cada problema que entrou no banco sem
dificuldade. O agente compara o problema com problemas do CF de rating
conhecido que eu já resolvi, nos mesmos tópicos. O resultado é guardado
com a proveniência do ADR-0002, e o modelo de habilidade (T09) passa a
usá-lo, com uma confiabilidade menor que a de um rating de judge. Hoje
esses problemas não contam (ADR-T09-1).

Antes de valer, o agente é **medido**: um piloto estima problemas do CF e
do AtCoder cujo rating já conheço, sem ver o rating, e o erro medido
decide se a estimativa entra e com que peso.

> **Rascunho.** A ideia veio do dono na T09 ("só depois que a ferramenta
> existir"). As perguntas abaixo são do dono, e a branch só nasce depois
> que a T09 estiver `done`.

## Números de partida (banco de desenvolvimento, 2026-11-27)

| Site | Sem dificuldade | Com código de AC |
|---|---|---|
| `local:` | 166 | 166 |
| gempro | 56 | 55 |
| atcoder | 54 | 41 |
| cf | 49 | 0 |
| dmoj | 7 | 7 |

Os 183 do CSES já têm dificuldade estimada pela T09 e ficam de fora. Os
49 do CF sem rating são problemas novos ou de gym; os 54 do AtCoder não
têm modelo no AtCoder Problems.

## Perguntas para o dono

1. **Quais sites entram?** Recomendo `local:`, gempro e dmoj (sem outra
   fonte), mais os do CF e do AtCoder sem rating. Um rating de judge que
   aparecer depois sempre substitui o do agente.
2. **O que o agente vê do problema?** Igual à T08: o meu código de AC
   quando existe; senão o enunciado, lido na hora e nunca guardado
   (ADR-0003). Os 49 do CF sem rating não têm código, então iriam pelo
   enunciado.
3. **Referências para comparar:** recomendo **6 problemas do CF que eu
   resolvi**, com rating, dos mesmos nós do problema (pelos rótulos da
   T08). Eles vão com o título, o rating e o **meu** código cortado em
   6 KB, espalhados entre a estimativa global − 400 e + 400. Só o meu
   código entra no prompt, nunca enunciado de terceiro guardado. Ou
   prefere só títulos e tags, que custa menos tokens?
4. **Modelo e custo:** com 6 referências, a entrada fica em uns 30–40 mil
   tokens por lote de 4 problemas, ou cerca de 2–3 M tokens para os
   cerca de 330 problemas. Recomendo o modelo forte da T08
   (`gemini-4-neon-high`) e o piloto da pergunta 5 para decidir.
   Aceita esse custo?
5. **Piloto (critério para valer):** 40 problemas do CF e do AtCoder de
   rating conhecido, estimados às cegas. A estimativa entra no modelo
   com confiabilidade 0,5 se o erro absoluto médio ficar em **até 250**;
   acima disso, a task para em `review` com o relatório. O limite é seu.
6. **Onde guardar:** recomendo uma tabela nova, `difficulty_estimate`
   (migração `0005`: problema, rating, confiança, `agent_run_id`, data),
   em vez de escrever em `problem.difficulty`. Assim o rating do judge
   nunca é sobrescrito, e o histórico das estimativas fica.

## Spec preliminar (com as recomendações acima)

- `src/agents/difficulty/`: o prompt versionado (`estimate-difficulty`,
  versão 1); o schema zod
  (`{ problem, rating, confidence, comparable: [ids], reason }`, com o
  rating múltiplo de 100 em [800, 3500] e os `comparable` saídos das
  referências enviadas); a escolha das referências; a fila em lotes. O
  runner, o cache por item e o tratamento de `quota` são os da T08.
- `src/skills/difficulty.ts`: uma fonte nova `agent-estimate`, com
  confiabilidade 0,5 (ou a que o piloto indicar), usada só quando o
  problema não tem rating de judge.
- `lubu estimate [--only <sites>] [--limit n] [--dry-run] [--force]
  [--pilot n] [--report]`.

### Critérios (rascunho)

- **AC-1** — A escolha das referências é determinística: nós do problema,
  rating espalhado ao redor da estimativa, só problemas do CF que
  resolvi, código cortado no limite.
- **AC-2** — O schema e a validação rejeitam um rating fora da escala ou
  que não é múltiplo de 100, uma confiança fora de (0, 1] e um
  `comparable` que não estava entre as referências.
- **AC-3** — O problema nunca leva enunciado para o disco nem para o
  banco (o mesmo teste da T08).
- **AC-4** — A gravação vai para `difficulty_estimate` com a
  proveniência, e rodar de novo não chama o agente (cache).
- **AC-5** — O modelo de habilidade usa a estimativa só quando falta
  rating de judge, com a confiabilidade nova; um rating de judge que
  aparece depois vence.
- **AC-6** — `--pilot n` estima problemas de rating conhecido às cegas e
  relata o erro médio, o viés e a correlação.
- **AC-7** — Piloto e execução real, com o resumo no *Log*.

## Out of scope

- Estimar de novo os problemas do CSES (a T09 já faz isso).
- Avaliar soluções ou tentativas (T07).

## Files owned (previsão)

- `src/agents/difficulty/**`, `src/skills/difficulty.ts` e testes
- `src/store/migrations/0005-difficulty-estimate.ts`,
  `src/store/migrations/index.ts`, `src/store/schema.ts` e testes
- `src/skills/model.ts` (ler a tabela nova)
- `src/cli/program.ts`, `src/cli/program.test.ts`
- `docs/architecture/Modelo de dados.md`, `AGENTS.md`
- `docs/decisions/ADR-T13-1 …`

## Subtasks (one commit each)

- [ ] spec — `docs(T13): specify agent difficulty acceptance criteria`
- [ ] tests — `test(T13): add failing tests for the agent difficulty`
- [ ] models — `feat(T13): add difficulty estimate schema and migration`
- [ ] behaviour — `feat(T13): implement lubu estimate`
- [ ] quality — `chore(T13): pass lint, format and coverage ratchet`
- [ ] pilot — `feat(T13): set the reliability chosen by the pilot`
- [ ] docs — `docs(T13): record agent difficulty log`

## Notas para o batch

- **Tamanho:** M. O grosso são as referências e o piloto.
- **Bloquear se:** as perguntas 1 a 6 não tiverem resposta; o piloto
  passar do erro combinado.
- **Fatia menor aceitável:** AC-1 a AC-6 sem a execução real.

## Log

- 2026-11-27 — Rascunho escrito durante a revisão da T09, com as
  perguntas para o dono e as recomendações. Nenhuma chamada a agente.
