---
id: T03
title: Taxonomia e modelo de dados
status: done
wave: 0
branch: task/T03-taxonomy-data-model
depends_on: []
adrs: [ADR-0001, ADR-0002, ADR-0003, ADR-T01-1, ADR-T03-1, ADR-T03-2, ADR-T03-3]
feature:
tutorial:
tags: [task]
---

# T03 Taxonomia e modelo de dados

## Goal

Existem duas coisas que não existiam:

- **A taxonomia de tópicos do lubu**, num arquivo YAML versionado
  (`data/taxonomy.yaml`). Ela tem três dimensões separadas:
  - os **assuntos**, numa hierarquia área → tópico → técnica → variação;
  - as **ideias e observações**;
  - a **implementação e as armadilhas**.

  Os ids são estáveis, os nomes estão em português e cada nó tem uma
  descrição curta. O arquivo traz os mapeamentos das tags do Codeforces e
  das categorias do CSES.
- **O modelo de dados em SQLite**, com a primeira migração versionada
  (Kysely):
  - as entidades Problem, Attempt, Participation, ProblemLabel,
    Evaluation, SkillEstimate e PlanItem;
  - as entidades de apoio Contest e AgentRun;
  - o código guardado em arquivos por hash.

Testes garantem a integridade da taxonomia (ids únicos, nenhum órfão,
mapeamentos válidos, ids que nunca somem) e as restrições do banco. Não há
importador.

## Spec

- **AC-1** — O arquivo `data/taxonomy.yaml` é lido e validado sem erros.
  Ele tem pelo menos 150 nós e as três dimensões, e cada nó tem nome e
  descrição curta (até 200 caracteres) em português.
  *Test:* `src/taxonomy/taxonomy-file.test.ts` › "taxonomy file loads
  without errors", "taxonomy file has at least 150 nodes in three
  dimensions", "every node has a name and a short description".
- **AC-2** — Os ids são únicos em todas as dimensões, em kebab-case
  ASCII. Os de ideia começam com `idea-` e os de armadilha com `pit-`; os
  de assunto não têm prefixo.
  *Test:* `src/taxonomy/validate.test.ts` › "validator given a duplicate id
  reports it", "validator given a malformed or misprefixed id reports it";
  `taxonomy-file.test.ts` › "taxonomy file loads without errors".
- **AC-3** — Nenhum nó órfão:
  - a hierarquia de assuntos tem no máximo 4 níveis
    (área → tópico → técnica → variação);
  - todo nó que não é área tem pai;
  - toda referência (`replaced_by`, mapeamento) aponta para um nó que
    existe.

  *Test:* `validate.test.ts` › "validator given a reference to a missing
  node reports an orphan", "validator given a hierarchy deeper than four
  levels reports it", "flattened nodes record the parent and the level";
  `src/taxonomy/validate.prop.test.ts` › "any generated well-formed
  taxonomy is valid", "removing a referenced node makes the taxonomy
  invalid".
