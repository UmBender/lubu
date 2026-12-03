---
id: T11
title: Commiter do comp
status: in-progress
wave: 0
branch: task/T11-comp-committer
depends_on: [T02, T03]
adrs: [ADR-0002, ADR-0003, ADR-T01-1, ADR-T11-1, ADR-T11-2]
feature:
tutorial:
tags: [task]
---

# T11 Commiter do comp

## Goal

Existe o comando `lubu commit`, que faz os commits das soluções novas no
`~/comp` com uma mensagem padronizada: o título legível de sempre (regra
G1 do [[Inventário do comp]]) mais trailers git com os dados exatos
(site, contest, problema e arquivo). No mesmo passo, ele registra cada
solução como tentativa AC no banco do lubu. Com isso, os commits futuros
ficam com identificação **exata** (grau A) e sem os problemas do
inventário: commits em massa, sites com erro de digitação, commits que
misturam problemas e contests ordinais.

## Decisões do dono (2026-11-26)

- **Formato:** título + trailers git (não JSON, não só título).
- **Integrado ao `lubu submit`:** `lubu commit` também grava as tentativas
  AC no banco.
- **Quando:** depois de T02, T03 e T06; ele reusa o parser de commit, os
  layouts, os ids de problema e o registro de tentativas.

## Formato da mensagem

```
feat: add contest atcoder beginner contest 485 from atcoder

Kind: contest
Contest: atcoder:abc485
Problem: atcoder:abc485_a contest/186/a.cpp
Problem: atcoder:abc485_b contest/186/b.cpp
Problem: atcoder:abc485_c contest/186/c.cpp
Solved-At: 2026-11-21
Lubu-Commit: 1
```

- **Título:** `feat: add <kind> <nome> from <site>` (G1), em minúsculas.
- **Trailers:**
  - `Kind`: `contest`, `question` ou `list`;
  - `Contest`: opcional;
  - um `Problem: <id do problema> <caminho>` por solução, com o id no
    formato da T03;
  - `Solved-At`: a data do AC (padrão: hoje, pelo relógio injetado);
  - `Lubu-Commit`: a versão do formato.
- Lidos com `git interpret-trailers --parse` ou com
  `git log --format=%(trailers)`, sem regex no texto livre.
- Problema sem id em judge (sites sem API, ADR-T01-1):
  `Problem: local:<slug> <caminho>` mais `Link: <url>`.

## Spec

Primeira fatia (2026-12-03, [[ADR-T11-2 Comp commit units, ids and the
database-free first slice]]): AC-1 a AC-5. AC-6 e AC-7 esperam a T06.

- **AC-1** — Montar e ler a mensagem: a partir de um plano (kind, site,
  contest, soluções, data), gera o título G1 e os trailers acima. Ler a
  mensagem gerada devolve o mesmo plano, e o parser de commit da T02
  reconhece o título como G1.
  Há também o tipo `list` e o contest virtual.
  *Test:* `src/ingest/commit-message.test.ts` (tabela) e
  `src/ingest/commit-message.prop.test.ts` › "build then parse returns the
  same plan".
- **AC-2** — Seleção de arquivos: lê o `git status` do `~/comp` e agrupa
  os arquivos novos ou modificados por unidade (pasta de contest, pasta
  de questão, item de lista). Prepara para o commit só a fonte principal
  de cada problema e o `README.md` da unidade. **Nunca** inclui binários
  (`m`, `*.o`), `combined.cpp`, `expander.py`, auxiliares nem templates
  (as mesmas regras de exclusão do importador). O que fica de fora é
  listado, não apagado. *Test:* `src/ingest/committer.test.ts` com um
  repositório git temporário.
  Fontes sem saída também ficam de fora, e `--except` tira o que não foi
  resolvido.
- **AC-3** — Uma unidade por commit: várias unidades pendentes viram
  vários commits, em ordem, e nunca um commit que mistura problemas.
  *Test:* `src/ingest/committer.test.ts`.
