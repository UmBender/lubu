# lubu — tutor local de programação competitiva

Uma base das questões que eu já fiz, um tracker de tentativas (inclusive
WA/TLE/MLE/RE), um avaliador das minhas soluções feito por agentes de IA e
um propositor de plano de estudos que se ajusta à minha performance em
contests. Tudo roda local, a interface é o CLI `lubu`, e os agentes são o
Claude Code (`claude -p`) e o Antigravity CLI (`agy -p`).

Stack (ADR-0001): TypeScript estrito no Node 22, pnpm, commander,
better-sqlite3 + Kysely, zod, cheerio, Vitest e fast-check.

## Onde as coisas ficam

- `docs/`: vault do Obsidian com tasks, decisões (ADRs), arquitetura,
  propostas e modelos de nota. Comece por `docs/Home.md`.
  - `docs/tasks/`: uma nota por task (`T<n> <Título>.md`). A nota é a fonte
    da verdade do status.
  - `docs/decisions/`: ADRs, append-only (ver *Decisões*).
  - `docs/architecture/`: inventários, modelo de dados, diagramas.
  - `docs/proposals/`: perguntas abertas para o dono decidir.
  - `docs/templates/`: modelos de Task, ADR, Feature, Proposal e Tutorial.
- `src/core/`: relógio (`clock.ts`) e RNG com seed (`rng.ts`). **Só aqui**
  entram `Date.now`, `new Date()`, `performance.now` e `Math.random`.
- `src/ingest/`: importação do `~/comp` e de outras fontes locais.
- `src/judges/`: APIs e scraping (Codeforces, AtCoder, CSES, gempro…).
  Toda rede passa por aqui, atrás de interfaces que os testes trocam por
  fixtures gravadas.
- `src/store/`: SQLite (better-sqlite3 + Kysely, migrações versionadas) e o
  armazém de código por hash de conteúdo.
- `src/taxonomy/`: taxonomia de tópicos, ideias e armadilhas, e os
  mapeamentos das tags dos judges.
- `src/agents/`: runner do `claude -p`/`agy -p`, schemas zod e cache.
- `src/skills/`: modelo de habilidade por nó da taxonomia.
- `src/plan/`: plano de estudos e recomendações.
- `src/review/`: debrief: causas das tentativas e releituras, append-only
  (ADR-T12a-1), e as pendências do `lubu review` (ADR-T12b-1).
- `src/notes/`: leitura do vault de notas do dono e o `lubu:` do frontmatter
  (ADR-T25-1).
- `src/cli/`: o comando `lubu` (`program.ts` monta a árvore de comandos;
  `main.ts` só liga `process.argv`, o relógio e o RNG reais).
- `data/`: dados versionados que o código lê. Por enquanto:
  - `taxonomy.yaml`, a taxonomia (ADR-T03-1, `docs/architecture/Taxonomia.md`);
  - `taxonomy-ids.txt`, a lista append-only dos ids publicados;
  - `comp-import.yaml`, as linguagens e as regras de exclusão do
    `lubu import comp` (ADR-T02-1);
  - `comp-overrides.yaml`, a identidade manual de soluções do comp (a base
    do futuro `lubu fix`).
- `bin/lubu.js`: o executável; roda `src/cli/main.ts` pelo tsx.
- `tests/`: testes globais (pureza, `.only`/`.skip`, rede, CLI) e
  `tests/fixtures/` (respostas de API e HTML gravados).
- `tests/regressions/`: um arquivo por bug corrigido (ver *Testes de
  regressão*).
- `.lubu/` (ignorado pelo git): dados locais quando o `lubu` roda dentro do
  repositório em desenvolvimento.

## O comando `lubu`

- `pnpm install` e depois `pnpm install:cli`: cria o link
  `~/.local/bin/lubu → bin/lubu.js` (outra pasta com `LUBU_BIN_DIR=<dir>`).
  Depois disso, `lubu` roda de qualquer pasta e sempre usa o código do
  checkout atual, sem build.
- Alternativa: `pnpm link --global` (exige `pnpm setup` com o `PNPM_HOME`
  no PATH).
- Sem instalar: `pnpm lubu -- <args>` ou `node bin/lubu.js <args>`.
- `lubu --version` (ou `-v`) imprime a versão do `package.json`.
- `lubu help [tópico…]` imprime a lista de comandos e guias (`contest`,
  `question`, `study`, `vim`), a ajuda completa com exemplos de qualquer
  comando/subcomando (idêntica a `lubu <cmd> --help`) ou o passo a passo de
  um guia de caso de uso.
- `lubu taxonomy [--dimension subject|idea|pitfall]` imprime a taxonomia
  como árvore.
- `lubu import comp [--path <dir>] [--ref <ref>] [--report] [--rules <file>]
  [--overrides <file>]` importa as soluções do `~/comp` (só lê o git do
  ref, `HEAD` por padrão) para o diretório de dados (`LUBU_HOME`, senão
  `$XDG_DATA_HOME/lubu`, senão `~/.local/share/lubu`). Rodar de novo não
  duplica nada; `--report` lista as exclusões e as pastas ambíguas com a
  sugestão de override.
