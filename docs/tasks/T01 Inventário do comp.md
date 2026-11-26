---
id: T01
title: Inventário do comp
status: review
wave: 0
branch: task/T01-comp-inventory
depends_on: []
adrs: [ADR-0003, ADR-T01-1]
feature:
tutorial:
tags: [task]
---

# T01 Inventário do comp

## Goal

Existe um inventário documentado de `~/comp`, o repositório de soluções do
dono: a gramática das mensagens de commit, os layouts de pasta, como ligar
cada arquivo ao commit que o criou e ao problema, as contagens por site,
ano e layout, o grau de certeza da identificação, as linguagens e as
versões repetidas. Ele serve de base para o importador (T02). Nenhum
código de importação é escrito nesta task.

## Spec

Task só de documentação: cada critério é provado por uma seção de
[[Inventário do comp]], com contagens e exemplos reais tirados do
`~/comp`, em vez de um teste automatizado.

- **AC-1** — A gramática das mensagens de commit está descrita, com todas
  as variantes, as contagens e as mensagens que fogem do padrão.
  *Prova:* seção "Gramática dos commits".
- **AC-2** — Cada layout de pasta está descrito, com a forma de ligar um
  arquivo ao commit que o criou e ao problema (site, contest, letra), e
  os casos ambíguos. *Prova:* seções "Layouts de pasta" e "Do arquivo ao
  commit e ao problema".
- **AC-3** — Há contagens de soluções por site, por ano e por layout.
  *Prova:* seção "Contagens".
- **AC-4** — Há a contagem de quantas soluções são identificáveis com
  certeza, por heurística e de jeito nenhum, com o critério de cada grau.
  *Prova:* seção "Grau de certeza".
- **AC-5** — As linguagens e as versões repetidas da mesma solução estão
  levantadas. *Prova:* seção "Linguagens e versões".
- **AC-6** — O que fica de fora (e por quê) está listado, de acordo com o
  ADR-0003. *Prova:* seção "Exclusões".
- **AC-7** — Há uma proposta de plano para o importador (T02) e a lista
  de perguntas para o dono. *Prova:* seções "Plano proposto para a T02" e
  "Perguntas para o dono".
- **AC-8** — O levantamento usou só leitura: o `~/comp` não foi
  modificado. *Prova:* *Log* desta nota (comandos usados e `git status`
  do `~/comp` antes e depois).

## Out of scope

- Qualquer código do importador, do banco ou da taxonomia.
- Consultar as APIs dos judges para resolver nomes (fica para T02/T04).
- Corrigir ou reorganizar o `~/comp`.

## Files owned

- `docs/tasks/T01 Inventário do comp.md`
- `docs/architecture/Inventário do comp.md`

## Subtasks (one commit each)

- [x] spec — `docs(T01): specify comp inventory acceptance criteria`
- [x] tests — pulado: task sem código (ver *Log*)
- [x] models — pulado: task sem código
- [x] behaviour — pulado: task sem código
- [x] quality — pulado: nada a verificar além do `pnpm check`
- [x] docs — `docs(T01): record the comp inventory`

## Notas para o batch

- **Tamanho:** M; o grosso é ler o histórico e conferir os casos estranhos.
- **Bloquear se:** o `~/comp` não estiver acessível para leitura.
- **Fatia menor aceitável:** as contagens sem o plano da T02.
- Não cabe em batch: as perguntas para o dono pedem revisão no meio.

## Log

- 2026-11-26 — Passos 3 a 6 pulados: a task não tem código (só o
  inventário), então não há teste vermelho, modelo, comportamento nem
  cobertura a mudar. Os ACs são provados por seções do documento.
- 2026-11-26 — Só leitura (AC-8): `git log`, `git show`, `git ls-files`,
  `ls`, `find`, `grep` e `du` no `~/comp`. As contagens foram feitas por
  um script descartável que lê os dumps desses comandos no scratchpad da
  sessão (não versionado e fora do projeto). `git status --short` do
  `~/comp` deu as mesmas 19 linhas antes e depois (6 apagados e 13 não
  rastreados, do dono), e o `HEAD` continuou em `685b0e0`.
- 2026-11-26 — Surpresas:
  - quatro commits em massa ("migration to new OS", "fix: base stuff",
    "asdf", "the questions were in the wrong directory") criaram 132
    soluções sem origem;
  - `contest/<n>` é numeração própria, não o id do judge;
  - só 103 dos 648 READMEs têm link;
  - o `~/comp` não guarda as tentativas erradas, só a versão final;
  - há cópias da AtCoder Library dentro de 16 pastas de problema, além
    de `refs/`.
- 2026-11-26 — Desvio de método: um primeiro corte classificou como
  "sem lógica" quase 500 arquivos, por causa de um regex de comentário
  que engolia o arquivo depois de `// clang-format off`. Corrigido, o
  número real é de cerca de 12. Isso fica registrado aqui para o
  importador não repetir o erro (os comentários de linha não podem usar
  um `.` que casa quebra de linha).
- 2026-11-26 — `pnpm check` verde (nada de código mudou).
- 2026-11-26 — Respostas do dono às 9 perguntas registradas em
  [[Inventário do comp#Respostas do dono (2026-11-26)]] e no
  [[ADR-T01-1 Scope of the comp import]]. A pergunta 6 (data do AC)
  ficou sem resposta, e o padrão adotado foi o recomendado.

