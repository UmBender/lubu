---
id: ADR-T07a-1
title: Static attempt evaluator with socratic feedback and claude runner
status: proposed
kind: decision
date: 2026-12-14
task: T07a
builds_on: [ADR-0002, ADR-T03-2, ADR-T08-1]
amends: []
supersedes: []
reverts: []
superseded_by:
reverted_by:
tags: [adr]
---

# ADR-T07a-1 Static attempt evaluator with socratic feedback and claude runner

## Context

O avaliador de soluções (`T07`) envolve várias capacidades independentes:
análise estática + revisão de `writeup.md`, compilação/sanitizers locais,
stress test automático, modo socrático interativo e integração com o modelo de
habilidade. Construir tudo de uma vez atrasa o uso prático e aumenta o risco.

Além disso, até aqui apenas o runner do Antigravity CLI (`agy -p`) estava
implementado em `src/agents/runner.ts`, embora o [[ADR-0002 Local-first, agents only through CLI with structured output]]
e o schema já prevejam o Claude Code (`claude -p`). Com limites semanais
separados entre provedores, o usuário precisa poder escolher entre `agy`
(`gemini-4-neon-high`) e `claude` (`opus`, esforço `high`) diretamente pelo
binário `claude`.

Por fim, o objetivo pedagógico do `lubu` é melhorar a capacidade de construir
provas e soluções sem brechas lógicas: entregar código corrigido pronto
atrapalha o aprendizado.

## Decision

1. **Dividir o avaliador em fatias graduais**, começando por `T07a` (avaliador
   estático de uma tentativa + revisão do `writeup.md` + perguntas socráticas
   no relatório, sem compilação/execução nem migração de banco).

2. **Adicionar `claudeRunner` em `src/agents/runner.ts`**:
   - Executa `claude -p <prompt> --model <model> --effort <effort> --output-format json --json-schema <schema-json> --tools "" --no-session-persistence`
     em diretório temporário vazio, com timeout e detecção de cota.
   - Lê o envelope JSON do Claude Code (`is_error`, `structured_output`,
     `result`, `usage`) e valida a resposta contra o schema zod — devolvendo o
     mesmo `AgentResult<T>` do `agyRunner`.
   - O executável vem de `LUBU_CLAUDE_BIN` (padrão `claude`).

3. **Comando `lubu eval <target>` e persistência na tabela `evaluation`**:
   - `<target>` aceita `attempt_id` numérico, id de problema (`cf:2293B`) ou
     caminho de arquivo (`source_ref`, pegando a tentativa mais recente com
     código).
   - Se `--writeup` não for passado, procura `writeup.md` na pasta da unidade
     do `source_ref` no `~/comp`.
   - Prompt e schema (`schema_id: "attempt-eval"`, `schema_version: 1`):
     devolvem resumo, complexidade de tempo/espaço, gargalos, armadilhas
     (`pitfall` validados contra a dimensão `pitfall` da taxonomia), revisão de
     brechas lógicas do `writeup.md` (quando presente) e **perguntas socráticas**
     (proibindo explicitamente devolver código corrigido pronto).
   - Grava `agent_run` e `evaluation` (tabelas já existentes no schema SQLite)
     e reaproveita o cache por hash de entrada + agente + modelo + esforço,
     salvo com `--force`.
   - Configurável em `config.yaml` (`agents.eval: { agent, model, effort }`) e
     por flags `--agent agy|claude`, `--model <id>`, `--effort low|medium|high`.

## Alternatives considered

- **Implementar compilação/sanitizers e stress test já na primeira task** —
  aumentaria demais o escopo inicial; ficam como `T07b` e `T07c`, enriquecendo
  o mesmo comando `lubu eval`.
- **Rodar Claude Opus através do `agy`** — consumiria a mesma cota semanal do
  `agy`; usar o binário `claude` diretamente mantém as cotas independentes.

## Consequences

- `lubu eval` já funciona sem nenhuma migração SQLite e pode alternar entre
  `agy` e `claude` a qualquer momento.
- `writeup.md` passa a ser revisado quanto a brechas lógicas junto com o código.
- Nenhum teste executa `claude` nem `agy` reais: o runner recebe um executável
  falso (ou `AgentRunner` fake).

## Rollback plan

Reverter os commits de `T07a`, remover `src/agents/eval/`, `src/cli/eval.ts`,
`claudeRunner` em `src/agents/runner.ts` e o campo `agents.eval` em
`src/store/config.ts`, e registrar um ADR de rollback apontando para
`ADR-T07a-1`.