- `lubu sync judges [--only codeforces,atcoder,cses,gempro] [--cf-handle <h>]
  [--atcoder-handle <h>] [--refresh] [--report]` consulta o Codeforces, o
  AtCoder Problems e o CSES (ADR-T04-1): preenche os metadados dos
  problemas, resolve os provisórios `local:` de match único (ADR-T04-2),
  importa minhas submissões antigas e participações no CF e grava as tags
  como rótulos. Os handles ficam em `<dados>/config.yaml`
  (`handles: {codeforces: …, atcoder: …}`); as respostas, em
  `<dados>/cache/` (24 h para catálogos, 1 h para os meus dados). Uma
  submissão que eu já registrei com `lubu submit` ou `lubu commit` completa
  a minha tentativa em vez de virar outra (ADR-T06-2): pelo id da
  submissão, senão pelo candidato único do mesmo problema em ±10 min com
  veredicto compatível. O veredicto do judge vence o meu (que fica em
  `claimed_verdict`); o que veio depois do `capture_since` sem registro meu
  entra como não capturado. Também coleta benchmarks agregados de tempo de
  resolução por faixa de rating (`peer`: rating ± 100; `higher`: +200 a +400;
  mínimo de 8 amostras, configuráveis em `benchmarks:` no `config.yaml`) via
  `PeerBenchmarkSource` para os contests participados (ADR-T30-1): guarda
  apenas estatísticas agregadas em `contest_peer_benchmark` (Codeforces via
  `contest.ratingChanges` + `contest.standings` com cache de 24 h; AtCoder e
  gempro registram indisponibilidade explícita sem scraping autenticado) e
  lista o status e os motivos em `--report`.
- A fonte `gempro` (ADR-T05-1) lê a API JSON do Gempro Judge: contests,
  listas e problemas são públicos; as minhas submissões pedem
  `LUBU_GEMPRO_USER` e `LUBU_GEMPRO_PASSWORD` (ou `LUBU_GEMPRO_TOKEN`) no
  ambiente, guardados fora do repositório (ex.: `~/.config/lubu/gempro.env`,
  modo 600, carregado com `set -a; . ~/.config/lubu/gempro.env; set +a`).
  `lubu sync gempro [--refresh] [--report]` é o atalho para
  `lubu sync judges --only gempro`.
- `lubu classify [--only <sites>] [--limit n] [--dry-run] [--force]
  [--tier simple|strong --model <id>] [--report]` rotula cada problema com
  a taxonomia (assunto e ideia) pelo `agy -p` (ADR-T08-1): lotes de 10 no
  modelo simples (problemas com código de AC) e de 4 no forte (só o
  enunciado, lido na hora e nunca guardado, ou escalada). Os modelos
  padrão são `gemini-4-neon-low` e `gemini-4-neon-high`, trocáveis em
  `config.yaml` (`agents: {classify: {simple: …, strong: …}}`); o
  executável do `agy` vem de `LUBU_AGY_BIN` (padrão `agy`). Rodar de novo
  só chama o agente para o que mudou.
- `lubu skills [--dimension subject|idea|pitfall] [--min-evidence n] [--dry-run]
  [--report]` estima a habilidade em cada nó da taxonomia na escala de
  rating do CF, com a incerteza (ADR-T09-1): um resultado por problema,
  dificuldade do CF, do AtCoder (tabela) e do CSES (ajuste no catálogo do
  CF), recência com meia-vida de 6 meses, e os problemas não tentados dos
  meus contests do CF como falhas. Ao lado de cada nó vêm três problemas
  do CF não tentados (estimativa −200, 0, +200) para conferir. Cada
  execução sem `--dry-run` grava um retrato em `skill_estimate`. O
  catálogo (`catalog_problem`) vem do `lubu sync judges`.
  `lubu skills --dimension pitfall` lista as armadilhas (`pit-*`) que o
  `lubu eval` apontou nas minhas tentativas (ADR-T07e-1): contagem de
  tentativas, pontuação com meia-vida de 6 meses pela data da tentativa
  (só a avaliação mais nova de cada uma) e a última data. Não é rating:
  não grava snapshot, e `--min-evidence` filtra pela contagem. A causa
  `failure` mais nova que eu registrar numa tentativa (`attempt_cause`) vence
  a avaliação dela (ADR-T12g-1): um nó `pit-*` substitui as armadilhas,
  `misread`, `wrong-idea` e `implementation` não contam nada e `unknown`
  mantém a avaliação; havendo causa manual, cada linha separa `manual` de
  `eval`. O rodapé do `lubu plan` usa a mesma contagem.
- `lubu plan [--new] [--skip <id>] [--dry-run] [--report]` gera e
  acompanha um plano de estudos determinístico em `plan_item` a partir do
  modelo de habilidade (ADR-T10-1, ADR-T10-2): por padrão 10 itens (4 upsolve com
  estimativa de contest = prática − 120, 3 tópico fraco com CF e fallback
  CSES, 1 revisão espaçada em 7/21/60/180 dias, só do que teve falha antes do AC
  ou foi lento num contest, e 2 problemas novos, que também ficam com as
  vagas que sobram),
  configuráveis em `config.yaml` (`plan: {size, mix, contestOffset}`).
  Sem flags, reconcilia conclusões (primeiro AC após `created_at`) e lista
  os pendentes; `--new` expira os pendentes e grava um plano novo;
  `--skip <id>` marca como `skipped`; `--dry-run` imprime sem gravar e
  `--report` mostra o total de candidatos por tipo. Uma última linha
  `recurring pitfalls` avisa das até 3 armadilhas vistas em pelo menos 2
  tentativas avaliadas (ADR-T07e-1); ela não muda os itens.
  Com `notes:` configurado, `--new` cria `Propostas/<AAAA-MM-DD>.md`
  (com sufixo `-2`, `-3`… se já existir) e `lubu plan`, `--skip` e `--new`
  atualizam as notas `generated_by: lubu` existentes, encontradas pelos
  `item_ids` do frontmatter (ADR-T27-1); falha de escrita vira aviso no
  stderr e sugere `lubu vault export --proposals`.
