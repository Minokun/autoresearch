---
name: autoresearch:predict
description: "5 expert personas debate proposed changes before implementation"
argument-hint: "[Scope: <glob>] [Goal: <text>] [--depth shallow|standard|deep] [--adversarial] [--chain <targets>] [--no-swarm] [--swarm]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY.

## Parse Arguments

Extract from $ARGUMENTS:
- `Scope:` or `--scope` — file globs to analyze
- `Goal:` or `--goal` — focus area for analysis
- `Depth:` or `--depth` — shallow (3 personas, 1 round), standard (5, 2), deep (8, 3)
- `--personas N` — override persona count (3-8)
- `--rounds N` — override debate rounds (1-3)
- `--adversarial` — use hostile reviewer personas instead of default
- `--budget N` — max findings across all personas (default 40)
- `--fail-on <severity>` — CI gate: exit non-zero if findings at/above threshold
- `--incremental` — reuse existing knowledge files, update only changed files
- `--chain`, `--<subcommand>`
- `--no-swarm` / `--serial` — opt out of Swarm Mode and run the sequential persona & debate phases below
- `--swarm` — explicit backward-compatible alias for pure read-only Mode B Swarm parallel persona analysis and `#debate` cross-examination (`file:line` evidence, max 2 rounds; `references/swarm-protocol.md`; already **ON by default** on Swarm-capable hosts)

Remaining text not matching flags = goal description.

## Setup (if Scope or Goal missing)

request_user_input (single batch):
  Q1 (Scope): "Which files to analyze?" — suggested globs + entire codebase
  Q2 (Goal): "What should personas focus on?" — code quality, security, performance, architecture, all
  Q3 (Depth): "How deep?" — shallow (3 personas, 1 round), standard (5, 2 — recommended), deep (8, 3)
  Q4 (Chain): "After analysis, chain to?" — debug, security, fix, ship, scenario, no chain
If all provided → skip.

## Phase 1: Reconnaissance

Scan all in-scope files. Build structured knowledge:
- File inventory with purpose annotations
- Dependency graph (imports/exports)
- API surface (routes, handlers, types)
- Data flow (inputs → processing → outputs → storage)
- Existing test coverage map

## Phase 2: Persona Generation

Load `references/predict-personas.md` for persona definitions.

**Default set (5):** Architect, Security Analyst, Performance Engineer, Reliability Engineer, Devil's Advocate (extended to 8 via Extended Deep-Mode Personas when `--depth deep` or `--personas > 5`).
**Adversarial set (--adversarial):** Breaker, Cheater, Scaler, Newbie, Malicious Insider (supplemented from Extended Deep-Mode Personas if `--personas > 5`).
**Count slicing:** Take the first `N` personas from the active set (`N` from `--personas N`, or depth preset: shallow=3, standard=5, deep=8).

Each persona receives: task description + codebase knowledge + their specific evaluation criteria.
Personas are isolated — no shared context between them.

## Phase 3: Independent Analysis

Each persona analyzes the codebase independently:
- Read relevant code through their lens
- Produce findings with: title, severity, confidence (0-100%), file:line, recommendation
- Max findings per persona: budget / persona_count

## Phase 4: Debate (per round)

For each debate round:
1. Present all personas' findings to each other
2. Each persona can: challenge findings, raise new issues, change confidence
3. Cross-examination: personas must respond to challenges with evidence
4. No persona can dismiss without counter-evidence

> **Swarm Mode (Mode B Read-Only Default-ON; opt-out `--no-swarm` / `--serial`):** By default on Swarm-capable hosts (Antigravity `swarm`, Claude Code Agent Teams, DSH `dsh-agent-team`), unless `--no-swarm`/`--serial` or `--dry-run` is passed (`--swarm` accepted as explicit alias; `--dry-run` prints planned topology without spawning), check the **Auto-Scale Guard** first: if `--depth shallow` or the target scope is 1–2 small files, print `[swarm] auto-serial: <reason>` and run the sequential Phases 3–5 protocol below. Otherwise follow **Mode B (pure read-only)** in `references/swarm-protocol.md` (`swarm-ctl.mjs init --mode debate`): run Phase 3 personas in parallel cold-start read-only workers (`workspace:"inherit"`), cross-examine in `#debate` (max 2 rounds, `file:line` evidence required, retaining anti-herd isolation), and synthesize consensus directly (**skip `verify-poc`, `fix`, and `blind-judge`**). If `--no-swarm`/`--serial` is passed or the host lacks native swarm/team tools, fall back silently to the sequential Phases 3–5 protocol above.

## Phase 5: Consensus

Synthesizer aggregates all findings:
1. Deduplicate (same file:line + same issue = merge, keep highest severity)
2. Resolve conflicts (if personas disagree, note dissent)
3. **Anti-herd check:** if all personas agree on everything, synthesizer MUST find at least 1 counter-argument
4. Rank by: severity × average confidence × persona agreement count

## Phase 6: Report

Create output directory: `autoresearch/predict-{YYMMDD}-{HHMM}/`

Write:
- `summary.md` — top findings, consensus view, risk assessment
- `debate.md` — full persona analysis + debate transcript
- Per-persona sections with individual findings

Print to console: top 10 findings ranked by severity × confidence.

## Phase 7: CI Gate

If `--fail-on` set: check findings against threshold. Exit non-zero if exceeded.

## Chain Handoff

Write handoff.json: version "2.1.0", source "predict", timestamp, status (COMPLETE|ERROR), findings = consensus findings with severity + confidence + file:line, config{scope, goal, depth}.
Invoke next target in --chain order via the `autoresearch` skill's Subcommand routing.
