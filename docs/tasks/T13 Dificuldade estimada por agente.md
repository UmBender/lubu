---
id: T13
title: Dificuldade estimada por agente
status: in-progress
wave: 0
branch: task/T13-agent-difficulty
depends_on: [T08, T09]
adrs: [ADR-0002, ADR-0003, ADR-T08-1, ADR-T09-1, ADR-T13-1]
feature:
tutorial:
tags: [task]
---

# T13 Dificuldade estimada por agente

## Goal

Existe o comando `lubu estimate`. Ele pede ao `agy -p` um **rating
presumido na escala do CF** para cada problema que entrou no banco sem
dificuldade (exceto CSES). O agente compara o problema com 6 problemas do
CF de rating conhecido que eu já resolvi, nos mesmos tópicos. O
resultado é guardado em `difficulty_estimate` com a proveniência do
ADR-0002, e o modelo de habilidade (T09) passa a usá-lo quando não há
rating de judge, com uma confiabilidade menor definida após o piloto.

Antes da execução real, o agente é **medido**: `--pilot 40` estima 40
problemas do CF e do AtCoder cujo rating já conheço, sem ver o rating, e
o erro absoluto médio decide se a estimativa entra (`MAE ≤ 250`,
confiabilidade inicial `0.5`) ou fica fora (`MAE > 250`, confiabilidade
`0` e sem execução real).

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

## Decisões do dono (registradas no ADR-T13-1)

1. **Sites:** todos os cinco (`local`, `gempro`, `dmoj`, mais `cf` e
   `atcoder` com `difficulty IS NULL`). CSES fica de fora. Rating de
   judge que aparecer depois sempre vence.
2. **Entrada:** código de AC mais recente (até 24 KB) quando existe;
   senão o enunciado lido na hora em memória e nunca guardado
   (ADR-0003).
3. **Referências:** 6 problemas do CF resolvidos com código de AC (até
   6 KB) e rating conhecido, dos mesmos nós do problema (T08), espalhados
   entre `estimativa global − 400` e `+ 400`. Se faltarem, completa pelos
   nós ancestrais e depois por qualquer CF resolvido na faixa.
4. **Modelo:** `gemini-4-neon-high`, lotes de 4, configurável em
   `config.yaml` (`agents: {estimate: …}`).
5. **Piloto:** 40 problemas do CF e do AtCoder com rating conhecido e AC,
   estimados às cegas. `MAE ≤ 250` → entra no modelo com confiabilidade
   `0.5` (ou menor se o piloto sugerir) e segue para execução real;
   `MAE > 250` → confiabilidade `0` / fonte não usada, pula execução real
   e registra o relatório no *Log*.
6. **Armazenamento:** tabela `difficulty_estimate` (migração `0005`:
   `id`, `problem_id`, `rating`, `confidence`, `agent_run_id`,
   `created_at`), append-only; nunca escrever `problem.difficulty`.

## Spec

- `src/store/migrations/0005-difficulty-estimate.ts`,
  `src/store/migrations/index.ts`, `src/store/schema.ts`: tabela
  `difficulty_estimate` (FK `problem_id` com `ON DELETE CASCADE`,
  `rating` inteiro múltiplo de 100 em `[800, 3500]`, `confidence` em
  `(0, 1]`, FK `agent_run_id`, `created_at`).
- `src/store/config.ts`: aceita `agents.estimate` (string ou
  `{ model?: string }`).
- `src/agents/difficulty/`:
  - `schema.ts`: `EstimateItem`, `EstimateAnswer`.
  - `validate.ts`: `validateEstimate(item, referenceIds)` valida rating
    inteiro múltiplo de 100 em `[800, 3500]`, confiança em `(0, 1]`,
    `comparable` ⊆ `referenceIds` e `reason` não vazio.
  - `references.ts`: `selectReferences` determinístico (6 refs, nós do
    problema → ancestrais → qualquer CF resolvido na faixa `[center-400,
    center+400]` → fora da faixa; exclui o próprio problema; código
    cortado em 6 KB).
  - `input.ts`: carrega candidatos elegíveis (`local`, `gempro`, `dmoj`,
    `cf` e `atcoder` sem `difficulty`), pool de referências CF, nós
    efetivos e centro global (`skill_estimate` mais recente, senão mediana
    CF resolvida, senão 1500).
  - `prompt.ts`: `PROMPT_ID = "estimate-difficulty"`, `PROMPT_VERSION = 1`.
  - `estimate.ts`: `estimateDifficulties`, lotes de 4, cache por item em
    `agent_run` / `agent_run_item`, retry uma vez por item inválido/ausente,
    parada limpa em `quota`, gravação append-only em `difficulty_estimate`.
  - `pilot.ts`: `computePilotMetrics` (MAE, viés, correlação de Pearson,
    piores erros) e `runPilot` (amostragem determinística estratificada de
    `n` problemas CF/AtCoder com rating conhecido e código de AC, estimados
    às cegas sem gravar em `difficulty_estimate`).
  - `report.ts`: `renderEstimateSummary`, `renderEstimateReport`,
    `renderPilotReport`.
