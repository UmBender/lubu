---
id: T08
title: Classificador por agente
status: review
wave: 0
branch: task/T08-agent-classifier
depends_on: [T03, T04, T05]
adrs: [ADR-0002, ADR-0003, ADR-T03-1, ADR-T03-3, ADR-T08-1]
feature:
tutorial:
tags: [task]
---

# T08 Classificador por agente

## Goal

Existe o comando `lubu classify`. Ele pede ao `agy -p` os rótulos da
taxonomia de cada problema do banco, nas dimensões **assunto** e **ideia**
(tópicos e técnicas), e grava o resultado como rótulos `source = 'agent'`
com a proveniência do ADR-0002. Com isso, todo problema passa a ter
**primárias**, que nenhuma tag de judge dá (ADR-T03-3), e o modelo de
habilidade (T09) consegue atribuir um AC ou um WA a um tópico.

Junto vem o runner comum dos agentes (`src/agents/`), que o roteiro
previa na T07: chamar o `agy`, validar a saída com zod, guardar em
`agent_run` e reaproveitar pelo cache.

## Decisões do dono (2026-11-26)

- **Só classificação.** Sem resumo, sem dificuldade estimada e sem
  revisão da solução. Só as dimensões assunto e ideia; armadilhas ficam
  para a avaliação de tentativas, que precisa do código das falhas (T06
  e a T07 restante).
- **Reclassificar tudo**, inclusive CF e CSES, que só têm tags rasas e
  secundárias.
- **Entrada:** se há uma solução AC com código, o agente vê o código (e
  não o enunciado). Se não há, vê o enunciado, lido na hora e **não
  guardado** (ADR-0003).
- **Agente:** `agy`. **Dois níveis de modelo:** um modelo simples para os
  problemas com AC e código; um modelo mais forte quando não há certeza
  da técnica: sem código de AC, ou quando o modelo simples devolve
  confiança baixa ou uma saída inválida.
- **Runner junto com o classificador**, para não pagar duas vezes a
  entrada; a avaliação de tentativas e a verificação real (compilar,
  sanitizers, stress test) ficam na T07.
- **Modelos escolhidos por um piloto** (AC-10), não no chute.

## Spec

### Números de partida (banco de desenvolvimento, 2026-11-26)

- 1 364 problemas; 1 092 com AC e código (vão para o modelo simples);
  272 sem código de AC (206 CF, 65 AtCoder, 1 gempro), que precisam do
  enunciado e vão para o modelo forte.
- Nenhum problema tem primária hoje.

### Entrada de cada problema

- **Nível simples** (há AC com código): título, site, letra e contest,
  tags do judge como **pista** (não como resposta), e o código da
  tentativa AC mais recente, cortado em 24 KB.
- **Nível forte** (sem AC com código): título, site, tags e o texto do
  enunciado extraído da página (CF, AtCoder, CSES) ou da API (gempro).
  O enunciado só existe em memória: não vai para o banco, para o cache
  HTTP nem para os logs; em `agent_run` fica só o hash da entrada.
- Sem código e sem enunciado (ex.: provisório `local:` de site sem API e
  sem solução): o problema é pulado, com o motivo no relatório.

### Saída (schema zod, enviado ao `agy` por `--json-schema`)

```json
{
  "subject": { "primary": [{ "node": "dijkstra", "confidence": 0.9 }],
               "secondary": [{ "node": "graphs", "confidence": 0.6 }] },
  "idea":    { "primary": [{ "node": "idea-greedy-exchange", "confidence": 0.7 }],
               "secondary": [] }
}
```

Validação além do formato (uma saída que falha em qualquer item é
inválida, nunca consertada):

- o nó existe, não está `deprecated` e é da dimensão certa;
- no máximo 3 primárias por dimensão e pelo menos 1 primária de assunto;
- nenhum nó repetido; nenhuma primária ancestral de outra primária;
- confiança em (0, 1].

### Lotes

Medido em 2026-11-26: uma chamada mínima ao `agy -p` gasta cerca de
10 700 tokens de entrada só com o prompt de sistema do agente (igual com
`--disable-slash-commands` e `--mode plan`), e a lista dos nós de assunto
e ideia soma uns 4 000. Para pagar esse custo fixo uma vez por lote, e não
por problema:

- uma chamada classifica até 10 problemas no modelo simples e até 4 no
  forte (configurável);
- a resposta traz um resultado por problema, e cada um é validado,
  gravado, guardado em cache e escalado **sozinho**: um item inválido não
  derruba os outros do lote;
- `agent_run` registra a chamada (o hash da entrada do lote), e a tabela
  nova `agent_run_item` (migração `0003`) liga cada problema à chamada,
  com o hash da entrada do problema e o resultado do item.

