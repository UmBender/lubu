---
id: ADR-T28-1
title: Generated block in technique notes
status: accepted
kind: decision
date: 2026-12-20
task: T28
builds_on: [ADR-0003, ADR-T03-3, ADR-T07e-1, ADR-T09-1, ADR-T25-1, ADR-T26-1]
amends: [ADR-T25-1, ADR-T26-1]
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T28-1 Generated block in technique notes

## Context

Com ADR-T25-1 o lubu lê as notas do vault que têm `lubu:` no frontmatter, e
com ADR-T26-1 passou a escrever `Análises/<site>/<code>.md`. Falta fechar o
ciclo nas próprias notas de técnica do dono: mostrar, dentro de cada nota com
`lubu:`, a estimativa de habilidade atual, os problemas resolvidos daquele nó
(com link para `Análises/…`) e as armadilhas `pit-*` vistas nesses problemas.

Por ser a única escrita do lubu em notas que pertencem ao dono, as regras de
delimitação, preservação e recusa precisam ser explícitas e invioláveis.

## Decision

- **Marcadores e propriedade do trecho:** o trecho gerado fica entre as
  linhas inteiras `<!-- lubu:start -->` e `<!-- lubu:end -->` (espaços ou
  tabs ao redor são permitidos e preservados na linha do marcador). Tudo
  entre os marcadores pertence ao lubu: edições manuais feitas dentro do
  trecho são sobrescritas na próxima atualização, sem aviso.
- **Preservação byte a byte fora dos marcadores:** tudo antes do início do
  conteúdo após `<!-- lubu:start -->` e tudo a partir de `<!-- lubu:end -->`
  até o fim do arquivo permanece idêntico byte a byte, incluindo BOM UTF-8,
  frontmatter YAML, quebras de linha existentes (`\n` ou `\r\n`) e presença
  ou ausência de quebra de linha final.
- **Nota sem marcadores:** uma nota com `lubu:` válido que ainda não tem
  marcadores recebe uma linha em branco e o bloco ao final, usando a quebra
  de linha da nota (LF ou CRLF, padrão LF se não houver quebras) e
  preservando o BOM e a presença ou ausência de quebra de linha final.
