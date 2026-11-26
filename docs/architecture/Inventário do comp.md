---
title: Inventário do comp
task: "[[T01 Inventário do comp]]"
date: 2026-11-26
source: ~/comp @ 685b0e0
tags: [architecture, ingest]
---

# Inventário do comp

Levantamento de `~/comp`, o repositório de soluções do dono, para
desenhar o importador ([[T01 Inventário do comp]] → T02). Todos os
números são do commit `685b0e0` (2026-11-25), lido só com comandos de
leitura.

## Resumo

- **618 commits** de 2024-01-07 a 2026-11-25 (129 em 2024, 280 em 2025 e
  209 em 2026), todos do mesmo autor, numa linha só, sem merges.
- **6 786 arquivos rastreados**. A maior parte é ruído por problema
  (`Makefile` 631, `build.sh` 698, `input.txt` 457, binário `m` 439,
  `.o` 130, `.clang-format` 278, `.gitignore` 671) e a AtCoder Library
  copiada dentro de 16 pastas (734 arquivos).
- **1 297 fontes de solução** depois das exclusões: **1 277 principais**
  (uma por problema) e **20 auxiliares** (versões alternativas).
- **186 pastas de contest** numeradas, **412 pastas de questão** avulsa e
  algumas pastas especiais (gempro, tem_que_saber, dp_study).
- **Identificação** das 1 277 principais: **874 (68 %) com certeza**
  (403 diretas e 471 com uma consulta de nome a uma API), **262 (21 %) por
  heurística** e **141 (11 %) sem identificação**.
- O working tree tem mudanças não commitadas (6 arquivos apagados e 13
  não rastreados). O importador deve ler o `HEAD`, não o disco.

## Gramática dos commits

A gramática mudou em três eras. Contagens sobre os 618 commits:

| Regra | Forma | Commits | Anos | Exemplo real |
|---|---|---|---|---|
| G1 | `feat: add <tipo> <nome> from <site>` | 121 | 2026 | `feat: add contest atcoder beginner contest 483 from atcoder` |
| G2 | `add: <tipo> <nome> from <site>` | 328 | 2025–2026 | `add: contest codeforces round 1065 div.3 from codeforces` |
| G3 | `[feat: ]<Nome> question from <site>` | 87 | 2024 | `feat: Monsters question from cses` |
| G4 | `feat: <ordinal> contest from <site>` | 18 | 2024 | `feat: 22º contest from atcoder`, `feat: fifth contest from codeforces` |
| G5 | `add: <tipo> <nome>` (sem `from`) | 12 | 2025–2026 | `add: contest atcoder beginner contest 406` |
| G6 | `add: <nome> from <site>` (sem tipo) | 6 | 2024–2026 | `add: atcoder weekday contest 0101 beta from atcoder` |
| — | fora do padrão | 46 | todos | `asdf`, `fix: base stuff`, `feat: migration to new OS` |

- `<tipo>` é `contest`, `question`, `questions` ou `virtual contest`, e
  aparece com erro de digitação: `conest` (1).
- **Era 1 (2024, G3/G4):** o nome do problema vem antes de "question", em
  maiúsculas e minúsculas misturadas. Os contests são **ordinais**
  ("first", "13º"), sem o nome do contest.
- **Era 2 (2025 até meados de 2026, G2):** prefixo `add:`, tudo em
  minúsculas e o contest pelo nome ("codeforces round 1031 div.2",
  "atcoder beginner contest 412", "educational round 176").
- **Era 3 (2026, G1):** prefixo `feat: add`. É o padrão citado pelo dono.
- **Mais de um `from` na mensagem:** o último é o site, por exemplo
  `feat: add question 8 from tem que saber - bfs from gempro` (lista
  "tem que saber - bfs", item 8, site gempro).
- **Sites como aparecem:**
  - `cses` (189), `codeforces` (187), `atcoder` (104), `gempro` (21),
    `gempro judge` (5), `spoj` (7), `dmoj` (7), `kattis` (4), `qoj` (3),
    `codechef` (2), `vjudge` (1) e `uva` (1);
  - `usaco` com ano e divisão (`usaco 2017 silver`, `usaco silver 2016`,
    18 ao todo);
  - erros de digitação: `codefoces`, `atoder` e `cses"`;
  - fora da lista: `teamscode`, `m(it)^2 2024 Winter Advanced Round`,
    `2025 guc winter camp`, `polish collegiate programming contest` e uma
    URL de PDF da OBI.
