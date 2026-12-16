---
id: T19c
title: Resolver um provisório à mão (lubu fix resolve)
status: todo
wave: 3
branch: task/T19c-fix-resolve
depends_on: [T19b]
adrs: []
feature:
tutorial:
tags: [task]
---

# T19c Resolver um provisório à mão (lubu fix resolve)

## Goal

`lubu fix resolve <local-id> <target-id>` liga um problema provisório ao
problema real pelo mesmo caminho do `sync judges` (T19a), só no banco.

Base: [[ADR-T04-2 Resolving provisional problems and judge attempts]].

## Spec (rascunho: detalhar cada AC-n com nomes de testes antes de codar)

- **AC-1** — Com um provisório pendente e um alvo `<site>:<code>`, move tentativas, rótulos e itens do plano, grava o alias com `source = 'lubu-fix'`, sobe a confiança para `exact` e apaga o provisório e a pendência, numa transação só.
- **AC-2** — Alvo que não está no banco é criado: com os metadados de `catalog_problem` quando existem, senão com o mínimo do id (o `sync judges` completa depois).
- **AC-3** — Falha com mensagem clara, sem alterar nada: id que não é `local:`, provisório inexistente, provisório já resolvido (diz em qual problema), alvo inválido ou `local:`.
- **AC-4** — `--dry-run` imprime o que seria movido e não grava. A saída normal diz o mesmo, no passado.
- **AC-5** — Reimportar o comp depois de resolver não recria o provisório (teste de integração com o repositório de fixture).
- **AC-6** — Ajuda com exemplos em `src/cli/help.ts`.

## Out of scope

- Gravar em `data/comp-overrides.yaml` (T19e).
- Desfazer uma resolução.
- Rede.

## Files owned

- `src/ingest/manual-resolve.ts` e testes
- `src/cli/fix.ts` e testes
- `src/cli/program.ts` (só o registro do comando), `src/cli/help.ts`, `src/cli/help.test.ts`
- `AGENTS.md` (só o parágrafo do comando)
- `docs/tasks/T19c Resolver um provisório à mão (lubu fix resolve).md` e os ADRs `ADR-T19c-*`

## Subtasks (one commit each)

- [ ] spec
- [ ] tests
- [ ] models
- [ ] behaviour
- [ ] quality
- [ ] docs

## Notas para o batch

- **Tamanho:** M.
- **Bloquear se:** a resolução exigir mudar a função da T19a além de um parâmetro novo.
- **Fatia menor aceitável:** nenhuma.

## Log

- 2026-12-16: nota criada ao dividir a T19 em tasks menores.
