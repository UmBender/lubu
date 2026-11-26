---
tags: [moc]
---

# lubu — Home

**lubu** é um tutor local de programação competitiva, usado pelo CLI
`lubu`. Ele junta quatro coisas:

1. uma **base das questões** que eu já resolvi (importadas do `~/comp` e
   dos judges);
2. um **tracker de tentativas**, inclusive WA/TLE/MLE/RE, com o código de
   cada uma;
3. um **avaliador das soluções** feito por agentes de IA (`claude -p` e
   `agy -p`), com verificação real (compilar, sanitizers, stress test);
4. um **propositor de plano de estudos** que se ajusta à minha
   performance em contests.

Tudo roda local ([[ADR-0002 Local-first, agents only through CLI with structured output]]).

## Mapa

| Área | Entrada |
|------|---------|
| O que construir | `tasks/` |
| Por que é assim | `decisions/` |
| Como é construído | `architecture/` |
| Perguntas abertas para o dono | `proposals/` |
| Modelos de nota | `templates/` |

## Decisões de fundação

- [[ADR-0001 TypeScript on Node 22 with SQLite and Kysely]]
- [[ADR-0002 Local-first, agents only through CLI with structured output]]
- [[ADR-0003 Personal and third-party data]]
- [[ADR-0004 Process - vault, SDD+TDD, regressions and batches]]

## Módulos (`src/`)

| Módulo | Papel |
|--------|-------|
| `core/` | relógio e RNG: as únicas fontes de tempo e aleatoriedade |
| `ingest/` | importação do `~/comp` e de outras fontes locais |
| `judges/` | APIs e scraping dos judges (Codeforces, AtCoder, CSES, gempro…) |
| `store/` | SQLite, migrações e o armazém de código por hash |
| `taxonomy/` | taxonomia de tópicos, ideias e armadilhas, e os mapeamentos |
| `agents/` | runner do `claude -p`/`agy -p`, schemas e cache |
| `skills/` | modelo de habilidade por nó da taxonomia |
| `plan/` | plano de estudos e recomendações |
| `cli/` | o comando `lubu` |

## Convenções do vault

- Links são wikilinks do Obsidian (`[[Nota]]`); toda nota tem frontmatter YAML.
- Decisões são **append-only**: uma decisão revista ganha um ADR novo que a
  emenda, substitui ou reverte.
- A nota da task é a fonte da verdade do status dela.
- Notas em português; código, identificadores e commits em inglês.