- **Site no nome, sem `from`:** 7 commits trazem o site só no nome do
  contest ("atcoder beginner contest 426"). O site pode ser inferido pelo
  prefixo do nome.
- **Os 46 fora do padrão** se dividem em:
  - manutenção (`rm:`, `mv:`, `tidy:`, `change:`, `fix: fix readme`);
  - notas e livros (`feat: add notes about …`, `feat: add the book …`);
  - biblioteca (`add: Sparse Table algorithm implementation`,
    `feat: implementation of a generic binary search`);
  - quatro commits em massa que criaram soluções sem dizer de onde
    (abaixo);
  - os primeiros commits, sem prefixo (`The Luhn Algorithm question from
    DMOJ`, que ainda casa com G3).

### Commits em massa (a origem se perdeu)

| Commit | Data | Soluções | Pastas |
|---|---|---|---|
| `a7b51390` feat: migration to new OS | 2024-12-10 | 67 | contest/10–12, 16, 20, 21, 24–29, simulado_sbc, simulado_sbc_2 e 5 questões |
| `0d3ced03` fix: base stuff | 2025-06-11 | 49 | contest/31–35, 40, 45, 46, 67, 80, taiwan, hello_2025 e 10 questões |
| `a909100f` asdf | 2026-07-11 | 10 | contest/152 e 156 |
| `991c2b2e` fix: the questions were in the wrong directory | 2025-05-31 | 6 | contest/77 |

Esses arquivos aparecem pela primeira vez nesses commits (não são
renomeações: há só 1 rename em todo o histórico). O histórico não diz o
site nem o contest.

### Commits que misturam problemas

11 commits criam soluções em mais de uma pasta. Fora os quatro em massa:

- `feat: Find minimum operations question from codeforces`: 9 questões;
- `Creation of my competite programming repo`: 6;
- `add: questions from cses`: 5;
- `feat: Dynamic Programming questions from atcoder`: 4;
- `feat: Permutations question from cses`: 3;
- `add: contest ICPC japan from codeforces`: 2;
- `add: question tree distances i from cses`, que também criou
  `contest/virtual/5/{a,b,g,j,k}.cpp`.

Nesses casos o nome do commit vale só para uma das pastas. O site
provavelmente vale para todas, mas não é garantido.

## Layouts de pasta

| Layout | Forma | Soluções | Período | Exemplo |
|---|---|---|---|---|
| L1 | `contest/<n>/<letra>.<ext>` | 409 | 2025-03 → hoje | `contest/183/a.cpp` |
| L2 | `contest/<n>/<letra>/main.<ext>` | 348 | 2024-07 → 2025-06 | `contest/21/a/main.cpp` |
| L3 | `contest/<nome>/…` | 72 | 2024–2026 | `contest/virtual/3/a.cpp`, `contest/speed/1/a.cpp`, `contest/USACO/a/main.cpp` |
| L4 | `questions/<nome>/main.<ext>` (ou `a.cpp`, `src/Main.kt`) | 413 | 2024 → hoje | `questions/advertisement/main.cpp` |
| L5 | `tem_que_saber/<lista>/<n>/main.cpp` | 9 | 2026-11 | `tem_que_saber/bfs/5/main.cpp` |
| L6 | `dp_study/<nome>/main.cpp` | 3 | 2026-02 | `dp_study/frog1push/main.cpp` |
| L7 | `gempro/<contest>/<letra>.cpp` | 23 | 2024, 2026 | `gempro/seletiva/a.cpp` |

(Soluções principais, 1 277 no total.)

- **`contest/<n>`** é um número sequencial do dono (1 a 188; faltam 140 e
  143), **não** o id do contest no judge. Ele cresce com o tempo, então
  pastas vizinhas são de datas vizinhas. Isso é usado para estimar a data
  das pastas dos commits em massa.
- **L1 substitui L2:** até a pasta 84 (2025-06-17) é `<letra>/main.cpp`;
  da 85 em diante, `<letra>.cpp`. A única exceção é a pasta 57 (L1, em
  2025-03). A letra vem do nome do arquivo (L1) ou da pasta
  (L2). Há letras em maiúscula e com sufixo (`simulado_sbc_2/A`,
  `simulado_sbc_2/a2`, `contest/14/b_hard`).