- **AC-4** — Os mapeamentos cobrem as 37 tags do Codeforces e as 18
  categorias do CSES, e só apontam para nós existentes e não obsoletos. As
  tags que não dizem nada sobre o assunto (`*special`, "Additional
  Problems") mapeiam explicitamente para a lista vazia. O AtCoder Problems
  não expõe tags de tópico (ver *Log*), então a seção dele começa vazia.
  *Test:* `taxonomy-file.test.ts` › "every codeforces tag is mapped",
  "every cses category is mapped"; `validate.test.ts` › "validator given a
  mapping to a missing or deprecated node reports it";
  `src/taxonomy/taxonomy.test.ts` › "external tag maps to taxonomy nodes".
- **AC-5** — Ids estáveis: `data/taxonomy-ids.txt` é a lista append-only
  de todos os ids que já existiram. Todo id dessa lista existe na
  taxonomia (talvez como obsoleto) e todo nó da taxonomia está na lista.
  Um nó obsoleto aponta para um substituto que não é obsoleto.
  *Test:* `taxonomy-file.test.ts` › "every id ever published still
  exists", "every node is registered in the id lock";
  `validate.test.ts` › "validator given a deprecated node without a live
  replacement reports it".
- **AC-6** — `lubu taxonomy [--dimension subject|idea|pitfall]` imprime a
  árvore (id e nome, recuada por nível), para revisar sem abrir o YAML.
  *Test:* `src/cli/program.test.ts` › "taxonomy command prints the subject
  tree indented by level", "taxonomy command filtered by dimension prints
  only that dimension"; `src/taxonomy/taxonomy.test.ts` › "render tree
  indents children under their parent".
- **AC-7** — A migração inicial cria as tabelas `contest`, `problem`,
  `participation`, `attempt`, `agent_run`, `problem_label`, `evaluation`,
  `skill_estimate` e `plan_item`, com as colunas que os tipos do Kysely
  declaram. Migrar para baixo deixa o banco sem tabelas do lubu.
  *Test:* `src/store/migrations.test.ts` › "migrating up creates every
  table with the declared columns", "migrating down removes every table".
- **AC-8** — O banco garante as regras do modelo:
  - chaves estrangeiras ligadas;
  - veredicto, origem, papel e confiança dentro do domínio;
  - o hash e o caminho do código andam juntos;
  - todo dado de agente aponta para um `agent_run` (agente, modelo, versão
    do prompt e data);
  - a importação do comp não duplica (problema + hash do código);
  - uma submissão externa não duplica (origem + id externo).

  *Test:* `migrations.test.ts` › "foreign keys are enforced", "attempt
  with an unknown verdict is rejected", "attempt with a hash but no path
  is rejected", "comp attempt with the same problem and code hash is
  rejected", "external submission imported twice is rejected", "agent
  label without an agent run is rejected", "label confidence outside
  (0, 1] is rejected".
- **AC-9** — O diagrama das entidades e a descrição de cada tabela estão
  em [[Modelo de dados]], e as convenções da taxonomia em [[Taxonomia]].
  *Prova:* as notas.

## Out of scope

- Importar qualquer coisa (T02, T04, T05).
- Gravar o código no disco (o armazém por hash fica com a T02; aqui só o
  formato do caminho é decidido).
- Classificar problemas com agente (T08) e calcular habilidades (T09).
- A resolução do diretório de dados (`LUBU_HOME`): decidida no
  ADR-T03-2, implementada na T02, que é a primeira a gravar.

## Files owned

- `data/taxonomy.yaml`, `data/taxonomy-ids.txt`
- `src/taxonomy/*.ts` e testes
- `src/store/*.ts`, `src/store/migrations/*.ts` e testes
- `src/cli/program.ts`, `src/cli/program.test.ts` (comando `taxonomy`)
- `vitest.config.ts` (limiares das pastas novas), `package.json` e
  `pnpm-lock.yaml` (dependência `yaml`, ADR-T03-1)
- `docs/architecture/Taxonomia.md`, `docs/architecture/Modelo de dados.md`
- `docs/decisions/ADR-T03-1 …`, `docs/decisions/ADR-T03-2 …`, `docs/decisions/ADR-T03-3 …`
- `AGENTS.md` (o mapa de pastas ganhou `data/` e o comando `lubu taxonomy`;
  ver *Log*)

## Subtasks (one commit each)

- [x] spec — `docs(T03): specify taxonomy and data model acceptance criteria`
- [x] tests — `test(T03): add failing tests for taxonomy and data model`
- [x] models — `feat(T03): add taxonomy and database types`
- [x] behaviour — `feat(T03): implement taxonomy, its validator and the initial migration`
- [x] quality — `chore(T03): pass lint, format and coverage ratchet`
- [x] docs — `docs(T03): record taxonomy and data model log`

## Notas para o batch

- **Tamanho:** L. O grosso é escrever a taxonomia (conteúdo) e as
  restrições do banco.
- **Bloquear se:** sempre para no `review`, porque o dono revisa a
  taxonomia antes de ela crescer.
- **Fatia menor aceitável:** a taxonomia com os testes (AC-1 a AC-6) e o
  banco depois.

## Log

- 2026-11-26 — **AtCoder sem tags.** A API do AtCoder Problems não expõe
  tags de tópico, só dificuldade e o tipo do contest; as listas de tags que
  existem são de sites comunitários, que não consegui confirmar. A seção
  `atcoder` dos mapeamentos começa vazia (ADR-T03-1), e a T04 decide entre
  uma fonte comunitária e o classificador (T08).
- 2026-11-26 — **Tamanho da taxonomia.** O primeiro rascunho tinha 343
  nós, acima dos 150–250 pedidos. Enxugado para 249:
  - tirei as técnicas que só repetiam o tópico (as variações subiram para
    técnicas);
  - cortei variações raras ou que se sobrepunham a outro nó;
  - fundi ideias e armadilhas repetidas.

  Ficaram 205 assuntos (10 áreas, 53 tópicos, 103 técnicas e 39
  variações), 24 ideias e 20 armadilhas. A mensagem do commit `2e807cc`
  diz "206 subjects"; o certo é 205. O commit não foi reescrito.
- 2026-11-26 — **Tipos das colunas de domínio.** Ficaram como `string` nos
  tipos do Kysely, com os domínios checados pelo banco (`CHECK`) e
  expostos como enums zod em `src/store/schema.ts` para validar entradas.
  Assim os testes conseguem inserir valores inválidos de propósito sem
  cast. Isso segue o ADR-T03-2.
- 2026-11-26 — **Fora do plano em *Files owned*:** `AGENTS.md`, para pôr
  `data/` no mapa de pastas e documentar `lubu taxonomy`. Os
  `src/taxonomy/index.ts` e `src/store/index.ts` vazios da fundação foram
  removidos, substituídos pelos módulos reais.
- 2026-11-26 — **Qualidade.** O `pnpm check` pegou um cast inválido que os
  testes não pegavam (o Vitest não checa tipos). A cobertura pediu testes
  dos ramos de erro do leitor e do banco
  (`src/taxonomy/load.test.ts`, `src/store/db.test.ts`), escritos no passo
  de qualidade. Limiares novos: `src/store/**` e `src/taxonomy/**` a 100%.
- 2026-11-26 — Gates: `pnpm check` verde (15 arquivos, 64 testes),
  `pnpm coverage` 100% em tudo, `pnpm test:fuzz` verde.
- 2026-11-26 — Na revisão, o dono perguntou como fica um problema com mais
  de um tópico. As regras de uso dos rótulos viraram o
  [[ADR-T03-3 Several labels per problem]], aceito pelo dono:
  - até 3 primárias por dimensão e por fonte;
  - tags de judge sempre secundárias;
  - precedência `manual` > `agent` > `judge-tag` no conjunto efetivo;
  - crédito do modelo de habilidade pesado por papel e confiança.

  Só documentação: o banco não mudou, e as regras são aplicadas por quem
  grava rótulos (T04, T08, `lubu fix`).
- 2026-11-26 — Integrada na `main` com aprovação do dono. A taxonomia foi
  aceita como está (249 nós, `bitmasks` → `bit-manipulation`, `hashing` →
  hash de strings e hash aleatório). A fonte de tags do AtCoder fica para
  a T04 decidir.