- `lubu estimate [--only <sites>] [--limit n] [--dry-run] [--force]
  [--pilot n] [--report]` estima o rating na escala do CF para problemas
  sem dificuldade (`local`, `gempro`, `dmoj`, `cf` e `atcoder` sem rating;
  CSES fica fora) pelo `agy -p` (ADR-T13-1), comparando com 6 problemas do
  CF resolvidos com código nos mesmos tópicos. `--pilot n` mede MAE, viés
  e correlação às cegas em problemas com rating conhecido; os resultados
  vão para `difficulty_estimate` e entram em `lubu skills` com
  confiabilidade `0.5` só quando falta rating de judge. Modelo padrão
  `gemini-4-neon-high` (`agents: {estimate: …}` em `config.yaml`).

- `lubu commit [pastas…] [--path <dir>] [--site <site>] [--name <nome>]
  [--list <lista>] [--contest <id>] [--virtual] [--except <arquivo>]
  [--problem <arquivo>=<id>] [--link <url>] [--date <AAAA-MM-DD>]
  [--dry-run] [--yes]` faz os commits das soluções novas ou modificadas do
  `~/comp`, um por unidade (contest, questão ou item de lista), com o
  título de sempre e trailers git com os dados exatos (ADR-T11-2). Prepara
  só a fonte principal de cada problema, o `README.md`, o `writeup.md` e
  arquivos `*.draw` da unidade (ADR-T17-1); o resto aparece em `left out`,
  com o motivo. Um `writeup.md` só com o modelo do `lubu listen` e um
  `*.draw` vazio ficam de fora com um aviso, e um `writeup.md` sem `video:`
  avisa que a unidade está sem vídeo (ADR-T22-1); para escrever antes,
  recuse a confirmação. Depois do commit, as notas padrão untracked que
  ainda são só o modelo são apagadas (ADR-T24-1). No layout `L8` (`contest/<site>/<contest>/<problema>.<ext>`),
  infere site, contest e ids exatos direto do caminho. Pergunta o que falta
  e confirma cada commit
  (`--yes` não pergunta e falha se faltar algo); recusa se já houver algo
  no stage. `--name`, `--list`, `--contest`, `--virtual`, `--except`,
  `--problem` e `--link` valem para uma unidade só: diga a pasta. Um item
  de lista do gempro que o banco já conhece sai com o id `gempro:<slug>`,
  lido sem escrever no banco (ADR-T15-1). Cada
  commit grava no banco um AC `commit` por problema, com o hash do commit,
  sem repetir um AC já registrado (ADR-T06-1); `--dry-run` não grava nada.
- `lubu submit <arquivo> <veredicto> [--problem <p>] [-p <comp>]
  [-t <n>] [--time <t>] [--memory <m>] [--msg <texto>] [--note <texto>]
  [--submission <id|URL>]` registra uma submissão (AC WA TLE MLE RE CE PE
  UNKNOWN, em qualquer caixa) com o código enviado, sem rede e sem agente.
  O problema vem de `--problem` (`<site>:<code>`, URL, `2154B` ou a letra
  no contest aberto), senão da letra do arquivo no contest aberto, do
  `README.md` ou da tentativa anterior do mesmo arquivo do `~/comp`; senão
  ele pergunta (ou falha sem terminal). O primeiro `submit` grava
  `capture_since` no `config.yaml`.
- `lubu contest start <contest> [--virtual] [--site <site>]` abre a
  participação (id como `cf:2154`, número do CF, URL de contest do
  Codeforces, AtCoder, gempro, CodeChef, DMOJ, VJudge, QOJ ou Kattis, ou
  um nome livre; o CodeChef sai em maiúsculas, `codechef:DSAMONDAY034`, e
  página de problema solto, perfil ou prática é recusada) e
  `lubu contest stop` a fecha e resume; os `submit` do intervalo entram
  nela. Só há um contest aberto por vez.