- **Recusa inteira (nota inalterada byte a byte):** uma nota é recusada sem
  nenhuma escrita, nomeando o caminho relativo e o motivo, quando houver:
  - marcador duplicado (`<!-- lubu:start -->` ou `<!-- lubu:end -->` mais de
    uma vez);
  - marcador sem par (só abertura ou só fechamento) ou fechamento antes da
    abertura;
  - marcador dentro de bloco de código cercado (```` ``` ```` ou `~~~`,
    segundo CommonMark) ou dentro do frontmatter YAML;
  - bloco de código cercado não fechado no fim de uma nota sem marcadores
    (pois acrescentar o bloco no fim o deixaria dentro do código cercado).
  Notas válidas do mesmo vault continuam sendo processadas; em
  `lubu vault export --notes`, qualquer nota recusada imprime o motivo no
  stderr e faz o comando sair com código não zero.
- **Conteúdo do trecho (rótulos em português, ids em inglês):** determinístico,
  sem hora atual (toda data vem do banco). Para cada nó da chave `lubu:` da
  nota (na ordem declarada, sem duplicatas, com ids obsoletos resolvidos para
  `replaced_by` como na T25):
  - cabeçalho `### <nome> (\`<id>\`)`;
  - última estimativa da tabela `skill_estimate` (`valor ± incerteza` com
    contagem de problemas e data do retrato, ou `sem estimativa`);
  - até `N` problemas resolvidos (com pelo menos um `AC` e cujo conjunto de
    rótulos efetivos segundo ADR-T03-3 — manual > agente > judge — inclui o
    nó como `primary` ou `secondary`), ordenados do `AC` mais recente
    (`submitted_at ?? created_at`) ao mais antigo, desempate por id, com
    wikilink `[[Análises/<site>/<code>|análise]]` quando o arquivo existir
    no vault;
  - armadilhas `pit-*` vistas nas avaliações `attempt-eval` (avaliação mais
    recente de cada tentativa, ADR-T07e-1) de todas as tentativas dos
    problemas resolvidos desse nó, ordenadas por contagem decrescente e id,
    com wikilink para a nota da armadilha quando existir pela T25.
- **Configuração (`config.yaml`):** chave opcional
  `notes_block: {problems: 10, auto: false}` (`problems` inteiro ≥ 0,
  `auto` booleano).
- **Escrita atômica e confinamento:** reusa `walkVault` da T25 (ignora pastas
  que começam com `.`, `Análises/` e `Propostas/` no topo e links simbólicos),
  verifica antes de gravar que o alvo é arquivo regular dentro do caminho real
  do vault (sem link simbólico, sem `..`, fora de `.` e fora de `Análises/` e
  `Propostas/`), compara os bytes UTF-8 antes de tocar no disco (retorna
  `unchanged` sem alterar `mtime` quando igual) e grava por arquivo temporário
  na mesma pasta + `rename`, preservando o modo. Nunca toca em notas sem
  `lubu:` (ou sem nenhum nó válido), nunca cria arquivos novos e nunca roda
  `git`.
- **CLI e integração com `lubu skills`:**
  - `lubu vault export --notes [--dry-run]` atualiza (ou simula com
    `--dry-run`) todas as notas com `lubu:` no vault. Pode combinar com
    `--analyses` (que roda antes, para que as análises recém-criadas já sejam
    linkadas). Sem `notes:` configurado falha com código não zero.
  - `lubu skills` sem `--dry-run` (e fora de `--dimension pitfall`) chama a
    mesma atualização ao final quando `notes:` está configurado e
    `notes_block.auto` é `true`. Notas recusadas ou falhas de escrita viram
    aviso no stderr sem desfazer o retrato nem falhar o `lubu skills`,
    seguindo a mesma política de `lubu eval` em ADR-T26-1.
- **Emenda à regra do `AGENTS.md`:** amplia a exceção do vault (ADR-T26-1)
  para incluir a atualização do trecho delimitado por `<!-- lubu:start -->` e
  `<!-- lubu:end -->` nas notas com `lubu:`, sempre atômica e sem `git`.

## Alternatives considered

- **Avisar ou preservar edições manuais dentro dos marcadores** — exigiria
  guardar hash ou estado do trecho anterior no banco e geraria conflitos
  frequentes; a regra de propriedade exclusiva entre marcadores (decisão do
  dono) é simples e previsível, e `--dry-run` mostra antes o que muda.
- **Ignorar silenciosamente marcadores dentro de blocos de código** — mais
  arriscado se um erro de cerca no arquivo confundir o parser; recusar a nota
  inteira mantendo-a idêntica byte a byte evita qualquer chance de corrupção
  e mantém AC-3 e AC-6 consistentes.
- **Reusar `writeVaultFile` passando a lista de todas as pastas do vault** —
  `writeVaultFile` exige `parts.length >= 2` e uma lista fixa de pastas de
  topo permitidas (ideal para `Análises/` e `Propostas/`), mas notas com
  `lubu:` podem ficar em qualquer pasta do dono ou na raiz do vault e nunca
  são criadas do zero. Um escritor dedicado para notas existentes em
  `src/notes/block.ts` mantém `writeVaultFile` restrito às pastas do lubu.

## Consequences

- O lubu passa a modificar notas escritas pelo dono, estritamente dentro dos
  marcadores (ou anexando o bloco ao fim quando ausentes), sob teste de
  propriedade fast-check que garante preservação byte a byte fora deles.
- `notes_block.auto` começa desligado (`false`): o dono opta por atualizar
  manualmente com `lubu vault export --notes` (conferindo `--dry-run` e
  `git diff` no vault) ou habilita a atualização automática no `lubu skills`.
- T27 (`Propostas/`) continua independente em `src/cli/vault.ts`; o conflito
  aditivo das flags será resolvido na integração.

## Rollback plan

`revert(T28)`: remove `src/notes/block.ts` e testes, a flag `--notes` de
`src/cli/vault.ts`, `notes_block` de `src/store/config.ts`, a chamada final
em `skillsCommand` (`src/cli/program.ts`), a ajuda e o parágrafo de
`AGENTS.md`. O banco não muda; os blocos já inseridos nas notas podem ser
removidos no git do vault.
