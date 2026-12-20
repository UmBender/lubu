---
id: ADR-T25-1
title: Notes vault linked to the taxonomy
status: accepted
kind: decision
date: 2026-12-19
task: T25
builds_on: [ADR-0003, ADR-T03-1, ADR-T09-1, ADR-T10-1, ADR-T11-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T25-1 Notes vault linked to the taxonomy

## Context

O dono mantém um vault do Obsidian com as notas de técnicas
(`~/infos/outros/matematica-cp`), um repositório git separado do lubu e do
`~/comp`. O `README.md` do vault já fixa os papéis: o vault guarda as notas e
o que o lubu gera; o lubu gerencia as questões e monta as propostas. Cerca de
30 notas já têm `lubu:` no frontmatter, com ids da taxonomia. A T25 só lê; as
T26 a T28 vão escrever nele, e precisam de uma regra comum decidida antes.

## Decision

- **Onde fica:** a chave `notes: <pasta>` do `config.yaml`. `~` e `~/…` usam
  o `HOME`; um caminho relativo é relativo à pasta de dados (a do
  `config.yaml`). Sem a chave, nenhum comando muda; `lubu notes` explica como
  configurar e sai com erro.
- **A convenção `lubu:`:** o frontmatter é o bloco que começa na primeira
  linha do arquivo (`---`, depois de um BOM opcional) e termina na próxima
  linha `---`, lido com o pacote `yaml`. Sem frontmatter, sem o fechamento ou
  sem a chave `lubu`: a nota não está ligada, sem aviso. `lubu:` é um id ou
  uma lista de ids da taxonomia. Um `lubu:` de outro tipo, um YAML inválido
  ou um frontmatter que não é um mapa viram aviso e a nota é ignorada. Um id
  desconhecido vira aviso; um id obsoleto vira aviso e liga ao `replaced_by`.
  Um `lubu:` dentro de um bloco de código no corpo nunca conta: só o
  frontmatter é lido, nunca o corpo nem os wikilinks.
- **O que é lido:** os `*.md` do vault, recursivamente, sem pastas que
  começam com `.` (em qualquer nível) e sem `Análises/` e `Propostas/` do
  topo, que são do lubu. Links simbólicos não são seguidos. Os caminhos são
  relativos ao vault, com `/`, normalizados em NFC e ordenados por unidade de
  código, para o resultado não depender do sistema de arquivos.
- **Onde aparece:** `lubu notes` lista nó → notas e, com `--missing`, os nós
  com evidência no modelo de habilidade (calculado na hora, como
  `skills --dry-run`) e sem nota. `lubu skills` e o item `weak-topic` do
  `lubu plan` ganham uma linha a mais, recuada, `nota: <caminho>` (ou
  `notas: a · b`), depois das linhas do nó ou do item; as linhas que já
  existem não mudam. Nesses dois comandos, um vault que falta ou não pode ser
  lido vira aviso no stderr, e a saída fica igual à de hoje.
- **Regras de escrita (para T26–T28):** o lubu escreve no vault só em
  `Análises/`, em `Propostas/` e, nas notas com `lubu:`, só entre as linhas
  `<!-- lubu:start -->` e `<!-- lubu:end -->`. Toda escrita é atômica
  (arquivo temporário na mesma pasta e `rename`), não sai do vault (nem por
  `..` nem por link simbólico) e nunca roda `git` no vault: o commit é do
  dono. O conteúdo gerado não carrega a hora atual; toda data vem do banco,
  e gerar de novo dá os mesmos bytes. Títulos e rótulos das notas geradas são
  em português; chaves do frontmatter, ids e `generated_by: lubu`, em inglês.
  Na T25, nenhum arquivo do vault é aberto para escrita.

## Alternatives considered

- **Ligar pelo nome do arquivo ou pelos wikilinks** — frágil a renomeações e
  exige ler o corpo; o id no frontmatter é explícito e é o que o vault já usa.
- **Ler as pastas do lubu (`Análises/`, `Propostas/`)** — elas são geradas; a
  nota gerada de um problema ligaria nós por conta própria e falsearia o
  `--missing`.
- **Falhar o `skills`/`plan` com um vault quebrado** — o vault é um extra;
  um caminho errado não pode esconder o modelo de habilidade.
- **Caminho relativo à pasta atual** — o mesmo `config.yaml` daria vaults
  diferentes conforme a pasta de onde o comando roda.

## Consequences

- O `skills` e o `plan` passam a ler o `config.yaml` e o vault; um
  `config.yaml` inválido já derrubava o `plan` e agora derruba o `skills`
  também, como os outros comandos.
- As T26 a T28 herdam as regras de escrita acima e precisam de um ADR novo
  (com `amends`) para mudar qualquer uma.
- Uma nota com id obsoleto continua útil, mas o aviso aparece em todo
  comando que lê o vault até o dono atualizar o frontmatter.

## Rollback plan

`revert(T25)`: tira `src/notes/`, o comando `lubu notes`, a chave `notes` e a
linha da nota no `skills` e no `plan`. Nada no banco muda, e o vault nunca foi
escrito.