- `lubu eval <alvo> [--writeup <arquivo>] [--agent agy|claude] [--model <id>]
  [--effort low|medium|high] [-p <dir>] [--dry-run] [--force] [--no-verify]
  [--hint 1|2|3] [--stress]` avalia uma tentativa salva (`attempt_id`, `<site>:<code>` ou caminho
  do arquivo) e o `writeup.md` da unidade (ADR-T07a-1): aponta complexidade,
  gargalos, armadilhas (`pitfall` da taxonomia), brechas lógicas no writeup e
  perguntas socráticas (sem entregar código pronto), gravando em `evaluation`
  + `agent_run` com cache. Suporta `agy` (`gemini-4-neon-high`) e `claude`
  (`opus`, esforço `high`, executável em `LUBU_CLAUDE_BIN`, padrão `claude`),
  configuráveis em `config.yaml` (`agents: {eval: {agent, model, effort}}`).
  Para tentativas de participações `live` ou `virtual` com horário exato, o
  prompt, a saída (inclusive `--dry-run`) e a chave de cache incluem o tempo
  desde o AC anterior (ou início da participação) e, quando houver ≥ 8 pares
  próprios na faixa de rating ±100 (`solveTiming` em `src/plan/slow.ts`), o
  limiar p75 pessoal (T29), além das faixas agregadas `peer` e `higher` de
  `contest_peer_benchmark` quando disponíveis (T30, ADR-T30-1).
  Antes de chamar o agente, compila o C++ guardado com warnings e sanitizers
  e roda nos `samples/<problema>/` da unidade (ADR-T07b-1), e o resultado
  (`PASS`/`WA`/`RE`/`TLE`, diff curto, diagnóstico) entra no prompt. Tudo roda
  dentro do `bwrap` (sem rede, sem a pasta pessoal); sem ele, a verificação é
  pulada com um aviso, nunca feita fora do sandbox. `--no-verify` pula;
  `LUBU_CXX_BIN` (padrão `g++`, em `/usr`) e `LUBU_BWRAP_BIN` (padrão `bwrap`)
  trocam os executáveis.
  Com `--hint <1|2|3>` pede só uma dica por nível (1 direção, 2 região ou
  armadilha, 3 esboço conceitual; nunca código, ADR-T07d-1), gravada como
  `attempt-hint`: com terminal lê a minha resposta à pergunta de volta e
  oferece o próximo nível; sem terminal imprime só o nível pedido.
  Com `--stress` (só C++ com `WA`, `RE` ou `TLE`, ADR-T07c-1) o agente lê o
  enunciado na hora (nunca guardado) e propõe gerador + brute force ou uma
  entrada direta, que rodam no `bwrap` contra o código guardado, com tamanho
  crescente, até ele falhar (no máximo 500 casos e 2 min). O contraexemplo
  provado sai com seed, tamanho e perguntas socráticas, gravado como
  `attempt-stress`; não achar nada é um resultado normal, e `--force` tenta
  outras seeds. Sem `bwrap` falha antes de chamar o agente, e não combina com
  `--hint` nem `--no-verify`.
  Com `notes:` configurado, depois de gravar (ou reusar do cache) uma
  avaliação, dica ou stress, escreve `Análises/<site>/<code>.md` no vault
  (ADR-T26-1); uma falha de escrita vira aviso no stderr e sugere
  `lubu vault export --analyses`, sem desfazer a avaliação nem falhar o
  comando.
- `lubu listen [--port <n>] [--path <dir>] [--once] [--question]` escuta o
  **Competitive Companion** em `127.0.0.1` (porta padrão `10043`). Um link
  de contest (CF `contest`/`gym`, AtCoder, CodeChef) cria a pasta no layout
  `L8` (`contest/<site>/<contest>/`), com os testes de exemplo em
  `samples/<problema>/<k>.in` e `<k>.out` e um `writeup.md` com `video:` no
  cabeçalho se ainda não existir (ADR-T18-1). O `/problemset/` do CF, os
  outros judges e qualquer link com `--question` viram `questions/<slug>/`
  (nome sem a letra), com `samples/main/` e um `README.md` com
  `refs: "<url>"` se ainda não existir; um `README.md` com o link de outro
  problema faz o listen recusar sem escrever nada (ADR-T21-1). Toda pasta
  ganha um `sketch.draw` vazio se ainda não existir. Nunca sobrescreve
  arquivos de solução nem roda `git`.
- `lubu log [-n <n>] [--problem <id>]` lista as tentativas, da mais nova
  para a mais antiga, e o contest aberto.
- `lubu review [contest|problema] [--list | --attempt <id> --cause|--fix
  <causa> [--note <texto>] | --recall <id> [--remembered|--forgot [--note
  <texto>]]]` percorre as pendências (ADR-T12b-1, ADR-T12c-1, ADR-T12d-1,
  ADR-T12f-1) e grava causas, notas e releituras. Sem alvo, olha a participação
  `live` ou `virtual` mais recente; com um contest, todas as minhas
  participações nele; com um problema, todas as tentativas dele. É pendência,
  enquanto não houver causa de falha gravada (`unknown` conta): falha (WA, TLE,
  MLE, RE, PE), tentativa não capturada sem nota, ou veredicto diferente do que
  eu disse sem nota. Para um problema com falha antes do primeiro `AC`, esse
  `AC` também fica pendente (`AC without fix`) até receber uma linha `fix` (no
  escopo de participação, entram o AC da participação e um upsolve posterior
  de um problema que falhou nela). Com `--list` só lê e mostra cada linha do
  `lubu log` mais os motivos, da mais antiga para a mais nova. Com terminal,
  pergunta uma por vez e grava cada resposta na hora: `Enter` pula, `?` lista
  as causas, `q` encerra mantendo o que já foi gravado; a causa aceita código
  fixo, `pit-*`, id sem `pit-` ou prefixo único. No `fix` do AC, oferece a
  última causa de falha gravada para o problema como padrão (`=` aceita).
  Pendência que não é falha nem `fix` pede só a nota em `attempt.note` (sem
  apagar a que existe e mantendo `uncaptured = 1`). Sem terminal, `--attempt
  <id> --cause <causa> [--note <texto>]` grava uma causa de falha, `--attempt
  <id> --fix <causa> [--note <texto>]` grava o `fix` de um AC; sem flags,
  recusa e sugere `--list`. Com `--recall <id>` responde um item `review`
  pendente do `lubu plan`, gravando em `problem_recall` e marcando o item
  `done` sem tentativa numa única transação: com terminal mostra o problema,
  aceita `y`/`s` (`remembered`), `n` (`forgot`) ou `Enter` para cancelar, e
  pede nota opcional; sem terminal exige `--remembered` ou `--forgot` (com
  `--note` opcional). `--recall` não combina com alvo, `--list`, `--attempt`,
  `--cause` nem `--fix`.
