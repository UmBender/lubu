---
id: ADR-0003
title: Personal and third-party data
status: accepted
kind: decision
date: 2026-11-26
task:
builds_on: [ADR-0002]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-0003 Personal and third-party data

## Context

O lubu lê o repositório de soluções do dono (`~/comp`), as submissões dele
nos judges e o site do grupo (gempro). Nesses lugares também há código de
colegas (por exemplo `icpc_prep/`), código de terceiros (livros em `refs/`,
a AtCoder Library) e enunciados com direitos dos autores.

## Decision

- **Entra só o que é do dono**: as soluções e tentativas dele, os
  veredictos e os metadados públicos dos problemas (nome, url, dificuldade,
  tags).
- **O código dos colegas nunca entra** no banco, no armazém de código, nas
  fixtures ou nos prompts dos agentes. Pastas que podem conter código de
  outros ficam excluídas por padrão na importação.
- **Enunciados:** guarda-se só o link e um resumo curto (escrito pelo dono
  ou por agente), nunca o texto integral.
- **Fixtures** de HTML e de API são reduzidas e anonimizadas: sem nomes,
  handles ou código de outros membros, sem tokens nem cookies.
- O `~/comp` é lido, nunca modificado.
- Os dados ficam só na máquina do dono, que decide se e para onde copiar.

## Alternatives considered

- **Guardar o enunciado inteiro** para o agente avaliar sem rede — viola
  direitos e não é necessário: o agente recebe link, resumo e restrições.
- **Importar `icpc_prep/` filtrando por autor** — o git não prova a
  autoria de cada trecho; o risco não compensa.

## Consequences

- Avaliações por agente trabalham com resumo e restrições, não com o
  enunciado completo.
- O importador precisa de uma lista de exclusões configurável e testada.

## Rollback plan

Afrouxar uma regra (por exemplo, guardar enunciados de problemas do
próprio gempro com permissão dos autores) é um ADR novo que emenda este.
