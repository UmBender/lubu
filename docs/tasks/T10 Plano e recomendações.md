---
id: T10
title: Plano e recomendações
status: ready
wave: 0
branch: task/T10-study-plan
depends_on: [T09]
adrs: [ADR-T03-2, ADR-T09-1]
feature:
tutorial:
tags: [task]
---

# T10 Plano e recomendações

## Goal

Existe o comando `lubu plan`. Ele monta um plano de estudos a partir do
modelo de habilidade (T09): **upsolve** dos contests, **tópicos fracos**,
**revisão espaçada** e **problemas novos**. Cada item vem com a
justificativa ("por quê este, agora") e fica em `plan_item`. O item é
marcado como feito sozinho quando aparece um AC no problema (pelo
`sync judges` ou pelo comp). O plano se ajusta quando o modelo muda.

> **Rascunho.** A nota foi escrita antes da revisão da T09, e as
> perguntas abaixo são do dono. A spec preliminar mostra o que eu
> recomendo para cada uma. A branch só nasce depois que a T09 estiver
> `done` e as perguntas tiverem resposta.

## Perguntas para o dono

1. **Que tipos de item e em que proporção?** Recomendo um plano de
   **10 itens**: 4 de upsolve, 3 de tópico fraco, 2 de revisão e 1
   problema novo, trocável em `config.yaml` (`plan: {size, mix}`).
2. **Qual estimativa vale para escolher a dificuldade?** A de prática
   (a que a T09 grava) ou a de contest (prática − Δ, ver
   [[Calibração do modelo de habilidade]])? Recomendo a de contest para
   upsolve e a de prática para os outros tipos.
3. **Faixa do upsolve:** problemas com rating de contests do CF de que
   participei, nunca resolvidos, até **estimativa + 300**. Hoje são 282
   problemas perdidos, 130 deles até 2200. Ordem: contest mais recente
   primeiro e, dentro dele, a letra. Ou prefere os de rating mais
   próximo da estimativa?
4. **O que é um tópico fraco?** Recomendo: um nó com pelo menos 10
   problemas cuja estimativa fica pelo menos 1 incerteza abaixo da do pai
   (ou da global, para uma área), escolhendo os 3 mais fracos. Para cada
   um, 1 problema do CF não tentado em estimativa + 100 do nó (com as
   regras de escolha da T09: contest recente, um problema uma vez só).
   Valem também os problemas do CSES da seção que mapeia para o nó?
5. **O que é "revisão" nos seus dados?** Ainda não há "resolvi com
   editorial" nem "lembro da ideia". Duas opções:
   - (a) **refazer** problemas resolvidos com WA antes do AC, ou de
     rating acima da estimativa, em intervalos de 7, 21, 60 e 180 dias
     depois do AC;
   - (b) **reler** a minha solução (sem codar) e responder "lembrei da
     ideia?", o que pede um registro novo (T12 *Debrief e causas*).

   Recomendo a (a) agora e a (b) quando a T12 existir.
6. **Um plano por vez ou um diário?** Recomendo que `lubu plan` mostre
   os pendentes. `lubu plan --new` expira o que sobrou (`expired`) e gera
   um plano novo. `lubu plan --skip <id>` marca um item como `skipped`.
   Sem agenda diária.
7. **Problemas novos fora do banco.** O `plan_item.problem_id` aponta
   para `problem(id)`, mas os problemas sugeridos vêm do catálogo
   (`catalog_problem`). Recomendo criar a linha em `problem`
   (`metadata_source = 'codeforces'`) quando o item for criado. Assim não
   há migração, e o problema já fica pronto para receber tentativas.

## Spec preliminar (com as recomendações acima)

### Números de partida (banco de desenvolvimento, 2026-11-27)

- 282 problemas perdidos em contests do CF (75 até 1900, 130 até 2200).
- 19 problemas tentados (WA/TLE/MLE/RE) e nunca resolvidos.
- 1 046 problemas resolvidos sem nenhum AC nos últimos 6 meses
  (candidatos à revisão).