- `lubu fix list [--site <site>] [--method <método>]` (só lê) lista os
  problemas provisórios `local:` que têm linha em `problem_lookup`, ou seja,
  que ainda esperam identidade: id, site alvo, método da busca, nome do
  contest, divisão, letra, nome e os `source_ref` das tentativas, ordenados
  por site, método e id, com o total por site e método no fim. Um `local:`
  sem a linha é local de verdade e não aparece. O banco não guarda por que o
  `sync` não resolveu, então nenhum motivo é mostrado. É o grupo onde entram
  os próximos reparos (T19e).
- `lubu fix resolve <local-id> <alvo> [--dry-run] [--write-override
  [--reason <texto>] [--overrides <arquivo>]]` liga um provisório
  pendente ao problema real (ADR-T19c-1), só no banco, pelo mesmo caminho do
  `sync judges`: move tentativas, rótulos e itens do plano, grava o alias com
  fonte `lubu-fix`, sobe a confiança para `exact` e apaga o provisório e a
  pendência, numa transação. O alvo é `<site>:<code>`, `2154B` ou a URL do
  problema; se não existe no banco, é criado do `catalog_problem` ou com o
  mínimo do id (nenhum contest é inventado). Recusa, sem alterar nada, um id
  que não é `local:`, inexistente, já resolvido (diz em qual problema), sem
  pendência ou um alvo `local:`. `--dry-run` mostra o que seria movido e não
  grava. Não pede confirmação e não há como desfazer. Com `--write-override`
  (ADR-T19e-1) acrescenta também a `data/comp-overrides.yaml` (ou ao
  `--overrides`) uma entrada `path`/`problem`/`reason` por arquivo do comp
  ligado ao provisório (`source_ref` relativo das tentativas `comp`, `commit`
  e `submit`), para a identidade sobreviver a um banco recriado: edita o YAML
  sem perder comentários, ordem nem entradas, não repete uma entrada igual,
  recusa antes de mudar qualquer coisa um arquivo com outra identidade para o
  mesmo caminho (ou sem nenhum arquivo do comp), e escreve o arquivo por
  arquivo temporário e `rename` como último passo da transação, então uma
  falha na escrita desfaz o banco. `--dry-run` lista as entradas; o arquivo
  não é commitado.
- `lubu fix label <problema> [<nó>…] [--secondary <nó>…] [--clear]` grava os
  rótulos manuais de um problema (ADR-T19d-1), que vencem os de agente e de
  judge (ADR-T03-3). Os nós posicionais são `primary` e os de `--secondary`
  são `secondary`, com confiança 1; o comando declara o conjunto manual
  inteiro, então substitui o anterior e só escreve a diferença, sem tocar nas
  outras fontes. O id pode ser antigo (segue o `problem_alias`). Recusa, sem
  gravar e nomeando o nó: nó inexistente, obsoleto, repetido, mais de 3
  primárias numa dimensão, ou primária que é ancestral de outra primária.
  Imprime os rótulos manuais antes e depois. Sem nós, só imprime os rótulos
  por fonte; `--clear` apaga só os manuais.
- `lubu notes [--missing] [--dimension subject|idea|pitfall] [--min-evidence n]`
  lê o vault de notas do dono (ADR-T25-1), a pasta de `notes:` no
  `config.yaml` (`~` é o `HOME`; um caminho relativo é relativo à pasta de
  dados), e lista nó → notas. Uma nota se liga aos nós por `lubu:` no
  frontmatter YAML (um id ou uma lista); só o frontmatter é lido, e pastas que
  começam com `.` e `Análises/` e `Propostas/` do topo ficam de fora. Id
  desconhecido, id obsoleto (que liga ao `replaced_by`) e frontmatter
  inválido viram aviso no stderr. `--missing` (`subject` ou `idea`) lista os
  nós com evidência no modelo de habilidade, calculado na hora sem gravar
  retrato, e sem nota, da estimativa mais baixa para a mais alta. Sem
  `notes:`, explica como configurar e sai com erro. Com `notes:`, o
  `lubu skills` e os itens `weak-topic` do `lubu plan` ganham uma linha
  `nota: <caminho>` (ou `notas: a · b`) depois das linhas do nó; um vault que
  falta vira aviso e a saída fica igual.
