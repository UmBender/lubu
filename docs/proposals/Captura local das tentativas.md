---
title: Captura local das tentativas
task: "[[T04 Metadados dos judges]]"
date: 2026-11-26
status: decided
tags: [proposal]
---

# Captura local das tentativas

O ADR-T04-2 trata a API do judge como a fonte das tentativas: o
`lubu sync judges` cria uma tentativa por submissão, com o veredicto e
pouco mais. Isso serve para o **passado**, mas é um teto baixo para o
**futuro**:

- só funciona onde há API estável (CF e AtCoder); gempro, vjudge,
  CodeChef, USACO, Kattis, contests presenciais e listas ficam sem nada;
- um WA da API diz "errou no teste 3", não **por que** errou, o que mudou
  até o AC, quanto tempo levou nem se houve dica;
- se o `lubu submit` também gravar a tentativa, a mesma submissão vira
  duas (`submit` e `cf-api`).

A proposta inverte a relação: **depois que eu começo a usar o lubu, a
tentativa registrada por mim é a fonte da verdade**, com muito mais
informação do que o veredicto, e funciona sem rede. A API vira só
**enriquecimento** (confirma o veredicto, completa tempo, memória e teste,
guarda o id) e **histórico** (o que aconteceu antes de eu começar, ou o
que esqueci de registrar).

Peço ao dono: um veredicto por ideia e as respostas de *Decisões para o
dono*. O que for aceito entra na spec da T06 (e numa task nova, se o
corte da T06 ficar grande) e num ADR que emenda o ADR-T04-2.

## Limites que toda ideia respeita

- **Sem rede e sem agente no caminho da captura.** Registrar uma
  tentativa nunca espera uma API nem o `claude -p`.
- **Não atrapalhar o contest.** Durante um contest, registrar custa no
  máximo um comando curto (meta: menos de 5 s e nenhuma pergunta
  obrigatória além do veredicto). O detalhe vem depois, no debrief.
- **Tudo opcional além do mínimo** (arquivo, problema, veredicto): um
  campo vazio não bloqueia nada.
- **ADR-0003.** O meu código e as minhas notas entram no banco. O
  enunciado não entra (só link e resumo), nem código de colegas. Os casos
  de teste do judge são do judge: ver a decisão 4.
- **Determinismo.** Tempo pelo `Clock`; as sessões e os intervalos são
  testáveis com `manualClock`.
- **ADR-T03-3.** Uma causa informada por mim é fonte `manual`, que vale
  mais que `agent` e `judge-tag`.

## Como as ideias são pontuadas

- **Valor** 1–5 para quem usa.
- **Custo** = tamanho (S 1, M 2, L 4) + risco para o objetivo do projeto
  (baixo 0, médio 1, alto 2).
- **Nota** = valor ÷ custo.

## Ranking

O dono preenche *Veredicto* com `accepted`, `later` ou `rejected`.

| # | Ideia | Valor | Tamanho | Risco | Custo | Nota | Veredicto |
|---|-------|-------|---------|-------|-------|------|-----------|
| 1 | C3 Ficha rica da tentativa | 4 | S | baixo | 1 | 4.00 | accepted |
| 2 | C5 Debrief depois do contest | 4 | S | baixo | 1 | 4.00 | accepted |
| 3 | C6 Captura sem digitar | 4 | S | baixo | 1 | 4.00 | accepted |
| 4 | C1 Local como fonte, API como reforço | 5 | M | baixo | 2 | 2.50 | accepted |
| 5 | C2 Sessão de trabalho no problema | 5 | M | baixo | 2 | 2.50 | accepted |
| 6 | C4 Causa da falha e o que consertou | 5 | M | médio | 3 | 1.67 | accepted |
| 7 | C7 Causa sugerida pelo agente | 3 | M | médio | 3 | 1.00 | later |
| 8 | C8 Execuções locais com `lubu run` | 4 | L | médio | 5 | 0.80 | later |

