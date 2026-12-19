---
id: ADR-T22-1
title: Default notes left out of lubu commit
status: accepted
kind: decision
date: 2026-12-19
task: T22
builds_on: [ADR-T17-1, ADR-T18-1]
amends: [ADR-T17-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T22-1 Default notes left out of lubu commit

## Context

O [[ADR-T17-1 Site-structured contest layout and commit notes]] faz o `lubu commit` incluir
o `writeup.md` e todo `*.draw` da unidade. O `lubu listen` cria um
`writeup.md` de modelo (ADR-T18-1) e, com a T21, um `sketch.draw` vazio. Quem
não escreve nada acaba commitando arquivos que só têm o modelo, e um contest
sem vídeo passa sem ninguém notar.

## Decision

Decisão do dono (2026-12-19): sem pergunta nova; só avisos. Para desistir e
escrever, basta recusar o `commit <unidade>? [y/N]` que já existe.

1. **Nota padrão fica de fora**: um `writeup.md` cujo conteúdo, ignorando
   espaços no fim das linhas e linhas vazias nas pontas, é igual ao modelo do
   `lubu listen` (`WRITEUP_TEMPLATE`), e um `*.draw` vazio (só espaços), não
   entram no commit da unidade. Eles vão para `left out` com o motivo
   `default <writeup|draw>: only the template` e a unidade mostra, antes da
   confirmação, `warning: default <writeup|draw> left out: <caminho>`. Vale
   também com `--yes` e no `--dry-run`. O arquivo nunca é apagado (o `~/comp`
   continua só leitura fora do `git add`/`git commit`).
2. **Contest sem vídeo**: um `writeup.md` que entra no commit sem valor em
   `video:` no cabeçalho (`---` … `---`), ou sem cabeçalho, gera
   `warning: <unidade> has no video (video: is empty in writeup.md)`, e o
   arquivo é commitado normalmente.
3. Um `writeup.md` ou `*.draw` sem solução pendente ao lado continua com o
   motivo `no pending solution next to it` (ADR-T17-1), sem aviso.

## Alternatives considered

- **Perguntar se quer mesmo commitar sem explicação/vídeo** — recusado pelo
  dono: a confirmação do commit já serve para desistir.
- **Apagar o arquivo de modelo** — o `lubu commit` não escreve no `~/comp`
  além do `git add`/`git commit` (ADR-T11-1).

## Consequences

- Um `sketch.draw` vazio ou um `writeup.md` intocado não poluem mais o
  histórico do `~/comp`; eles continuam na pasta e entram no próximo commit
  quando tiverem conteúdo.
- Mudar o modelo do `writeup.md` no `lubu listen` muda o que conta como nota
  padrão (a constante é a mesma).

## Rollback plan

Reverter os commits da `T22` e registrar um ADR de rollback apontando para
`ADR-T22-1`.
