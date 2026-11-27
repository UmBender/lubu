---
title: Calibração do modelo de habilidade
task: "[[T09 Modelo de habilidade]]"
date: 2026-11-27
status: awaiting-verdicts
tags: [proposal]
---

# Calibração do modelo de habilidade

Antes de conferir os ratings da T09 com as sugestões, um teste
retroativo nos dados que já existem: para cada contest do CF de que
participei, recalculei o modelo **como ele estaria na véspera** (só
tentativas e participações anteriores) e comparei a chance prevista de
resolver cada problema do contest com o que de fato resolvi durante o
contest. O dono decide o que fazer com os números (seção *Decisões
pedidas*).

## Como foi feito

- Banco de desenvolvimento (cópia de `.lubu/lubu.db`, 2026-11-27),
  modelo v1 da ADR-T09-1, sem mudar código do `lubu`. O script está em
  `~/.local/share/lubu-analysis/backtest-T09.ts` (fora do repositório:
  dentro dele o lint o pegaria) e roda com
  `pnpm exec tsx ~/.local/share/lubu-analysis/backtest-T09.ts <cópia do banco>`.
- 103 participações do CF (81 ao vivo, 22 virtuais), de 2024-07 a
  2026-01 com catálogo; dois contests (cf:2198 e o gym cf:106796) não
  têm problemas no catálogo e ficaram de fora.
- 640 problemas com rating; "resolvido" = AC com a tentativa ligada à
  participação. Nenhum problema tinha sido tentado antes do contest.
- Dois preditores: o **global** (só a estimativa global) e o **por nó**
  (média das estimativas dos nós das tags do CF do problema, pesada pelo
  crédito; sem nó, a global).
- Métricas: Brier e log loss (menor é melhor), contra a taxa constante
  de acerto como base, e o **deslocamento** Δ que minimiza o log loss se
  a previsão usar `estimativa − Δ`.

## Resultados

| Conjunto | Problemas | Resolvidos | Base (Brier) | Global (Brier) | Por nó (Brier) | Δ global | Δ por nó |
|---|---|---|---|---|---|---|---|
| todos | 640 | 44,7% | 0,247 | 0,064 | 0,077 | +120 | +200 |
| ao vivo | 516 | 44,2% | 0,247 | 0,060 | 0,071 | +110 | +200 |
| virtual | 124 | 46,8% | 0,249 | 0,085 | 0,100 | +150 | +210 |

Com o melhor Δ, os dois chegam ao mesmo Brier (0,056) e log loss
(0,192).

**A escala bate com o rating do CF.** A estimativa global na véspera de
cada contest subiu de 1324 (2024-07) para 1795 (2026-01). O meu rating
do CF depois do contest de 2026-01-07 foi **1797**. Os 2012 de hoje
incluem os 10 meses de treino depois do último contest.

**O modelo ordena bem, mas é otimista no meio.** Por faixa de rating:

| Rating | n | Resolvidos | Previsto por nó | Previsto global |
|---|---|---|---|---|
| 800–999 | 147 | 98% | 99% | 98% |
| 1000–1199 | 59 | 95% | 95% | 93% |
| 1200–1399 | 62 | 69% | 87% | 83% |
| 1400–1599 | 60 | 50% | 72% | 64% |
| 1600–1799 | 48 | 15% | 47% | 37% |
| 1800–1999 | 48 | 6% | 26% | 18% |
| 2000–2199 | 37 | 8% | 13% | 8% |
| 2200+ | 179 | 0% | ≤ 5% | ≤ 3% |

Calibração do preditor por nó (sem Δ): onde ele prevê 30–80%, acertei
de 0% a 33%; nas pontas (abaixo de 10% e acima de 80%) ele acerta.

## Leitura

1. A escala global é boa: com o modelo da véspera, o número bate com o
   rating oficial do CF da época.
2. Em contest eu rendo cerca de **110–150 pontos abaixo** da estimativa
   global, e ~200 abaixo das estimativas por nó. É o efeito esperado:
   o modelo aprende com resolver "com tempo" (upsolve, prática), e o
   contest tem relógio.
3. **Os nós não melhoram a previsão de contest** além da global: sem Δ
   eles são piores (mais altos), e com Δ empatam. Em parte é porque os
   problemas de contest só têm as tags rasas do CF para escolher os nós;
   o teste não diz se os nós estão certos *entre si*, que é o que as
   sugestões vão conferir.
4. As estimativas por nó são, em média, mais altas que a global (prior
   puxando para a global, mas evidência quase toda de AC). Isso combina
   com o que a conferência de amanhã pode mostrar.

## Decisões pedidas

1. **Mostrar uma estimativa "de contest"** ao lado da de prática
   (estimativa − Δ, com Δ ajustado por este backtest a cada execução)?
   Barata e explicável; vira um campo novo no retrato.
2. **Puxar os nós mais para a global** (`NODE_PRIOR_SD` de 300 para
   ~200) para tirar o otimismo dos nós? Muda o modelo (v2) e precisa de
   ADR que emende a ADR-T09-1.
3. **Transformar o backtest num comando** (`lubu skills --backtest`),
   para cada versão nova do modelo ser medida do mesmo jeito? Viraria
   parte da T09 ou de uma task própria.
4. Nada disso agora: conferir as sugestões primeiro e voltar aqui.

## Conferência por tópico (pendente)

O teste retroativo confere a escala global, mas não se os nós estão
certos **entre si**. Essa conferência saiu da T09 (que foi integrada sem
ela) e fica aqui:

- rodar `lubu skills --dry-run` e, em alguns nós com bastante evidência
  (ex.: `implementation`, `greedy`, `dp`, `graphs`, `math`,
  `data-structures`), tentar as três sugestões de cada um;
- anotar por nó: a de baixo saiu com folga? a do meio saiu com esforço?
  a de cima não saiu sem ajuda?
- registrar o resultado aqui. Um nó que erra numa direção é a evidência
  para as decisões 1 e 2 acima, e qualquer número mudado vira o modelo
  v2, num ADR que emenda a ADR-T09-1.

| Nó | Estimativa | Abaixo | Na estimativa | Acima | Leitura |
|---|---|---|---|---|---|
| | | | | | |