- `lubu vault export [--analyses [--problem <id>]] [--proposals] [--notes] [--dry-run]`
  regera as notas do lubu no vault a partir do banco: `--analyses` gera
  `Análises/<site>/<code>.md` com as avaliações salvas (estáticas, dicas e
  stress, ADR-T26-1), seguindo aliases e marcando armadilhas como wikilink
  para a nota do nó quando existir; `--proposals` gera
  `Propostas/<AAAA-MM-DD>.md` a partir de `plan_item` (ADR-T27-1);
  `--notes` atualiza o trecho entre `<!-- lubu:start -->` e
  `<!-- lubu:end -->` em cada nota com `lubu:` no frontmatter (estimativa de
  habilidade, até N problemas resolvidos mais recentes com link para
  `Análises/…` e armadilhas `pit-*` desses problemas, ADR-T28-1). Fora dos
  marcadores o arquivo fica idêntico byte a byte (inclusive frontmatter, BOM
  e final de linha); edições dentro dos marcadores são sobrescritas;
  marcadores duplicados, sem par, invertidos ou em bloco de código cercado
  recusam a nota inteira sem escrever. O limite de problemas e a
  atualização automática ao final de `lubu skills` (sem `--dry-run`) vêm de
  `notes_block: {problems: 10, auto: false}` no `config.yaml`. Escrita
  atômica (temporário + `rename`), nunca roda `git`, sem `notes:` sai com
  erro, `--problem <id>` filtra um problema (só com `--analyses`) e
  `--dry-run` só lista o que criaria, mudaria ou manteria igual.

## Como usar durante um contest

0. Crie a pasta no layout `L8` (ADR-T17-1):
   `contest/<site>/<contest>/<problema>.<ext>`, com o código do contest da
   URL (`contest/cf/2297/a.cpp`, `contest/atcoder/abc488/a.cpp`), nunca o
   número da rodada nem um número sequencial. `mkdir -p` ou `lubu listen`
   (Competitive Companion, com os samples). Detalhes em `lubu help contest`.
1. Antes de começar: `lubu contest start 2154` (ou a URL, ou
   `lubu contest start "treino de sabado"`; com `--virtual` se for
   virtual).
2. A cada submissão, certa ou errada, na pasta das soluções:
   `lubu submit b.cpp wa -t 3`. O código é guardado como está no arquivo,
   então registre **antes** de editar de novo. A letra do arquivo diz o
   problema; se errar, use `--problem`.
3. Quando o judge mostra o id da submissão, `--submission <id ou URL>`
   garante o vínculo no sync (importante com duas falhas seguidas do mesmo
   problema em menos de 10 minutos, que sem o id ficam ambíguas).
4. No fim: `lubu contest stop` e, com calma, `lubu commit` no `~/comp`.
5. Depois, com rede: `lubu sync judges` completa o que o judge souber
   (veredicto, tempo, memória, teste) e `lubu log` mostra o resultado.

O `lubu log` serve para conferir o que foi gravado; ainda não há comando
para corrigir ou apagar uma tentativa.

## Skills de agente

- **`implement-task`** (`/implement-task T03`): implementa uma task de
  `docs/tasks/` seguindo este fluxo, um commit por passo.
- **`batch-tasks`**: roda várias tasks sem ninguém no teclado (ex.: à noite).
  1. `/batch-tasks plan T03 T02 …`, com o dono presente: resolve as
     decisões, aprova os comandos e grava `.batch/` (ignorado pelo git).
  2. No terminal: `.claude/skills/batch-tasks/batch.sh check` e
     `tmux new -d -s lubu-batch '.claude/skills/batch-tasks/batch.sh run'`.
  3. De manhã: `batch.sh report` e `/batch-tasks triage`. As tasks param em
     `review`; o merge é feito depois, como sempre.

## Idioma

- Código, identificadores, nomes de teste e mensagens de commit: inglês.
- Notas do vault (`docs/`): português.

## Regras deste projeto

- **Núcleo determinístico.** Importação, banco, taxonomia, métricas,
  modelo de habilidade e plano são funções testadas **sem rede e sem
  agente**. Tempo e aleatoriedade são injetados (`Clock`, `Rng`).
- **Agentes só devolvem JSON validado por schema** (zod, convertido em JSON
  Schema para o prompt). Saída inválida é rejeitada, nunca "consertada" no
  chute. Todo dado vindo de agente é guardado com o **agente, o modelo, a
  versão do prompt e a data** (ADR-0002).
- **Rede só em `src/judges/`** (e no runner dos agentes), com cache em
  disco, limite de requisições, timeout e repetição com espera. Uma fonte
  que falha não derruba as outras.
- **Segredos** (logins, tokens) só por variável de ambiente ou keyring.
  Nunca no git, em fixtures, em logs ou em mensagens de erro.
- **Dados de terceiros** (ADR-0003): o código dos colegas nunca entra no
  banco nem nas fixtures; de um enunciado, guarda-se só o link e um resumo.
- **O `~/comp` é só leitura**, com duas exceções explícitas:
  `lubu commit` (ADR-T11-1) pode fazer `git add -- <arquivos que listou>` e
  `git commit`, sempre com confirmação (ou `--yes`), e depois do commit
  apagar as notas padrão untracked da unidade (ADR-T24-1), nunca push, amend,
  reset nem outra escrita; `lubu listen` (ADR-T18-1, ADR-T21-1) pode criar
  `samples/<problema>/*.in|.out` e um novo `writeup.md`, `README.md` ou
  `sketch.draw` (sem sobrescrever
  arquivos existentes e sem rodar `git`). Nenhum outro comando escreve nele,
  e nenhum teste o toca.