Veredictos do dono em 2026-11-26: o ranking foi aceito como está (C1–C6
`accepted`, C7 e C8 `later`).

## Lista curta recomendada

**C1, C2, C3, C4 e C5**, com C6 como requisito de usabilidade de todas.
C1 é a mudança de princípio (sem ela as outras duplicam dados); C2, C3 e
C4 são o "conjunto mais rico" que a API não dá; C5 é o que torna C4
viável sem atrapalhar o contest. C7 depende da T07, e C8 é grande:
`later`.

## Decisões para o dono

Decididas em 2026-11-26: o dono aceitou as seis recomendações abaixo.

1. **Data de corte.** A partir de quando a captura local vale como fonte?
   Recomendo: a data do primeiro `lubu submit`, gravada em
   `config.yaml` (`capture_since`). Antes dela, a API cria tentativas
   (histórico, como hoje); depois, uma submissão da API sem tentativa
   local vira tentativa marcada como **não capturada** (para o debrief
   perguntar por ela).
2. **Veredicto divergente** (registrei WA, o judge diz TLE). Recomendo:
   vale o do judge, o meu fica guardado e o debrief mostra a diferença.
3. **Causa obrigatória?** Recomendo: nunca obrigatória no `submit`; o
   debrief pergunta por toda falha sem causa, e "não sei" é resposta
   válida.
