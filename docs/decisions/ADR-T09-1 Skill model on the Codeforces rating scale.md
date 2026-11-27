---
id: ADR-T09-1
title: Skill model on the Codeforces rating scale
status: accepted
kind: decision
date: 2026-11-26
task: T09
builds_on: [ADR-T03-2, ADR-T03-3, ADR-T04-1, ADR-T08-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T09-1 Skill model on the Codeforces rating scale

## Context

A T09 precisa de uma estimativa de habilidade por nó da taxonomia que eu
consiga conferir. Os problemas vêm de vários judges com escalas
diferentes (rating do CF, dificuldade do AtCoder Problems, nenhuma no
CSES, no gempro e nos `local:`), e quase tudo o que tenho é AC (1 343
problemas resolvidos contra 21 tentados sem AC). Os rótulos de agente da
T08 são muitos e às vezes genéricos (`implementation` é a primária mais
comum). A ADR-T03-3 fixou a estrutura do crédito e deixou os números para
a T09. As respostas do dono estão na nota da T09.

## Decision

### Escala e modelo

- A estimativa é um número na **escala de rating do CF**, com o modelo
  logístico da escala: `P(resolver) = 1 / (1 + 10^((d − s)/400))`.
- Cada nó tem a estimativa MAP com prior gaussiano, por Newton, e a
  incerteza é o desvio da aproximação de Laplace
  (`1/√(informação + 1/σ²)`).
- Prior em dois passos: uma estimativa global com todos os problemas
  (prior N(1500, 500²)) e, para cada nó, prior N(global, 300²).
- `model_version = 1` em `skill_estimate`. Mudar qualquer número abaixo
  é uma versão nova do modelo, registrada num ADR que emenda este.

### Dificuldade de cada site

- **CF:** o rating, confiabilidade 1,0.
- **AtCoder:** a dificuldade exibida do AtCoder Problems, convertida por
  uma tabela linear por partes, confiabilidade 0,8. Não há conversão
  oficial; a tabela segue como os problemas C–F do ABC costumam se
  comparar com o CF:

  | AtCoder | 0 | 400 | 800 | 1200 | 1600 | 2000 | 2400 | 2800 |
  |---|---|---|---|---|---|---|---|---|
  | CF | 800 | 1100 | 1400 | 1650 | 1900 | 2150 | 2400 | 2700 |

  Acima de 2800, inclinação 0,75.
- **CSES:** `a + b·ln(resolvedores) + 300 + deslocamento(seção)`, com
  `a` e `b` ajustados por mínimos quadrados no catálogo do CF (rating ×
  `ln(solvedCount)`) e o deslocamento de evasão
  `0,5 · b · ln(topo do CSES / topo da seção)`, em que "topo" é o maior
  número de resolvedores. A população do CSES resolve mais problemas por
  usuário que a do CF, então o mesmo número de resolvedores indica um
  problema mais difícil (+300; sem ele, DP saía com mediana 841). Menos
  gente chega às seções do fim, então os resolvedores ali subestimam a
  facilidade; como essas seções também são de fato mais difíceis, a
  correção vale pela metade (sem ela, Counting saía com mediana 3169).
  Confiabilidade 0,6.
- **Gempro, `local:`, dmoj:** sem dificuldade nesta versão; não entram na
  estimativa.
- Tudo limitado a [800, 3500].

### Observações

- Um resultado por problema (resolvido ou não). AC presumido e AC do
  judge se fundem, com a data mais confiável.
- Resolvido: `y = 1` com o peso de sucesso, mais `y = 0` com o peso de
  falha × 0,25 por falha antes do AC (até 0,75).
- Não resolvido: `y = 0` com o peso de falha × 1.
- **Perdido num contest:** um problema com rating de um contest do CF em
  que tenho participação (ao vivo ou virtual) e que nunca tentei conta
  `y = 0` com peso × 0,5, na data da participação. Sem isso, com quase só
  AC (1 030 contra 21), a estimativa global ficava em 2000 com o meu
  rating em 1797. Ele não tem rótulos de agente; as tags do CF dele,
  mapeadas pela taxonomia, contam como primárias de confiança 1 só para
  dividir a falha (exceção à regra da ADR-T03-3 de que tag de judge é
  secundária, porque é a única informação do problema).
- WA, TLE, MLE, RE e PE são falhas; CE e UNKNOWN não contam.
- Recência: × `2^(−idade/182,5 dias)`; sem data, × 0,5.
- Sem peso por modo de contest.

### Crédito (os números que a ADR-T03-3 deixou para a T09)

- Peso de um rótulo: `papel × confiança × nível`, com papel 1/0,3
  (primária/secundária, ADR-T03-3) e nível 0,3 (área), 0,6 (tópico),
  1,0 (técnica, variação e ideia).
- Ancestrais recebem × 0,5 por nível; nada desce para os filhos.
- No sucesso, cada nó fica com o maior valor dos rótulos que chegam a
  ele; na falha, só as primárias, divididas pela confiança, e as parcelas
  que chegam ao mesmo nó se somam.
- Armadilhas não recebem crédito até a T07.

### Catálogo

- A tabela `catalog_problem` (migração `0004`) guarda os metadados
  públicos de todo o problem set do CF e da lista do CSES (rating,
  resolvedores, seção, tags), gravados pelo `lubu sync judges`. É a base
  do ajuste do CSES e das três sugestões por nó, que servem só para eu
  conferir a estimativa.

## Alternatives considered

- **Taxa de acerto por nó, sem dificuldade** — com quase só AC, todo nó
  daria perto de 100%, sem dizer nada.
- **Glicko/TrueSkill com atualização sequencial** — depende da ordem das
  tentativas, e a data do comp é só um limite superior; o MAP em lote
  sobre observações com peso de recência é determinístico e mais simples
  de testar.
- **Ignorar o CSES** — perde 183 problemas, muitos de técnicas
  específicas.
- **Só o ajuste com o deslocamento, sem o +300** — foi a primeira versão;
  na execução real as seções do meio saíam baixas demais (DP 841, Grafos
  1000).
- **Só o ajuste com o +300, sem o deslocamento** — as seções do fim saíam
  acima de 3000 e levavam a estimativa global para 2128.
- **Ancorar o prior global no rating do CF** — depende de um rating
  antigo; os problemas perdidos nos contests já trazem essa informação
  para cada nó.
- **AtCoder + 300 fixo** — ignora o achatamento da dificuldade do
  AtCoder Problems na parte de baixo.

## Consequences

- As estimativas são comparáveis entre nós e com os problemas do CF, e as
  sugestões permitem conferir uma estimativa na prática.
- Nós com pouca evidência ficam perto da estimativa global, com incerteza
  alta, em vez de virar 0 ou 100%.
- A tabela do AtCoder, o +300 e o deslocamento do CSES são heurísticas:
  o `--report` mostra o ajuste e, por seção, a mediana e o deslocamento
  para revisão.
- Os problemas perdidos dependem do catálogo do CF e das participações do
  `sync judges`; contests de outros sites ainda não contam.
- Problemas sem dificuldade (gempro, `local:`) não contam até uma task
  futura estimar a dificuldade deles.
- O `sync judges` passa a gravar uns 10 mil problemas do catálogo do CF a
  cada execução (dentro da transação da fonte).

## Rollback plan

Reverter os commits da T09: `src/skills/` volta a ser vazio, a migração
`0004` ganha uma migração nova que derruba `catalog_problem` (migrações
já publicadas não são apagadas), e o `sync judges` deixa de gravar o
catálogo. Um ADR `kind: rollback` registra a reversão.