- **L3, pastas com nome:**
  - `virtual/<k>/` (7 contests virtuais);
  - `speed/<k>/` (ABCs antigos refeitos por velocidade: ABC 221, 222 e
    226);
  - `USACO/`, `group/1/` (teamscode), `japan/`, `taiwan/`, `hello_2025/`,
    `simulado_sbc/` e `simulado_sbc_2/`.
- **L4:** o nome da pasta é o nome do problema em snake_case, às vezes com
  a caixa original (`AGAGA_XOOORRR`, `cAPS_lOCK`). Em 351 de 392 casos ele
  bate com o nome no commit, ignorando pontuação e caixa. Os 41
  divergentes vêm dos commits que misturam problemas e de erros de
  digitação (`counting_hybales` contra "counting haybales").
- **L5:** "tem que saber" é uma lista do gempro. O commit dá a lista e o
  item (`question 5 from tem que saber - bfs from gempro`).
- **L7, `gempro/`:**
  - `contest6_div-1/`;
  - `refs/contest_5/`, que pode não ser do dono (ver perguntas);
  - `seletiva/`, que o commit atribui ao vjudge;
  - `time_needed_to_buy_tickets/` (estilo LeetCode, 2024).
  Os contests do gempro de 2026 ficam em `contest/<n>` (L1), não aqui.
- **README.md com link:** existe em 648 pastas, mas 535 são o template
  vazio (`# Hello World`, `refs: ""`). Só **103 pastas** têm um link útil
  (`refs: "https://codeforces.com/contest/1989"`), quase todas de 2024:
  14 de contest e 88 de questão.

## Do arquivo ao commit e ao problema

1. **Arquivo → commit:** o primeiro commit com status `A` para o caminho
   (`git log --name-status -M`, seguindo renames). Cada solução foi
   commitada praticamente uma vez: só 6 foram modificadas depois.
2. **Commit → (site, tipo, nome):** pela gramática acima.
3. **Caminho → (contest, letra) ou (nome do problema):** pelo layout.
4. **(site, nome do contest, letra) → id do problema no judge:**
   - **AtCoder:** "atcoder beginner contest 483" + `a.cpp` → `abc483_a`;
     "weekday contest 0110 beta" → `awc0110`. Sai direto do texto.
   - **Codeforces:** "codeforces round 1065 div.3" é o *número da rodada*,
     não o id do contest, que em geral é outro número. Precisa
     de uma consulta ao `contest.list` pelo nome. O mesmo vale para
     educational, global, "good bye", "hello" e "pinely". Rodadas
     div.1 + div.2 simultâneas têm dois ids, e a pasta pode ser de
     qualquer um.
   - **CSES:** o nome do problema é único na lista do CSES, então basta
     consultar a lista.
   - **CodeChef:** "starters 265" → `START265`, e a letra precisa da lista
     de problemas do contest (divisões A/B/C/D).
   - **gempro:** contests e listas pelo nome; precisa do scraper (T05).
5. **Data da tentativa:** a data do commit (author date) é um *limite
   superior*: o problema foi resolvido nesse dia ou antes. Nos commits em
   massa ela é inútil (2024-12-10 para pastas de julho a novembro).

### Casos ambíguos

- **Commits em massa:** 132 soluções sem site nem contest (ver acima).
- **Contests ordinais de 2024** (`fifth contest from codeforces`): o site é
  conhecido, mas o contest não. A data do commit e a letra permitem cruzar
  com as submissões do dono (`user.status` do Codeforces ou as submissões
  do AtCoder Problems).
- **Questões avulsas de Codeforces e AtCoder pelo nome:** os nomes se
  repetem entre problemas, então é preciso casar o nome e escolher.
- **Commits que misturam problemas:** o nome do commit vale para uma
  pasta só.
- **Pasta que o commit atribui a outra coisa:** `contest/virtual/5` foi
  criada no commit da questão "tree distances i".
- **Sites sem API ou fora da lista:** usaco (com ano e divisão no texto),
  kattis (contests virtuais pelo nome da regional), qoj, uva, teamscode,
  m(it)^2, GUC e OBI.

## Contagens

Soluções principais (1 277) por site e ano. O site vem do commit, inferido
pelo nome quando falta o `from`:

| Site | 2024 | 2025 | 2026 | Total |
|---|---:|---:|---:|---:|
| codeforces | 106 | 343 | 20 | 469 |
| atcoder | 28 | 143 | 147 | 318 |
| cses | 35 | 78 | 86 | 199 |
| sem site | 75 | 57 | 15 | 147 |
| gempro | 0 | 0 | 66 | 66 |
| usaco | 3 | 12 | 6 | 21 |
| kattis | 0 | 14 | 0 | 14 |
| codechef | 0 | 0 | 13 | 13 |
| vjudge | 0 | 0 | 10 | 10 |
| dmoj | 8 | 0 | 0 | 8 |
| spoj | 0 | 0 | 7 | 7 |
| teamscode | 0 | 2 | 0 | 2 |
| qoj | 0 | 1 | 1 | 2 |
| uva | 0 | 0 | 1 | 1 |
| **Total** | **255** | **650** | **372** | **1 277** |

Por layout e ano:

| Layout | 2024 | 2025 | 2026 |
|---|---:|---:|---:|
| L1 `contest/<n>/<letra>.cpp` | 0 | 230 | 179 |
| L2 `contest/<n>/<letra>/main.cpp` | 126 | 222 | 0 |
| L3 `contest/<nome>/…` | 20 | 38 | 14 |
| L4 `questions/<nome>/` | 107 | 160 | 146 |
| L5 `tem_que_saber/` | 0 | 0 | 9 |
| L6 `dp_study/` | 0 | 0 | 3 |
| L7 `gempro/` | 2 | 0 | 21 |

## Grau de certeza

Critério usado, do mais forte para o mais fraco:

- **A, exata direta (403):** o id do problema sai só do texto. Isso vale
  para um README com link (154), para um AtCoder ABC/AWC com número mais
  a letra, ou para DMOJ com link.
- **B, exata com consulta (471):** o nome leva a um id único com uma
  consulta a uma lista pública. São rodadas do Codeforces pelo nome (289:
  rodadas numeradas, educational, global, good bye, hello, pinely),
  problemas do CSES pelo nome (161) e CodeChef Starters (13). Ainda falta
  confirmar contra a API.
- **C, heurística (262):**
  - problemas de Codeforces (73), AtCoder (35), usaco (18), spoj, qoj e
    uva pelo nome;
  - contests e listas do gempro (66, dependem do scraper);
  - contests ordinais e por nome livre (kattis, ICPC japan, teamscode);
  - commits que misturam problemas.
- **D, sem identificação (141):** os commits em massa (132) e commits sem
  site reconhecível (OBI por PDF, m(it)^2, GUC, dp_study).

| Grau | L1 | L2 | L3 | L4 | L5 | L6 | L7 | Total |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| A | 182 | 101 | 31 | 89 | 0 | 0 | 0 | 403 |
| B | 170 | 133 | 7 | 161 | 0 | 0 | 0 | 471 |
| C | 48 | 30 | 12 | 141 | 9 | 1 | 21 | 262 |
| D | 9 | 84 | 22 | 22 | 0 | 2 | 2 | 141 |

Por site: AtCoder 277 A + 41 C; Codeforces 80 A + 297 B + 92 C; CSES
32 A + 161 B + 6 C; gempro 66 C.

**Como subir de grau na T04:**
- o `user.status` do Codeforces e as submissões do AtCoder Problems trazem
  os problemas que o dono submeteu e quando;
- cruzando data e letra com isso, a maior parte de C (contests ordinais,
  nomes repetidos) e parte de D (pastas dos commits em massa de
  Codeforces e AtCoder) vira A;
- a numeração sequencial das pastas dá a janela de datas para esse
  cruzamento.

## Linguagens e versões

- **Linguagens** das 1 297 fontes: C++ 1 267, Python 26 e Kotlin 4
  (`questions/*/src/Main.kt`, 2024).
- **Versões alternativas na mesma pasta (20):**
  - `c1/c2.cpp`, `d1/d2.cpp`, `d-ez.cpp`, `oldmain.cpp`/`old_main.cpp` e
    `new_main.cpp`;
  - `b_hard/st.cpp` e `thrash.cpp`;
  - scripts: `test.py`, `convert.py` e `main..py`;
  - templates sem solução: `base.cpp` (contests 85, 86 e 88) e
    `template.cpp` (144 e 152).
- **Conteúdo idêntico em lugares diferentes:** 5 grupos, 12 arquivos.
  Exemplos: `contest/1/d` = `contest/5/g`, `contest/52/f` =
  `contest/52/g`, `gempro/seletiva/e.cpp` =
  `questions/multiplication_table/main.cpp`, e os `base.cpp` iguais a
  `contest/virtual/4/c.cpp`.