### Escalada para o modelo forte

1. Problema com AC e código → modelo simples.
2. Escala para o modelo forte, com o enunciado quando ele existe, se a
   saída do simples for inválida duas vezes ou se a maior confiança
   entre as primárias de assunto ficar abaixo de 0,6.
3. Problema sem AC com código → direto no modelo forte.

As duas execuções ficam em `agent_run`; os rótulos gravados são os da
última execução `ok`.

### Módulos

- `src/agents/runner.ts` — chama o executável do `agy` (`LUBU_AGY_BIN`,
  padrão `agy`) com `-p`, `--model`, `--effort`, `--output-format json`,
  `--json-schema` e um tempo limite; devolve a saída validada, ou
  `invalid-output`, `failed` ou `quota` (limite de uso).
- `src/agents/classify/` — o prompt versionado (`classify-problem`,
  versão 1), o schema, a validação contra a taxonomia, a montagem da
  entrada e a fila.
- `src/judges/statements.ts` — o texto do enunciado de cada site (cheerio
  para CF, AtCoder e CSES; a API para o gempro), sem cache em disco.
- `src/store/config.ts` — `agents.classify.simple` e
  `agents.classify.strong` em `config.yaml` (os padrões saem do piloto).
- `src/cli/program.ts` — `lubu classify`.

### Critérios

- **AC-1** — O runner chama o `agy` com os argumentos certos, devolve a
  saída que passa no schema, marca `invalid-output` (guardando a saída
  crua) quando não passa, `failed` num código de saída diferente de zero
  ou no tempo limite, e `quota` quando o `agy` avisa limite de uso.
  *Test:* `src/agents/runner.test.ts`, com um `agy` falso em
  `tests/fixtures/fake-agy.mjs` (nenhum agente real nos testes).
- **AC-2** — A validação rejeita nó inexistente, `deprecated`, de outra
  dimensão ou repetido, mais de 3 primárias, nenhuma primária de
  assunto, primária ancestral de outra e confiança fora de (0, 1], cada
  um com o motivo.
  *Test:* `src/agents/classify/validate.test.ts`;
  `src/agents/classify/validate.prop.test.ts` › "a labelling built by the
  rules always passes", "breaking one rule always fails".
- **AC-3** — A entrada escolhe o código da última tentativa AC com
  código, corta em 24 KB e usa o nível simples; sem ele, usa o enunciado
  e o nível forte; sem os dois, pula. O hash da entrada é o mesmo para a
  mesma entrada.
  *Test:* `src/agents/classify/input.test.ts`;
  `src/agents/classify/input.prop.test.ts` › "input hash is stable".
- **AC-4** — O texto do enunciado sai das páginas gravadas do CF, do
  AtCoder (parte em inglês) e do CSES e da resposta da API do gempro, e
  não fica em disco depois da execução.
  *Test:* `src/judges/statements.test.ts`; `src/agents/classify/classify.test.ts`
  › "classify never writes a statement to disk or database".
- **AC-5** — A classificação manda os problemas em lotes (10 no simples,
  4 no forte) e grava `agent_run` por chamada (agente, modelo, prompt e
  versão, hash do lote, status, saída, datas), `agent_run_item` por
  problema (hash da entrada, status do item) e os rótulos
  (`source = 'agent'`, `agent_run_id`, papel, confiança, versão da
  taxonomia), substituindo os rótulos de agente anteriores do mesmo
  prompt. Um item inválido não afeta os outros do lote. Rodar de novo não
  chama o agente (cache por item); `--force` ou uma versão nova do prompt
  chamam.
  *Test:* `src/agents/classify/classify.test.ts`;
  `src/store/migrations.test.ts` (a migração `0003`).
- **AC-6** — Confiança baixa ou duas saídas inválidas no modelo simples
  escalam para o forte; as duas execuções ficam registradas e valem os
  rótulos da última `ok`.
  *Test:* `src/agents/classify/classify.test.ts`.
- **AC-7** — Limite de uso (`quota`) para a fila sem deixar nada pela
  metade, com o número de problemas que faltam no relatório; rodar de
  novo continua de onde parou.
  *Test:* `src/agents/classify/classify.test.ts`.
- **AC-8** — O relatório mostra, por site, os classificados, os escalados,
  os pulados (com motivo), os que falharam e os de confiança baixa.
  *Test:* `src/agents/classify/report.test.ts`.
- **AC-9** — `lubu classify [--only <site>] [--limit n] [--dry-run]
  [--force] [--model <id> --tier simple|strong] [--report]` liga tudo; os
  modelos vêm de `config.yaml`, e as flags têm precedência.
  *Test:* `src/cli/program.test.ts`.
