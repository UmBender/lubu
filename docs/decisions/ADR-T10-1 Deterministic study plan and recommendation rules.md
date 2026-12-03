---
id: ADR-T10-1
title: Deterministic study plan and recommendation rules
status: accepted
kind: decision
date: 2026-11-27
task: T10
builds_on: [ADR-T03-2, ADR-T09-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T10-1 Deterministic study plan and recommendation rules

## Context

Com o modelo de habilidade da T09 ([[ADR-T09-1 Skill model on the Codeforces rating scale]]), o `lubu` já estima a habilidade global e por nó da taxonomia na escala de rating do Codeforces e mantém o catálogo público do Codeforces e do CSES em `catalog_problem`. Falta transformar esse estado em um plano de estudos concreto em `plan_item` pelo comando `lubu plan`, sem depender de rede nem de agente de IA e sem precisar de migração de banco.

## Decision

### Composição, configuração e versionamento

- O plano padrão tem **10 itens** na mistura **4 upsolve, 3 tópico fraco (`weak-topic`), 2 revisão (`review`) e 1 problema novo (`new-problem`)**, configurável em `<dados>/config.yaml` sob `plan: { size, mix, contestOffset }`.
- `generator_version = 1` em `plan_item`. Alterar as regras de geração abaixo pede uma nova versão e um ADR que emende este.
- Quando falta candidato de um tipo, a vaga passa para o tipo seguinte na ordem da mistura (`upsolve` → `weak-topic` → `review` → `new-problem`); se ainda restarem vagas até `size` ao fim da passagem, uma segunda passagem na mesma ordem preenche o restante com candidatos ainda não usados.
- Nenhum problema aparece duas vezes no mesmo plano.
- Desempate estável final em todas as ordenações: `problem_id` crescente (ASCII).

### Estimativas de prática e de contest

- O plano calcula as estimativas em memória com o modelo da T09 (`computeSkills(..., { dryRun: true })`) para o estado atual do banco e do relógio, sem gravar retrato em `skill_estimate`.
- **Upsolve** usa a **estimativa de contest** = `estimativa global de prática − Δ`, com **Δ = 120** configurável (`plan.contestOffset`, padrão `120`, vindo da calibração da T09). Recalibrar Δ automaticamente fica fora de escopo.
- **Tópico fraco**, **revisão** e **problema novo** usam as estimativas de prática (do nó para tópico fraco; global para revisão e problema novo).
- Problemas de `gempro`, `local:` e `dmoj` (sem dificuldade na escala do CF até a T13) ficam fora do plano.

### Candidatos por tipo

1. **Upsolve (`upsolve`):**
   - Problemas com rating do Codeforces pertencentes a contests do CF com participação minha (`mode` em `live` ou `virtual`, excluindo `practice`), nunca resolvidos (nenhum `AC` em `attempt`), com `rating ≤ estimativa de contest + 300`.
   - Ordem: contest com participação mais recente primeiro (`started_at` da participação, fallback `contest.starts_at`, depois número do contest decrescente), depois letra do problema (`idx` crescente) e `problem_id` crescente.
2. **Tópico fraco (`weak-topic`):**
   - Nós da dimensão `subject` com `evidence ≥ 10` e estimativa pelo menos **1 incerteza** abaixo do pai (ou da estimativa global, para uma área): `(valor_pai − valor_nó) / incerteza_nó ≥ 1`.
   - Ordenados pelo déficit em incertezas decrescente (desempate: déficit absoluto decrescente, `node_id` crescente). Na mistura padrão (`3`), entram os 3 mais fracos com problema disponível.
   - Para cada nó fraco, escolhe-se 1 problema ainda não tentado próximo de `estimativa_nó + 100` (alvo arredondado à centena e limitado a [800, 3500], tolerância de ±100 pontos, preferindo acerto exato e depois menor distância).
   - **CF primeiro** (regras de sugestão da T09: contest mais recente, mais resolvido, letra); **fallback CSES** (problema não tentado do CSES cuja seção mapeia para o nó ou descendente, usando o rating estimado pela T09 dentro da mesma faixa de ±100, mais próximo do alvo e depois mais resolvido) **só quando não há problema do CF na faixa**.
   - Cada problema entra no máximo uma vez; problemas já reservados para upsolve são evitados ao escolher o problema do nó fraco.
3. **Revisão espaçada (`review`):**
   - Problemas resolvidos com dificuldade conhecida na escala do CF (`cf`, `atcoder` ou `cses`) que tiveram **pelo menos uma falha (WA/TLE/MLE/RE/PE) antes do AC inicial** ou que têm **rating acima da estimativa global de prática**, e possuem data de AC conhecida.
   - Intervalos de **7, 21, 60 e 180 dias** a partir do AC. Um novo AC após o vencimento do estágio atual (ou vinculado a um `plan_item` de revisão concluído) avança para o intervalo seguinte; após os 4 intervalos o problema sai da fila.
   - Só entram problemas vencidos (`now ≥ due_at`). Ordem: vencimento mais recente primeiro (`due_at` decrescente, desempate `problem_id` crescente), para priorizar revisões recém-vencidas (7/21/60/180 dias) sobre um backlog histórico de anos.
4. **Problema novo (`new-problem`):**
   - Um problema do catálogo do CF não tentado próximo de `estimativa global de prática + 100` (alvo arredondado à centena, faixa ±100, exato primeiro, depois menor distância), contest mais recente primeiro (regras da T09), preferindo problemas cujos nós mapeados não sobrepõem os tópicos fracos já escolhidos no plano.

### Ciclo de vida, justificativa e catálogo

- Toda linha de `plan_item` recebe `reason` não vazio, determinístico e em texto curto citando os números do modelo (contest/data/rating/delta no upsolve; nó/estimativa/incerteza/sigmas abaixo do pai no tópico fraco; intervalo/data/motivo/estimativa na revisão; rating/estimativa/tópico no problema novo).
- **Sem migração de banco:** quando um item sugerido vem de `catalog_problem` e ainda não existe em `problem`, a linha em `problem` é criada no momento da gravação do plano com `metadata_source = 'codeforces'` (ou `'cses'`), vinculando `contest_id` apenas quando o contest já existe na tabela `contest` (senão `null`, preenchido no próximo `lubu sync judges`).
- `lubu plan` reconcilia conclusões e lista os itens `pending`. Um item `pending` vira `done` automaticamente quando existe um `AC` em `attempt` para o seu `problem_id` com data (`submitted_at`, ou `created_at` se `submitted_at` for nulo) estritamente posterior a `plan_item.created_at`, gravando o primeiro `AC` em `completed_by_attempt_id` e sua data em `completed_at`.
- `lubu plan --new` reconcilia conclusões, expira os pendentes restantes (`status = 'expired'`) e grava um novo plano.
- `lubu plan --skip <id>` marca o item pendente como `skipped`.
- `lubu plan --dry-run` calcula e exibe o plano sem alterar o banco; `--report` exibe também a contagem de candidatos por tipo.

## Alternatives considered

- **Ler apenas a tabela `skill_estimate` em vez de recalcular com a T09** — `skill_estimate` não guarda a estimativa global nem o ajuste do CSES, e ficaria defasada se o usuário sincronizasse tentativas sem rodar `lubu skills` antes.
- **Ordenar revisões vencidas pela mais antiga (`due_at` crescente)** — em um banco com anos de histórico, preencheria todas as vagas com problemas resolvidos há 3–5 anos e nunca mostraria revisões recém-vencidas de 7 ou 21 dias.
- **Revisão por releitura ("lembrei da ideia?")** — exige um registro novo de debrief e aguarda a T12.
- **Criar uma tabela separada ou FK opcional para `catalog_problem`** — exigiria migração e duplicaria a identidade de problema; criar a linha em `problem` já deixa o problema pronto para receber tentativas.

## Consequences

- `lubu plan` é 100% determinístico, offline e idempotente em `--dry-run`, e se ajusta sozinho quando entram novas tentativas ou participações.
- O `problem` criado a partir do catálogo para um problema do CF de contest desconhecido nasce com `contest_id = null` até o próximo `lubu sync judges`, preservando integridade referencial sem criar contests fictícios.
- A opção `--report` expõe os tamanhos de cada fila de candidatos para ajustar `plan.size`, `plan.mix` e `plan.contestOffset` conforme necessário.

## Rollback plan

Reverter os commits da T10: `src/plan/` volta ao stub vazio, `src/store/config.ts` remove o bloco `plan`, `src/cli/program.ts` remove o subcomando `plan` e `vitest.config.ts` remove o limiar de `src/plan/**`. Nenhuma migração foi adicionada. Um ADR `kind: rollback` registra a reversão.