- **O vault de notas** (`notes:` no `config.yaml`, ADR-T25-1, ADR-T26-1,
  ADR-T28-1) é outro repositório git, do dono. O lubu escreve em `Análises/`
  (ao final de `lubu eval` e em `lubu vault export --analyses`) e, nas notas
  com `lubu:` no frontmatter, apenas entre as linhas `<!-- lubu:start -->` e
  `<!-- lubu:end -->` (em `lubu vault export --notes` e, quando
  `notes_block.auto` é `true`, ao final de `lubu skills` sem `--dry-run`),
  enquanto a T27 acrescentará `Propostas/`: sempre escrita atômica, nunca
  fora do vault, sem tocar em nada fora dos marcadores, sem a hora atual no
  conteúdo e nunca rodando `git` nele. Nenhum teste lê o vault real: os
  testes criam vaults em pasta temporária.

## Fluxo de uma task (SDD + TDD)

O spec é escrito antes do código, e os testes são escritos e commitados
**antes** do código que os faz passar.

Status: `todo` → `ready` → `in-progress` → `review` → `done`
(ou `rolled-back`). Uma task fica `ready` quando todas as `depends_on`
estão `done`.

Cada passo é um commit:

1. **Branch**: `git switch -c task/<ID>-<slug> main`.
2. **Spec** (`docs`): cada critério `AC-n` da nota nomeia o(s) teste(s) que
   o provam. Decisões novas de arquitetura viram ADRs. O status vai para
   `in-progress`.
3. **Testes** (`test`): um ou mais testes para cada `AC-n`. Rode-os e
   confirme que falham **pelo motivo certo** (comportamento ausente, não
   erro de digitação). Este commit é vermelho de propósito.
4. **Modelos** (`feat`): tipos, schemas zod, interfaces e assinaturas. Os
   corpos podem lançar `new Error("todo")`. O typecheck passa; os testes de
   comportamento ainda falham.
5. **Comportamento** (`feat`): implemente até todos os testes passarem.
6. **Qualidade** (`refactor`/`chore`): `pnpm check` e `pnpm coverage`
   verdes. Refatore sem mudar comportamento e remova todo `todo` deixado no
   passo 4.
7. **Docs** (`docs`): marque os subtasks e preencha o *Log* da nota. O status
   vai para `review`, e os ADRs são atualizados.

Pule um passo só se ele não produzir nada (ex.: task sem modelos novos) e
diga o porquê no *Log* da nota.

Depois do review, o merge na `main` é `git merge --no-ff`, seguido de um
commit `docs: integrate <ID>` que põe o status em `done`.

Regras:

- `main` está sempre verde. Commits vermelhos só existem em branches de task
  (passos 3–4).
- Precisou de algo fora do spec? Pare e corrija a nota da task antes.
- Ao terminar, informe a branch, os commits (`git log --oneline main..`), o
  resultado de `pnpm check` e qualquer desvio do spec.

## Testes

### Camadas

| Camada | Ferramenta | Onde | Para quê |
|--------|------------|------|----------|
| Unitário | Vitest | `src/**/*.test.ts`, ao lado do código | funções puras: parsers de commit e de layout, mapeamentos, métricas, plano |
| Propriedade | fast-check | `src/**/*.prop.test.ts` | invariantes sobre muitas entradas (idempotência do importador, ida e volta de parsers, monotonicidade de métricas) |
| Integração | Vitest | `src/**/*.test.ts` | banco SQLite em memória com as migrações reais; repositório git de fixture criado no teste; parsers contra fixtures gravadas |
| CLI | Vitest + `child_process` | `tests/*.test.ts` | o comando `lubu` de verdade, em pasta temporária |
| Regressão | Vitest | `tests/regressions/` | um arquivo por bug corrigido, para sempre |

### Regras para escrever testes

- Nome no formato `<sujeito> <condição> <resultado esperado>`, por exemplo
  `it("commit parser given a contest message extracts site and contest")`.
  Estrutura Arrange–Act–Assert.
- **Determinismo.** Toda aleatoriedade vem do `Rng` com seed de `src/core/`,
  e todo tempo vem do `Clock` injetado. Nos testes, use seed fixa e
  `fixedClock`/`manualClock`. Um teste que passa às vezes é um bug: corrija
  a causa, não tente de novo.
- **Pureza verificada.** `tests/purity.test.ts` falha se `Math.random`,
  `Date.now`, `performance.now` ou `new Date()` aparecerem em `src/` fora de
  `src/core/`.
- **Propriedades.** Todo parser, mapeamento e cálculo com invariante tem um
  teste de propriedade (ex.: importar duas vezes não duplica nada; a
  estimativa de habilidade não cai com um AC a mais).
- **Nada de rede nos testes.** Respostas de API e HTML ficam gravados em
  `tests/fixtures/` (sem dados pessoais de terceiros e sem segredos).
  `tests/network.test.ts` falha se um teste chamar `fetch`, abrir socket ou
  citar uma URL real. Os agentes também não rodam nos testes: o runner
  recebe um executável falso.
- **Nada do mundo real nos testes.** Nunca ler o `~/comp`, o `$HOME` ou o
  banco real: crie repositórios e bancos em pasta temporária.
- Teste pelo comportamento público, não por detalhes internos.
- **Nunca enfraqueça um teste para ele passar.** Isso inclui trocar o valor
  esperado, afrouxar uma asserção, apagar um caso, adicionar `.skip` ou
  reduzir o número de casos de propriedade. Se o teste estiver errado,
  explique no *Log* da task e corrija em commit próprio, antes da mudança
  de código.
- `.only` e `.skip` nunca são commitados: `pnpm check` falha com eles
  (`tests/focused.test.ts` e `allowOnly: false`).

