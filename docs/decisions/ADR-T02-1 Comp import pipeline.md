---
id: ADR-T02-1
title: Comp import pipeline
status: accepted
kind: decision
date: 2026-11-26
task: T02
builds_on: [ADR-0001, ADR-0003, ADR-T01-1, ADR-T03-2]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T02-1 Comp import pipeline

## Context

O `lubu import comp` lê o `~/comp` ([[Inventário do comp]]) e grava uma
tentativa por solução. O `~/comp` é só leitura (ADR-0003), tem mudanças
não commitadas no disco, quase nenhum rename e mensagens de commit em três
eras. As exclusões e as correções manuais precisam ficar fora do código,
versionadas e testadas (ADR-T01-1).

## Decision

- **Só o git, só leitura, só um ref.** O importador chama o executável
  `git` (sem biblioteca nova) com quatro comandos de leitura:
  `rev-parse`, `log --reverse -z --name-status -M`, `ls-tree -r -z` e
  `cat-file --batch`, com `GIT_OPTIONAL_LOCKS=0`. Nunca lê o working
  tree. O ref padrão é `HEAD`.
- **Saída `-z`**: os caminhos chegam crus (sem aspas nem escapes). Os
  parsers dessas saídas são funções puras com teste de propriedade.
- **Commit de origem**: o primeiro commit que adicionou o caminho,
  seguindo renomeações (`R`). A data da tentativa é a data do autor desse
  commit, em UTC, com precisão `upper-bound`.
- **Regras em `data/comp-import.yaml`**: as linguagens (extensão → nome)
  e as exclusões por raiz, por pasta, por nome de arquivo e por commit de
  origem. Toda regra de caminho traz exemplos reais que um teste confere.
- **Overrides em `data/comp-overrides.yaml`**: caminho → `ignore`,
  `problem` ou `contest`, com `reason`. Vale o caminho mais específico. É
  o arquivo que o `lubu fix` vai editar. Overrides reincluem auxiliares,
  fontes sem saída e arquivos de commits em massa, nunca o que as regras
  de caminho excluem (código de terceiros e artefatos).
- **Idempotência**: a chave é `(problema, sha256 do código)` (ADR-T03-2).
  Para que um override ou um alias não duplique, a tentativa do comp
  guarda o caminho em `source_ref`; se o mesmo `source_ref` com o mesmo
  código já existe sob outro problema, a tentativa é movida.
- **Relatório**: o resumo sai sempre; `--report` lista as exclusões por
  regra e as soluções ambíguas por pasta, com a sugestão de override.

## Alternatives considered

- **Uma biblioteca git (isomorphic-git, nodegit)** — dependência nova
  para algo que quatro comandos de leitura resolvem.
- **Ler o working tree** — o disco do `~/comp` tem arquivos apagados e
  não rastreados; o histórico é a fonte das datas.
- **Regras e overrides em código** — mudar uma exclusão exigiria mexer no
  importador; o dono edita YAML e o `lubu fix` também.
- **`git show <ref>:<path>` por arquivo** — mais de mil processos; o
  `cat-file --batch` faz tudo em um.

## Consequences

- O `git` precisa estar no PATH (já está onde o `~/comp` existe).
- Um arquivo modificado depois do primeiro commit entra com o conteúdo do
  ref e a data do primeiro commit. Se o conteúdo mudar no comp, a
  próxima importação cria uma tentativa nova para o novo código.
- O `source_ref` passa a identificar a solução no comp; renomear o
  arquivo no comp quebra esse elo (a chave por hash continua valendo).

## Rollback plan

O importador é um módulo isolado (`src/ingest/`). Trocar a leitura do git
é reescrever `src/ingest/git.ts`; as regras e overrides continuam.