- **Questões com mais de uma fonte:** 3 (`alya_and_permutation`,
  `mystic_permutation`, `trident`).
- **Versões no histórico:** quase nenhuma. Só 6 soluções foram modificadas
  depois do primeiro commit. As tentativas erradas (WA/TLE) **não estão**
  no `~/comp`; elas virão do `user.status` (T04) e do `lubu submit` (T06).
- **Arquivos que são só o template:** cerca de 12 principais não têm
  lógica depois do template (por exemplo `contest/35/d/main.cpp`,
  `contest/taiwan/k/main.cpp` e `contest/156/main.cpp`). Provavelmente são
  tentativas abandonadas, e importá-los como "AC (presumido)" seria errado.
- **`combined.cpp` (38) e `expander.py` (16):**
  - `combined.cpp` é a saída do expander da AtCoder Library: a solução do
    dono com a biblioteca colada;
  - `expander.py` é o script da própria biblioteca;
  - ambos ficam de fora, e a solução de verdade é o `main.cpp` ao lado.

## Exclusões

De acordo com o [[ADR-0003 Personal and third-party data]] e o que o dono
indicou:

| Caminho | Arquivos | Fontes | Por quê |
|---|---:|---:|---|
| `refs/` | 189 | 42 | livros e código de terceiros (inclui uma cópia da AtCoder Library) |
| `icpc_prep/` | 24 | 23 | pode ter código dos colegas |
| `advent_of_code/` | 2 | 2 | fora do escopo de CP |
| `kotlin/` | 94 | 10 | estudo da linguagem |
| `algols/` | 330 | 41 | a biblioteca do dono: não são soluções, mas pode servir de evidência de tópicos (ver perguntas) |
| `**/atcoder/**` | 734 | — | cópias da AtCoder Library em 16 pastas de problema |
| `**/combined.cpp`, `**/expander.py` | 54 | 54 | saída e script do expander da ACL |
| `**/m`, `*.o`, `**/target/**`, `.cargo-lock`… | 570+ | — | artefatos de build commitados |
| `Makefile`, `build.sh`, `compile_flags.txt`, `.clang-format`, `input.txt`, `README.md` template | ~3 400 | — | andaime por problema (o `input.txt` pode servir para casar amostras) |

## Plano proposto para a T02

1. **Ler só o git do `~/comp`:**
   - `git log --name-status -M --format=…` e `git ls-files -s` no `HEAD`;
   - conteúdo com `git cat-file --batch`;
   - nunca o working tree e nunca escrever (o caminho e o ref são
     configuráveis).
2. **Exclusões num arquivo versionado**, por exemplo
   `config/comp-import.yaml`: globs de raízes, de nomes (`combined.cpp`,
   `expander.py`, `base.cpp`, `template.cpp`) e de artefatos. Um teste
   garante que cada regra exclui o que diz.
3. **Parser de commit** com as regras G1–G6:
   - normalização de site (`codefoces` → codeforces, `atoder` → atcoder,
     `gempro judge` → gempro, `usaco <ano> <div>` → usaco com o ano e a
     divisão como dados);
   - inferência do site pelo nome do contest;
   - o último `from` é o site;
   - resultado tipado (site, tipo, nome, regra) ou "fora da gramática".
   - Testado com as mensagens reais deste documento como tabela e com
     propriedade (todo texto gerado por uma regra volta para ela).
4. **Classificador de layout** L1–L7, que extrai (contest local, letra) ou
   (nome da questão) e marca os arquivos auxiliares.
5. **Resolvedor de identidade** em dois estágios:
   - local e determinístico na T02: README, AtCoder ABC/AWC e o
     DMOJ/CSES/CF por link;
   - nome → id com as listas dos judges na T04, que preenche o que a T02
     deixa pendente;
   - o resultado guarda a confiança (`exact`, `heuristic`, `unknown`) e o
     motivo.
6. **Unidade de importação = arquivo principal:**
   - Attempt com veredicto "AC (presumido)" e origem `comp`;
   - data = data do commit, marcada como limite superior;
   - chave idempotente = hash do conteúdo + problema;
   - os auxiliares entram ou não conforme a resposta do dono;
   - os arquivos só com o template ficam fora ou entram com veredicto
     desconhecido.
7. **Overrides versionados** (por exemplo `config/comp-overrides.yaml`):
   caminho ou pasta → (site, contest, letra) ou "ignorar", aplicados por
   cima de tudo. O `lubu fix` só edita esse arquivo. As 141 soluções D
   (cerca de 30 pastas) são o alvo principal.