- **AC-10** — Piloto: 30 problemas (CF, CSES, AtCoder, gempro; com e sem
  código de AC) classificados com cada candidato, em `--dry-run`, medindo
  saídas válidas de primeira, concordância com as tags do CF e do CSES,
  tempo e consumo, mais a conferência do dono em 10 problemas. Os
  modelos simples e forte escolhidos viram os padrões. *Prova:* o *Log*
  e o ADR-T08-1 atualizado.
- **AC-11** — Execução real em todo o banco (`LUBU_HOME=.lubu`), com o
  resumo no *Log*. *Prova:* o *Log*.

### Candidatos do piloto (`agy models`, 2026-11-26)

- Simples: `gemini-3.8-flash-low`, `gemini-3.8-flash-medium` e um
  Gemini 4 em `low` (Neon, Carbon, Argon ou Hydrogen; os nomes não dizem
  o porte, então o piloto decide).
- Forte: um Gemini 4 em `high` e `claude-sonnet-5-5-high` como
  referência.

## Out of scope

- Armadilhas (`pit-*`), resumo, dificuldade estimada e revisão da
  solução.
- Avaliação de tentativas e verificação real das soluções (T07).
- Conjunto efetivo de rótulos e crédito no modelo de habilidade (T09).
- `lubu label` para correção manual.

## Files owned

- `src/agents/**` (o `src/agents/index.ts` vazio da fundação sai)
- `src/judges/statements.ts` e teste; `tests/fixtures/judges/statements/**`
- `tests/fixtures/fake-agy.mjs`
- `src/store/config.ts` e teste
- `src/store/migrations/0003-agent-run-item.ts`, `src/store/migrations/index.ts`,
  `src/store/schema.ts`, `src/store/migrations.test.ts`, `src/store/db.test.ts`
- `docs/architecture/Modelo de dados.md` (a tabela `agent_run_item`)
- `src/cli/program.ts`, `src/cli/main.ts`, `src/cli/program.test.ts`
- `vitest.config.ts` (limiar de `src/agents/**`)
- `AGENTS.md` (o comando `lubu classify`)
- `docs/decisions/ADR-T08-1 …`

## Subtasks (one commit each)

- [x] spec — `docs(T08): specify agent classifier acceptance criteria`
- [x] tests — `test(T08): add failing tests for the agent classifier`
- [x] models — `feat(T08): add agent runner, classify schema and types`
- [x] behaviour — `feat(T08): implement lubu classify`
- [x] quality — `chore(T08): pass lint, format and coverage ratchet`
- [x] pilot — `feat(T08): set the classify models chosen by the pilot` (código + *Log*)
- [x] docs — `docs(T08): record agent classifier log`

## Notas para o batch

- **Tamanho:** L. O grosso é o runner, a validação e a fila.
- **Bloquear se:** o formato de `agy -p --output-format json` não der
  para separar a resposta do resto; ou o piloto não achar um modelo
  simples com pelo menos 95% de saídas válidas.
- **Fatia menor aceitável:** AC-1 a AC-6 e AC-9 sem o piloto e a
  execução real (que pedem o dono presente).

## Log

- 2026-11-26 — Nota escrita com as decisões do dono, antes da integração
  da T05. A branch nasce da `main` depois que a T05 estiver `done`.
- 2026-11-26 — Spec ajustada antes dos testes: o formato do
  `agy -p --output-format json` foi visto numa chamada mínima
  (`status`, `structured_output`, `usage`); o custo fixo de cerca de
  10 700 tokens de entrada por chamada levou aos lotes (o dono pediu o
  desenho que gasta menos tokens) e à tabela `agent_run_item`. As
  fixtures de enunciado guardam a estrutura das páginas com o texto
  trocado por um texto inventado (ADR-0003).
- 2026-11-26 — Testes: duas correções em commits próprios, sem afrouxar
  nada. (1) A tupla das tags do teste de entrada não passava no
  typecheck. (2) O teste do limite de uso conferia os rótulos do
  `cses:1072` depois da segunda execução, que é a que os grava; a mesma
  asserção passou para logo depois da primeira.
- 2026-11-26 — Comportamento: um problema sem código de AC tem o
  enunciado lido **antes** das chamadas ao agente, para que um problema
  sem código e sem enunciado seja pulado de cara e nunca conte como
  pendente quando o limite de uso para a fila. O enunciado não entra no
  hash da entrada (ele não é guardado e muda a cada leitura).