4. **Caso de teste que falhou.** Guardar a entrada, a saída esperada e a
   obtida ajuda muito a lembrar o erro, mas a entrada é do judge.
   Opções: (a) guardar só a minha descrição do caso ("n=1, todos
   iguais"); (b) guardar o arquivo localmente, fora do git, como o
   código; (c) guardar só quando o caso é meu (stress test, caso
   inventado). Recomendo (c) + (a).
5. **Corte da T06.** A T06 do roteiro já tem `submit`, inferência,
   veredictos e `lubu log`. Recomendo: T06 = C1, C2, C3 e C6; uma task
   nova (T12, "Debrief e causas") = C4 e C5, logo depois.
6. **ADR-T04-2.** Recomendo integrar a T04 como está (ela é correta para
   o histórico, e ainda não existe tentativa local para duplicar) e
   emendar o ADR-T04-2 na T06, quando a reconciliação (C1) for
   implementada.

## Ideias

## Núcleo

### C1 Local como fonte, API como reforço

- **Valor** — 5. Acaba com a duplicação e com a dependência de API; a
  tentativa de qualquer site tem o mesmo nível de detalhe.
- **Problema** — Hoje a API cria a tentativa. Com o `submit`, a mesma
  submissão existiria duas vezes, e sites sem API ficariam sem nada.
- **Em uso** — Nada muda no `submit`. O `lubu sync judges`, para cada
  submissão da API:
  1. se uma tentativa local tem o mesmo `external_id` (dado com
     `--submission <id>` ou colado da URL), completa-a;
  2. senão, procura uma tentativa local do mesmo problema, sem
     `external_id`, num intervalo curto (padrão ±10 min) e com veredicto
     compatível; achou uma só, vincula e completa;
  3. senão, se a submissão é anterior à data de corte, cria a tentativa
     `cf-api`/`atcoder-api` (histórico, como hoje); se é posterior, cria
     marcada como não capturada.
  "Completar" = `external_id`, tempo, memória, teste que falhou, veredicto
  oficial (decisão 2) e `verified_at`. Nunca apaga o que eu escrevi.
- **Tamanho** — M: o vínculo no sync, os campos novos e os testes de
  reconciliação (inclusive propriedade: sincronizar duas vezes não
  duplica nem desvincula).
- **Custo** — Execução: um `SELECT` por submissão; disco: desprezível;
  tokens: 0.
- **Risco** — baixo. Vínculo errado é possível no passo 2 (duas
  tentativas parecidas na mesma janela); por isso só vincula quando o
  candidato é único, e o `lubu log` mostra o vínculo.
- **Estende** — ADR-T04-2 (emenda).
- **Dependência** — Nenhuma.
- **Orçamentos** — Nenhum em risco.

### C2 Sessão de trabalho no problema

- **Valor** — 5. Tempo até o AC, tempo entre tentativas, desistências e
  uso de dica são os sinais mais fortes de habilidade que eu tenho, e
  nenhuma API dá isso.
- **Problema** — Uma tentativa isolada não diz se eu levei 5 min ou 2 h,
  nem se olhei o editorial.
- **Em uso** — `lubu start cf:2154B` (ou inferido pela pasta) abre a
  sessão; cada `submit` entra nela; `lubu hint` / `lubu editorial`
  marcam ajuda; `lubu stop [--gave-up|--paused]` fecha. O AC fecha
  sozinho. Sem `start`, o primeiro `submit` abre a sessão com o início
  desconhecido. Modo: `contest`, `virtual`, `practice` ou `upsolve`
  (inferido pela participação aberta, ou `--mode`).
- **Tamanho** — M: tabela `work_session` (problema, modo, participação,
  início, fim, desfecho, dicas), comandos e testes com `manualClock`.
- **Custo** — Execução: desprezível; disco: uma linha por sessão;
  tokens: 0.
- **Risco** — baixo. Esquecer o `stop` deixa sessões abertas: o debrief
  (C5) pergunta por elas, e uma sessão aberta há mais de 12 h fecha como
  `paused` sem tempo final.
- **Estende** — o modelo de dados do ADR-T03-2 (tabela nova por
  migração).
- **Dependência** — Nenhuma.
- **Orçamentos** — Nenhum em risco.

### C3 Ficha rica da tentativa

- **Valor** — 4. O veredicto vira contexto: o que eu testei, o quão
  confiante eu estava, o que o judge mostrou.
- **Problema** — "WA" sozinho não serve para estudar.
- **Em uso** — Campos opcionais do `submit`, todos com atalho:
  - `-t 3` teste que falhou, `--time`, `--memory`, `--msg` (erro de
    compilação, checker);
  - `--local samples|stress|none`: o que eu testei antes de enviar;
  - `--sure 1..5`: confiança antes de enviar (calibração: quantos
    "tenho certeza" deram WA);
  - `--case <arquivo>` só para caso meu (decisão 4);
  - `--note "..."`: uma linha livre.
  O código vai para o armazém por hash, e o `lubu log` mostra a diff
  entre tentativas consecutivas do mesmo problema.
- **Tamanho** — S: colunas novas ou tabela `attempt_detail`, flags e
  testes.
- **Custo** — Execução: desprezível; disco: o código de cada tentativa
  (já previsto); tokens: 0.
- **Risco** — baixo.
- **Estende** — Prompt 6 (T06).
- **Dependência** — Nenhuma.
- **Orçamentos** — Nenhum em risco.

### C4 Causa da falha e o que consertou

- **Valor** — 5. É a informação que alimenta as armadilhas no modelo de
  habilidade. Pelo ADR-T03-3, uma armadilha só recebe evidência
  negativa quando alguém aponta a causa; com a API, ninguém aponta.
- **Problema** — Hoje um WA conta contra as primárias do problema, mesmo
  quando o erro foi overflow ou ler errado o enunciado.
- **Em uso** — Para uma falha: `lubu why <tentativa> pit-overflow
  [--node dp-knapsack] [--note "..."]`, com autocompletar dos 20 nós de
  armadilha e dos assuntos; mais as causas fora da taxonomia que fazem
  falta, como "li errado", "ideia errada" e "não sei". Quando vem o AC,
  o lubu mostra a diff da última falha para o AC e pergunta "o que
  consertou?" (a mesma lista). A causa é `manual`, com confiança.
- **Tamanho** — M: tabela `attempt_cause` (tentativa, nó, fonte,
  confiança, nota), as causas extras na taxonomia (ADR que emenda o
  ADR-T03-1), o comando e os testes.
- **Custo** — Execução: desprezível; disco: desprezível; tokens: 0.
- **Risco** — médio. Se registrar a causa for chato, ninguém registra:
  depende do C5 e do C6 para ter atrito baixo.
- **Estende** — ADR-T03-3 (crédito das armadilhas), taxonomia.
- **Dependência** — Nenhuma.
- **Orçamentos** — Nenhum em risco.

### C5 Debrief depois do contest

- **Valor** — 4. Separa a captura rápida (durante) da rica (depois), que
  é o que permite pedir mais sem atrapalhar.
- **Problema** — Durante o contest não dá para pensar na causa de um WA.
- **Em uso** — `lubu review` (ou sozinho ao fechar uma participação)
  percorre o que ficou pela metade: falhas sem causa, ACs sem "o que
  consertou", sessões abertas, submissões da API não capturadas (C1) e
  veredictos divergentes (decisão 2). Uma pergunta por vez, com a diff
  ao lado, Enter pula.
- **Tamanho** — S: consultas das pendências e um laço interativo
  testado com entrada simulada.
- **Custo** — Execução: desprezível; disco: 0; tokens: 0.
- **Risco** — baixo.
- **Estende** — C1, C2, C4.
- **Dependência** — Nenhuma.
- **Orçamentos** — Nenhum em risco.

### C6 Captura sem digitar

- **Valor** — 4. Sem isso, nenhuma das outras é usada em contest.
- **Problema** — Digitar `--problem cf:2154B` a cada envio é inviável.
- **Em uso** — O problema vem da sessão aberta (C2), da pasta (as regras
  de layout do importador) ou do último problema usado; o veredicto pode
  ser uma tecla (`lubu submit a.cpp` pergunta `[a]c [w]a [t]le …`); um
  alias de shell (`ls a.cpp wa 3`). Confirmação só quando a inferência
  é ambígua.
- **Tamanho** — S: reusa `classifyPath` e a gramática da T02.
- **Custo** — Execução: desprezível; disco: 0; tokens: 0.
- **Risco** — baixo.
- **Estende** — Prompt 6 (T06).
- **Dependência** — Nenhuma.
- **Orçamentos** — Nenhum em risco.

## Depois

### C7 Causa sugerida pelo agente

- **Valor** — 3. O agente lê a diff WA→AC e propõe a causa; eu confirmo
  com uma tecla no debrief.
- **Problema** — Reduz ainda mais o atrito do C4.
- **Em uso** — No `lubu review`, a pergunta já vem com a sugestão.
- **Tamanho** — M, sobre o runner da T07 (schema zod, cache por hash).
- **Custo** — Execução: segundos por falha; disco: `agent_run`; tokens:
  uma chamada curta por par de tentativas.
- **Risco** — médio: sugestão errada aceita sem ler. Fica como `agent`
  até eu confirmar.
- **Estende** — T07.
- **Dependência** — T07.
- **Orçamentos** — Tokens.

### C8 Execuções locais com `lubu run`

- **Valor** — 4. Compila e roda as amostras; uma amostra falhando é uma
  tentativa local (não enviada), o que mostra erros pegos antes do
  judge.
- **Problema** — Hoje só vejo o que foi enviado.
- **Em uso** — `lubu run a.cpp` em vez do comando de compilar.
- **Tamanho** — L: compilação, amostras (de onde, sem guardar o
  enunciado), sandbox e tempo limite.
- **Custo** — Execução: a do programa; disco: logs; tokens: 0.
- **Risco** — médio: mexe no fluxo de trabalho de todo dia.
- **Estende** — T07 (verificação real).
- **Dependência** — Possivelmente nenhuma.
- **Orçamentos** — Nenhum.