8. **Relatório (`--report`):** o que entrou, por grau e motivo; o que foi
   excluído, por regra; e os ambíguos agrupados por pasta, com a
   sugestão de override.
9. **Fixture de teste:** um repositório git criado no teste com cada
   layout, cada regra de commit, um commit em massa, um commit que mistura
   problemas, um rename, uma cópia da ACL e um `combined.cpp`.

## Perguntas para o dono

1. **`gempro/refs/contest_5/`** (6 fontes, commit `add: contest gempro
   contest 5 from gempro`): é código seu ou referência/editorial de
   outra pessoa? O nome `refs` sugere a segunda opção, e o ADR-0003 manda
   excluir na dúvida.
2. **Pastas dos commits em massa** (contest/10–12, 16, 20, 21, 24–29,
   31–35, 40, 45, 46, 67, 77, 80, 152, 156, simulado_sbc, simulado_sbc_2,
   taiwan, hello_2025 e 15 questões): você lembra de onde são algumas,
   para eu escrever os overrides? Ou prefere que a T04 tente casar pelo
   `user.status` e pela janela de datas, deixando o resto como
   `unknown`?
3. **Arquivos auxiliares** (`c2.cpp`, `d1/d2.cpp`, `oldmain.cpp`,
   `thrash.cpp`, `st.cpp`…): importar como tentativas extras do mesmo
   problema (veredicto desconhecido) ou ignorar? E `base.cpp`/
   `template.cpp`: ignorar sempre?
4. **Arquivos só com o template** (cerca de 12): ignorar, ou importar
   como tentativa sem veredicto?
5. **`algols/`** (sua biblioteca, 41 fontes): fica totalmente de fora, ou
   entra como "implementações de referência", ligadas a nós da taxonomia,
   para o modelo de habilidade?
6. **Data das tentativas:** a data do commit é aceitável como data do AC
   (sabendo que é um limite superior), ou a T04 deve preferir a data da
   submissão aceita no judge quando houver?
7. **`gempro/seletiva/`** está atribuída ao vjudge no commit ("qualifying
   round for the São Paulo programming marathon from vjudge"). Ela conta
   como gempro, como vjudge ou como um contest próprio?
8. **Sites sem API** (usaco, kattis, qoj, uva, teamscode, m(it)^2, GUC,
   OBI): ficam como problema "local" (nome e link manual), ou só
   alguns importam?
9. **Contests div.1 + div.2 simultâneos do Codeforces:** a pasta guarda as
   soluções da sua divisão. Basta escolher o id pela divisão do commit
   ("div.2") e, quando o commit não diz, pela letra?

## Respostas do dono (2026-11-26)

Decisões registradas no [[ADR-T01-1 Scope of the comp import]]:

1. **`gempro/refs/contest_5/`** é código do dono: um contest do gempro de
   antes de ele usar `contest/<n>` para o gempro. **Entra**, como
   gempro "contest 5" (grau C até o scraper da T05).
2. **Commits em massa:** o dono não lembra a origem. As soluções que só
   eles criaram (132, cerca de 30 pastas) **ficam de fora**. Nada de
   heurística por data para elas.
3. **Arquivos auxiliares** (`c2.cpp`, `oldmain.cpp`, `thrash.cpp`,
   `st.cpp`, `test.py`…) e **`base.cpp`/`template.cpp`** ficam de fora.
4. **Arquivos só com o template** ficam de fora.
5. **`algols/`** fica de fora.
6. **Data do AC:** sem resposta. Padrão adotado: a data do commit, marcada
   como limite superior. A T04 troca pela data da submissão aceita no
   judge quando ela existir.
7. **`gempro/seletiva/`** foi uma seletiva para o pessoal da maratona e
   **fica de fora**.
8. **Sites sem API** (usaco, kattis, qoj, uva, teamscode, OBI…): o
   problema fica com nome e link informados à mão (override).
9. **Rodadas div.1 + div.2 do Codeforces:** o id sai da divisão escrita
   no commit e, quando ela falta, da letra.

Efeito nas contagens: das 1 277 principais saem as 132 dos commits em
massa, as 10 da seletiva, cerca de 12 só com o template e as 2 de
`gempro/time_needed_to_buy_tickets` (também de um commit fora da
gramática, sem site). Ficam **cerca de 1 120 soluções a importar**, e
nenhuma delas fica no grau D por causa dos commits em massa.