- 2026-11-26 — Bug achado no piloto: os ids de modelo do `agy` já trazem o
  nível (`gemini-3.8-flash-medium`), e o runner mandava também
  `--effort low`, que o `agy` recusa como conflito. O teste do runner
  usava `fake-model-low` com `--effort`, que o `agy` real recusaria;
  ele passou a usar `fake-model` (commit `test` próprio). Correção: o
  `--effort` só vai para ids sem nível. Teste:
  `tests/regressions/T08-effort-conflict.test.ts` › "agy runner given a
  model id with an effort level leaves out --effort", vermelho antes do
  `fix(T08)`.
- 2026-11-26 — Qualidade: teste novo "classify given a statement that
  cannot be read skips the problem" (o ramo do erro de rede no CLI).
  Limiar novo de `src/agents/**` no valor atingido (linhas 96,
  statements 95, funções 100, branches 80): faltam casos estranhos do
  envelope do `agy` e `?? null`.
- 2026-11-26 — AC-10, piloto (cópia do banco com 30 problemas: 11 CF, 7
  AtCoder, 6 CSES, 3 gempro e 3 `local:`; 25 com código de AC e 5 só com
  o enunciado). Nível simples nos 30, forte em 10 (os 5 sem código e os
  5 mais difíceis com código):

  | Modelo | Nível | Válidas de primeira | Tags do judge cobertas | Tempo |
  |---|---|---|---|---|
  | gemini-3.8-flash-low | simples | 28/30 | 27/41 (66%) | 62 s |
  | gemini-3.8-flash-medium | simples | 30/30 | 27/43 (63%) | 383 s |
  | gemini-4-neon-low | simples | 30/30 | 28/43 (65%) | 118 s |
  | gemini-4-neon-high | forte | 10/10 | 14/17 (82%) | 390 s |
  | claude-sonnet-5-5-high | forte | 9/10 | 10/17 (59%) | 60 s |

  Cerca de 22 mil tokens de entrada por lote. Os três candidatos ao
  simples dão rótulos quase iguais; o `flash-low` não chega aos 95% de
  saídas válidas. O Claude é conservador (confiança média 0,59). O dono
  conferiu a comparação lado a lado e escolheu **`gemini-4-neon-low`**
  (simples) e **`gemini-4-neon-high`** (forte), que viraram os padrões.
- 2026-11-26 — Bug achado na execução real: 7 problemas do CF (2142A–E e
  2198A–B, dos contests "Kotlin Heroes: Practice 13/14") foram pulados
  sem enunciado, porque `/problemset/problem/<contest>/<letra>`
  redireciona para uma página vazia em contests fora do problem set. O
  teste de `statementUrl` esperava esse caminho e passou a esperar
  `/contest/<contest>/problem/<letra>` (commit `test` próprio). Teste:
  `tests/regressions/T08-cf-statement-outside-problemset.test.ts` ›
  "statement url of a codeforces problem is its contest page", vermelho
  antes do `fix(T08)`.
- 2026-11-26 — AC-11, execução real (`LUBU_HOME=.lubu`, em background,
  20:46–23:06 UTC):
  - 177 chamadas: 110 no simples (`gemini-4-neon-low`, cerca de 30 s
    por lote de 10) e 67 no forte (`gemini-4-neon-high`, cerca de 65 s
    por lote de 4); 2,68 M tokens de entrada; todas `ok`;
  - 1 item inválido (de 1 358), resolvido na segunda tentativa; nenhuma
    falha;
  - 7 pulados sem enunciado (o bug acima); depois da correção, a segunda
    execução pulou os 1 357 pelo cache e classificou os 7 em 2 chamadas
    (15,7 mil tokens);
  - resultado: **os 1 364 problemas têm rótulos de agente**, 3 209
    primários e 1 878 secundários. Por site: atcoder 367, cf 585, cses
    183, gempro 56, dmoj 7 e `local:` 166;
  - primários mais comuns: `implementation` 304, `greedy` 232,
    `idea-reformulate` 152, `constructive` 125, `idea-sort-first` 118,
    `math` 97.
- 2026-11-26 — Observações para depois:
  - **nenhuma escalada por confiança baixa**: o modelo simples sempre deu
    0,6 ou mais na melhor primária de assunto. O limiar de 0,6 não
    separou nada; se a T09 mostrar rótulos ruins no nível simples, a
    escalada precisa de outro critério (ex.: discordância com as tags do
    judge);
  - `implementation` como primária em 304 problemas é genérico demais
    para o modelo de habilidade; vale olhar na T09 se deve contar menos.
- 2026-11-26 — Gates: `pnpm check` verde (56 arquivos, 312 testes, build
  ok), `pnpm coverage` verde, `pnpm test:fuzz` verde.
- 2026-11-26 — Review: o dono aprovou e pediu o merge; ADR-T08-1 vai para
  `accepted`. Decisão para a T09: `implementation` deve pesar menos no
  modelo de habilidade.