### Testes de regressão

Todo bug corrigido ganha um teste de regressão escrito **antes** da
correção. Isso vale para bugs achados ao usar o `lubu`, por um teste de
propriedade, em revisão ou durante outra task. Um bug sem task ganha uma
nota nova em `docs/tasks/` (para ter um `<ID>`) e a branch `fix/<slug>`.

1. **Reproduza.** Anote o comando, os argumentos e o dado de entrada (a
   mensagem de commit, o caminho do arquivo, a resposta da API, o HTML).
2. **Reduza ao mínimo.**
   - Falha de propriedade: use o contraexemplo reduzido que o fast-check
     imprime.
   - Bug em parser ou mapeamento: guarde o **caso literal** (a mensagem, o
     caminho, o trecho de JSON ou HTML), não só a seed.
3. **Escreva o teste.** Crie `tests/regressions/<ID>-<slug>.test.ts` com
   `describe("regression <ID> <slug>")`. O arquivo começa com um comentário
   que descreve o bug em uma frase e diz o que deveria acontecer. Os dados
   ficam inline no teste.
4. **Confirme que falha** pelo motivo do bug e commite vermelho:
   `test(<ID>): add regression test for <bug>`.
5. **Corrija** no passo de comportamento: `fix(<ID>): <correção>`.
6. **Registre** no *Log* da task: o bug, a causa e o nome do teste.

Testes de regressão **nunca são apagados nem afrouxados**. Se uma mudança de
formato quebrar os dados de um deles, migre os dados e mantenha o teste.

### Quality gates

`pnpm check` é o comando único. Ele roda, em ordem:

| Gate | Comando | Precisa |
|------|---------|---------|
| Tipos | `tsc --noEmit` | zero erros, `strict` ligado |
| Lint | `eslint . --max-warnings 0` | zero avisos |
| Formato | `prettier --check .` | sem diff (Markdown é formatado à mão) |
| Testes | `vitest run` | tudo passa, incluindo propriedade e regressões; falha com `.only`/`.skip` |
| Build | `tsc -p tsconfig.build.json` | compila para `dist/` |

Fora do `check`:

- `pnpm coverage` usa limiares por pasta no `vitest.config.ts` (bloco
  `test.coverage.thresholds`). A cobertura só sobe: quando subir, atualize
  o limiar; baixar exige um ADR. Toda pasta nova de `src/` com código ganha
  o seu limiar na task que a cria.
- `pnpm test:fuzz` roda os testes de propriedade com muito mais casos
  (`FC_NUM_RUNS=20000`) e uma seed nova a cada execução; no `check` e na
  `coverage` a seed é fixa (`tests/setup.ts`). Para reproduzir uma falha,
  use `FC_SEED=<seed>`.

### Definition of Done

- [ ] Todo `AC-n` tem pelo menos um teste passando.
- [ ] Todo comando ou feature nova do CLI tem ajuda com exemplos em `src/cli/help.ts` (verificada por `src/cli/help.test.ts`).
- [ ] Todo bug corrigido tem um teste em `tests/regressions/`, commitado
      vermelho antes da correção.
- [ ] Todo parser ou cálculo novo com invariante tem seu teste de
      propriedade.
- [ ] Nenhum teste usa rede, o `~/comp` real ou um agente real.
- [ ] `pnpm check` verde no último commit da branch.
- [ ] `pnpm coverage` verde, e a cobertura não caiu.
- [ ] Decisões novas de arquitetura registradas como ADRs.
- [ ] Um commit por passo, seguindo *Commits*.
- [ ] Nota da task com status `review` e *Log* preenchido.

## Commits

Conventional Commits, com o id da task como escopo e um commit por passo do
fluxo:

```
<type>(<ID>): <resumo no imperativo, até 72 caracteres>

<opcional: o quê e por quê, quebrado em 72>

Refs: docs/tasks/<ID> <Título>.md
```

- Tipos: `docs` (spec, docs), `test` (testes, regressão), `feat` (modelos,
  comportamento), `fix` (correção de bug), `refactor`/`chore` (qualidade),
  `revert` (rollback).
- Branches: `task/<ID>-<slug>` e `fix/<slug>`. Integre na `main` com
  `git merge --no-ff`.
- **Autoria: os commits são só do usuário (o git user configurado).** Nunca
  adicione `Co-Authored-By`, "Generated with" ou qualquer menção a IA ou
  agente em commits, branches, PRs ou docs. Não use `--author` nem trailers.
- Nunca reescreva o histórico da `main`: sem force-push e sem squash.

## Decisões

Decisões de arquitetura são ADRs em `docs/decisions/`, feitos a partir de
`docs/templates/ADR.md`. O conjunto é um log **append-only**:

- Um ADR `accepted` nunca tem *Context*, *Decision* ou *Consequences*
  reescritos. Só mudam o `status` e os campos `superseded_by`/`reverted_by`.
- Mudar uma decisão é escrever um ADR novo com `amends`, `supersedes` ou
  `reverts` apontando para o antigo. Um rollback é um ADR `kind: rollback`
  junto com um commit `revert(...)`.
- Ids: `ADR-NNNN` para as decisões de fundação, `ADR-<task>-<n>` para as
  que nascem dentro de uma task.
- Status: `proposed` → `accepted` → (`superseded` | `reverted`).
- Uma dependência nova (pacote npm) exige um ADR.
