---
id: ADR-T19e-1
title: Writing the identity override when resolving
status: accepted
kind: decision
date: 2026-12-16
task: T19e
builds_on: [ADR-T02-1, ADR-T02-2, ADR-T19c-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T19e-1 Writing the identity override when resolving

## Context

`lubu fix resolve` (ADR-T19c-1) muda só o banco. Se o banco for recriado do
zero, `lubu import comp` volta a criar o provisório, porque a identidade
manual vive em `data/comp-overrides.yaml` (ADR-T02-1). Falta um jeito de
gravar a identidade nesse arquivo no mesmo passo da resolução, sem deixar
banco e arquivo divergirem.

## Decision

- **Flag `--write-override [--reason <texto>] [--overrides <arquivo>]`** no
  `fix resolve`. Sem a flag, nada muda no comportamento anterior.
- **Quais arquivos.** O `source_ref` das tentativas do provisório com origem
  `comp`, `commit` ou `submit`, lido **antes** de a resolução mover as
  tentativas. Só caminhos relativos ao `~/comp` entram: um `source_ref`
  absoluto (arquivo fora do comp) é ignorado. Os caminhos saem sem repetição
  e em ordem.
- **A entrada** de cada arquivo é `path`, `problem: <alvo>` e `reason`. O
  alvo é o id final do problema (depois de seguir o alias). O `reason` é o
  de `--reason` ou, por padrão, `lubu fix resolve <local:...>`, que cita o
  provisório.
- **Sem arquivo ligado, falha.** Se nenhum `source_ref` relativo sobra, o
  comando recusa e explica, mesmo com `--dry-run`: não há o que gravar.
- **Conflito.** Uma entrada igual (mesmo `path`, mesmo `problem`, sem
  `ignore`) já existente é mantida e não duplicada. Uma entrada do mesmo
  `path` com outra identidade (outro `problem`, `contest` ou `ignore`) faz o
  comando falhar **antes** de mexer no banco ou no arquivo. Uma entrada de
  pasta que cobre o arquivo não conflita: a mais específica vence
  (ADR-T02-1).
- **Edição do YAML** com `parseDocument` do pacote `yaml` já instalado:
  comentários, ordem e entradas existentes ficam como estão; as novas entram
  no fim da lista `overrides` (criada se o arquivo a tem vazia). O texto
  resultante passa por `parseOverrides` antes de ser gravado, e um texto
  inválido nunca chega ao disco.
- **Atomicidade.** A escrita do arquivo é o último passo dentro da
  transação do banco: arquivo temporário na mesma pasta, depois `rename`. Se
  a escrita falha, a transação volta atrás e o banco fica como estava. O
  que pode sobrar é só o `rename` já feito e o `commit` do banco falhar
  depois, uma janela mínima que o SQLite quase nunca abre; nesse caso a
  entrada no arquivo é correta e inofensiva (a identidade já é a certa).
- **`--dry-run`** calcula as entradas e as mostra, sem gravar banco nem
  arquivo. `--overrides` troca o arquivo, como no `import comp`; o padrão é
  `data/comp-overrides.yaml` do repositório. O comando não faz commit do
  arquivo.
- **`--reason` e `--overrides` sem `--write-override`** são recusados, em vez
  de ignorados.

## Alternatives considered

- **Gravar o arquivo depois da transação** — um erro de escrita deixaria o
  banco resolvido e o arquivo sem a identidade, justo o que a flag evita.
- **Reescrever o arquivo com `stringify`** — apagaria os comentários, que
  são a documentação do formato.
- **Entrada de pasta em vez de uma por arquivo** — pode cobrir arquivos de
  outros problemas.

## Consequences

- Um banco novo importado com o arquivo já nasce com a identidade certa.
- Editar ou remover overrides existentes continua manual.

## Rollback plan

Remover a flag e `overrides-edit.ts` com um commit `revert(T19e)`. As
entradas já gravadas no arquivo são overrides válidos e ficam.