- **AC-4** — Inferência com confirmação:
  - o kind, o contest local e a letra saem do caminho, pelos layouts da
    T02; o site e o contest saem das flags (`--site`, `--contest`,
    `--name`) ou de uma pergunta com sugestão (o último contest do mesmo
    site, `abc<n+1>`);
  - letra mais contest dão o id do problema (T03);
  - `--yes` não pergunta nada e falha se faltar um dado.
  Os ids seguem as regras da importação, para qualquer site.
  *Test:* `src/cli/commit.test.ts` com entrada simulada e
  `tests/commit.test.ts` (o binário).
- **AC-5** — Segurança:
  - os únicos comandos de escrita são `git add -- <arquivos>` e
    `git commit -F -` no `~/comp`;
  - recusa se já houver algo no stage que não foi ele que preparou;
  - nunca usa `push`, `amend`, `reset`, `--author` nem trailers de autoria;
  - `--dry-run` mostra as mensagens e os arquivos sem escrever nada.
  *Test:* `src/ingest/committer.test.ts` (o repositório fica igual depois
  de um `--dry-run` e depois de uma recusa).
- **AC-6** — Integração com o banco: cada `Problem` vira uma tentativa AC
  com origem `commit`, o hash do commit, o hash do código e a data
  `Solved-At`. Uma `lubu import comp` posterior não duplica nada (mesma
  chave: hash do código mais o problema). *Test:*
  `src/ingest/committer.test.ts` com SQLite em memória.
- **AC-7** — O importador lê os trailers: commits com `Lubu-Commit` são
  importados com confiança `exact`, sem usar o parser do título.
  *Test:* `src/ingest/comp-import.test.ts` › "commit with lubu trailers
  is imported as exact".

## Out of scope

- Criar a pasta e o esqueleto do problema (template, Makefile). Pode
  virar outra task.
- Fazer push do `~/comp`.
- Reescrever os commits antigos do `~/comp`.

## Files owned

- `src/ingest/commit-message.ts` e testes
- `src/ingest/committer.ts` e testes
- `src/cli/commit.ts` e testes, mais o registro em `src/cli/program.ts`
- `src/cli/main.ts` (a pergunta no terminal), `tests/commit.test.ts`
- `AGENTS.md` (o comando), `vitest.config.ts` (limiares)
- `src/ingest/comp-import.ts` (só a leitura dos trailers, AC-7)

## Subtasks (one commit each)

- [ ] spec — `docs(T11): specify comp committer acceptance criteria`
- [ ] tests — `test(T11): add failing tests for the comp committer`
- [ ] models — `feat(T11): add commit plan and message types`
- [ ] behaviour — `feat(T11): implement lubu commit`
- [ ] quality — `chore(T11): pass lint, format and coverage ratchet`
- [ ] docs — `docs(T11): record comp committer log`

## Notas para o batch

- **Tamanho:** M. O grosso é a seleção de arquivos e a segurança no git.
- **Bloquear se:** T02 ou T03 não estiverem `done`; AC-6 e AC-7 pedem a T06.
- **Fatia menor aceitável:** AC-1 a AC-5 (`lubu commit` sem banco); AC-6 e
  AC-7 depois.
- **Escrita no `~/comp`:** limitada pelo [[ADR-T11-1 Only lubu commit writes to comp]]
  (aceito pelo dono em 2026-11-26).

## Log

- 2026-11-26 — Nota criada a pedido do dono, depois do inventário (T01),
  com as decisões de formato, de integração e de ordem registradas
  acima. Id T11, porque T07 a T10 já estão reservados para o avaliador,
  o classificador, o modelo de habilidade e o plano.
- 2026-11-26 — O dono aceitou o ADR-T11-1 antes da task começar. O ADR
  e a regra do `AGENTS.md` já estão na `main`, e o passo de spec só os
  referencia.
- 2026-12-03 — O dono pediu o `lubu commit` primeiro, para todos os
  judges e o CF. A T06 saiu do `depends_on` desta fatia (ADR-T11-2).
