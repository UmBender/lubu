---
id: ADR-0002
title: Local-first, agents only through CLI with structured output
status: accepted
kind: decision
date: 2026-11-26
task:
builds_on: [ADR-0001]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-0002 Local-first, agents only through CLI with structured output

## Context

O lubu guarda o histórico de treino do dono e usa agentes de IA para
avaliar soluções e classificar problemas. O dono já paga e usa o Claude
Code e o Antigravity CLI, e não quer depender de serviço próprio, de
chaves de API nem de saída de agente sem formato.

## Decision

- **Tudo roda local.** Banco SQLite e armazém de código num diretório de
  dados local (fora do git); nenhum servidor, nenhuma conta nova.
- **Agentes só pela linha de comando**: `claude -p` e `agy -p`, chamados
  como subprocesso por um runner comum em `src/agents/`. Nada de SDK nem de
  chave de API no código.
- **Saída estruturada obrigatória.** Cada tipo de pedido tem um schema zod,
  convertido em JSON Schema e enviado no prompt. A resposta é validada;
  inválida é rejeitada (pode haver nova tentativa), nunca consertada no
  chute.
- **Proveniência.** Todo dado de agente é guardado com o agente, o modelo,
  a versão do prompt (um id versionado no código) e a data, para comparar
  e refazer avaliações.
- **Núcleo sem agente.** Importação, banco, taxonomia, métricas, modelo de
  habilidade e plano funcionam e são testados sem agente e sem rede.
- **Segredos** (credenciais do gempro, tokens) só por variável de ambiente
  ou keyring; nunca em arquivo versionado, fixture ou log.
- A rede é usada só para as APIs e páginas dos judges, com cache em disco
  e respeito aos limites de cada um.

## Alternatives considered

- **API da Anthropic/Google direto** — exige chave e cobrança à parte, e
  duplica o que os CLIs já fazem.
- **Aceitar texto livre dos agentes** — impossível de agregar, comparar ou
  testar.
- **Serviço web local** — nada no uso pede navegador; o CLI basta.

## Consequences

- O runner precisa lidar com limite de uso, falta de rede e CLIs ausentes.
- Os testes trocam o executável do agente por um falso.
- Mudar um prompt muda a versão; avaliações antigas continuam válidas e
  identificáveis.

## Rollback plan

Um backend por API entraria como mais um runner em `src/agents/`, com ADR
que emenda este, sem mudar o formato guardado.