- `src/skills/params.ts`, `src/skills/difficulty.ts`, `src/skills/model.ts`:
  fonte `agent-estimate` em `RELIABILITY` e `problemDifficulty`, lendo a
  estimativa mais recente por problema de `difficulty_estimate` só
  quando não há rating de judge.
- `src/cli/program.ts`: comando
  `lubu estimate [--only <sites>] [--limit n] [--dry-run] [--force] [--pilot n] [--report]`.

### Critérios de aceite

- **AC-1** — A escolha das referências é determinística: nós do problema,
  ancestrais e fallback no catálogo resolvido, rating espalhado ao redor
  da estimativa, só problemas do CF resolvidos com código, próprio
  problema excluído, código cortado em 6 KB.
  - Testes: `src/agents/difficulty/references.test.ts`,
    `src/agents/difficulty/references.prop.test.ts`.
- **AC-2** — O schema e a validação rejeitam um rating fora da escala
  `[800, 3500]` ou não múltiplo de 100, uma confiança fora de `(0, 1]`,
  um `comparable` fora das referências enviadas e `reason` vazio.
  - Testes: `src/agents/difficulty/validate.test.ts`,
    `src/agents/difficulty/validate.prop.test.ts`.
- **AC-3** — O problema nunca leva enunciado para o disco nem para o
  banco.
  - Testes: `src/agents/difficulty/estimate.test.ts` (`estimate never writes a statement to disk or database`).
- **AC-4** — A tabela `difficulty_estimate` respeita as restrições do
  banco, a gravação vai para ela com a proveniência (`agent_run_id`),
  nunca toca `problem.difficulty`, e rodar de novo usa o cache sem
  chamar o agente (salvo mudança de entrada ou `--force`).
  - Testes: `src/store/migrations.test.ts` (`difficulty estimate enforces rating, confidence and foreign keys`),
    `src/agents/difficulty/estimate.test.ts` (`estimate records difficulty_estimate and reuses cache on second run`,
    `estimate stops at the usage limit and continues on the next run`,
    `estimate retries invalid output and skips problem without code or statement`).
- **AC-5** — O modelo de habilidade usa a estimativa mais recente de
  `difficulty_estimate` só quando falta rating de judge, com a
  confiabilidade de `agent-estimate`; um rating de judge que aparece
  depois vence.
  - Testes: `src/skills/difficulty.test.ts` (`problem difficulty uses agent estimate when judge difficulty is missing and judge wins`),
    `src/skills/model.test.ts` (`skill model uses latest agent difficulty estimate only when judge rating is missing`).
- **AC-6** — `--pilot n` estima problemas de rating conhecido às cegas
  (ocultando o rating e excluindo o problema das referências) e relata
  MAE, viés e correlação, sem gravar em `difficulty_estimate`.
  - Testes: `src/agents/difficulty/pilot.test.ts`,
    `src/agents/difficulty/pilot.prop.test.ts`,
    `src/cli/program.test.ts` (`estimate command estimates problems, reads config model and runs pilot`).
- **AC-7** — Piloto e execução real (ou decisão de pular se `MAE > 250`)
  em `.lubu/t13`, com o resumo no *Log*.

## Out of scope

- Estimar de novo os problemas do CSES (a T09 já faz isso).
- Avaliar soluções ou tentativas (T07).

## Files owned

- `src/agents/difficulty/**` e testes
- `src/skills/difficulty.ts`, `src/skills/params.ts`, `src/skills/model.ts`,
  `src/skills/difficulty.test.ts`, `src/skills/model.test.ts`
- `src/store/migrations/0005-difficulty-estimate.ts`,
  `src/store/migrations/index.ts`, `src/store/schema.ts`,
  `src/store/migrations.test.ts`, `src/store/config.ts`,
  `src/store/config.test.ts`
- `src/cli/program.ts`, `src/cli/program.test.ts`
- `vitest.config.ts`
- `docs/architecture/Modelo de dados.md`, `AGENTS.md`
- `docs/tasks/T13 Dificuldade estimada por agente.md`,
  `docs/decisions/ADR-T13-1 Agent difficulty estimation.md`

## Subtasks (one commit each)

- [ ] spec — `docs(T13): specify agent difficulty acceptance criteria`
- [ ] tests — `test(T13): add failing tests for the agent difficulty`
- [ ] models — `feat(T13): add difficulty estimate schema and migration`
- [ ] behaviour — `feat(T13): implement lubu estimate`
- [ ] quality — `chore(T13): pass lint, format and coverage ratchet`
- [ ] pilot — `feat(T13): set the reliability chosen by the pilot`
- [ ] docs — `docs(T13): record agent difficulty log`

## Log

- 2026-11-27 — Rascunho escrito durante a revisão da T09, com as
  perguntas para o dono e as recomendações. Nenhuma chamada a agente.
- 2026-11-27 — Spec e ADR-T13-1 fechados com as decisões do dono do
  plano de batch; *Files owned* ajustado para incluir `src/store/config.ts`
  (configuração `agents.estimate`), `src/skills/params.ts`
  (confiabilidade `agent-estimate`) e `vitest.config.ts` (limiares de
  cobertura).