- A T09 dá estimativas para 183 nós; 42 têm sugestões do CF.

### Módulos

- `src/plan/candidates.ts` — candidatos de cada tipo (funções puras sobre
  o que o modelo e o banco já leem).
- `src/plan/select.ts` — mistura, prioridade, desempate estável e um
  problema uma vez só no plano.
- `src/plan/reason.ts` — a justificativa de cada item, em texto curto e
  determinístico. Exemplos:
  - upsolve: "upsolve de <nome do contest>, que fiz ao vivo em <data>;
    rating 1900 = estimativa de contest + 150";
  - tópico fraco: "`dsu` 1850 ± 120, 1,6 incerteza abaixo de
    `data-structures`".
- `src/plan/store.ts` — gravar, expirar e marcar como feito
  (`completed_by_attempt_id` = o primeiro AC depois de `created_at`).
- `src/cli/program.ts` — `lubu plan [--new] [--skip <id>] [--report]`.

### Critérios (rascunho)

- **AC-1** — Candidatos de upsolve: só problemas de contests com
  participação, com rating, nunca resolvidos, até o limite da pergunta
  3, na ordem combinada.
- **AC-2** — Tópicos fracos pela regra da pergunta 4, com o problema
  escolhido pelas regras de sugestão da T09.
- **AC-3** — Revisão pela regra da pergunta 5 (a), com os intervalos
  contados a partir do AC.
- **AC-4** — A mistura respeita `size` e `mix`; quando falta candidato
  de um tipo, a vaga vai para o tipo seguinte; nenhum problema se repete.
- **AC-5** — Toda linha tem `reason` não vazio e explica o item com os
  números do modelo.
- **AC-6** — `--new` expira os pendentes e grava o plano novo; um AC no
  problema depois de `created_at` marca o item como `done`, com
  `completed_by_attempt_id`; `--skip` marca `skipped`.
- **AC-7** — Determinismo: o mesmo banco e o mesmo relógio dão o mesmo
  plano (propriedade: gerar duas vezes com `--dry-run` dá o mesmo).
- **AC-8** — `lubu plan` liga tudo; execução real com a conferência do
  dono no *Log*.

## Out of scope

- Agente escrevendo justificativas ou escolhendo problemas: a T10 é
  determinística.
- Agenda e lembretes.
- Dificuldade de gempro e `local:` (T13); até lá eles não entram no
  plano.
- "Reler e lembrar a ideia" (depende da T12).

## Files owned

- `src/plan/**` (o `src/plan/index.ts` vazio da fundação sai)
- `src/skills/recommend.ts` (se as regras de escolha forem
  compartilhadas)
- `src/store/config.ts` e teste (`plan: {size, mix}`)
- `src/cli/program.ts`, `src/cli/program.test.ts`
- `vitest.config.ts` (limiar de `src/plan/**`)
- `AGENTS.md` (o comando `lubu plan`)
- `docs/decisions/ADR-T10-1 …`

## Subtasks (one commit each)

- [ ] spec — `docs(T10): specify study plan acceptance criteria`
- [ ] tests — `test(T10): add failing tests for the study plan`
- [ ] models — `feat(T10): add plan types and signatures`
- [ ] behaviour — `feat(T10): implement lubu plan`
- [ ] quality — `chore(T10): pass lint, format and coverage ratchet`
- [ ] docs — `docs(T10): record study plan log`

## Notas para o batch

- **Tamanho:** M. O grosso é a seleção e a marcação de feitos.
- **Bloquear se:** as perguntas 1 a 7 não tiverem resposta, ou a T09 não
  estiver `done`.
- **Fatia menor aceitável:** só upsolve e tópicos fracos (AC-1, AC-2,
  AC-4 a AC-8).

## Log

- 2026-11-27 — Rascunho escrito durante a revisão da T09, com as
  perguntas para o dono e as recomendações.
