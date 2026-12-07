---
name: autoresearch:debug
description: "Hunt bugs with scientific method: hypothesize, test, falsify, repeat"
argument-hint: "[Scope: <glob>] [Symptom: <text>] [Iterations: N] [--fix] [--evals] [--no-swarm] [--swarm]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY.

## Parse Arguments

Extract from $ARGUMENTS:
- `Scope:` or `--scope` — file globs to investigate
- `Symptom:` or `--symptom` — error message or behavior description
- `Iterations:` or `--iterations` — default 15. "unlimited" for unbounded.
- `--fix` — shorthand for `--chain fix`
- `--severity` — filter: critical, high, medium, low
- `--technique` — force specific technique
- `--evals`, `--evals-interval N`, `--chain`
- `--no-swarm` / `--serial` — opt out of Swarm Mode and run the sequential hypothesis loop below
- `--swarm` — explicit backward-compatible alias for Mode C Race-to-Repro Swarm parallel technique sharding and dynamic `verify-poc`/`fix` handoff (`references/swarm-protocol.md`; already **ON by default** on Swarm-capable hosts)

## Setup (if required context missing)

If Scope and Symptom both missing:
1. Auto-scan: run tests, lint, typecheck to detect existing failures
2. request_user_input (single batch):
   Q1 (Issue): "What's the problem?" — hunt all bugs, specific error, failing tests, CI failure, performance
   Q2 (Scope): "Which files?" — suggested globs + entire codebase
   Q3 (Depth): "How deep?" — quick (5), standard (15), deep (30+), unlimited
   Q4 (After): "When bugs found?" — report only, find and fix (--chain fix), chain to other, ask each time
If all provided → skip.

## Investigation Techniques

| Technique | When to Use |
|---|---|
| Binary search | Know when it worked, find when it broke |
| Differential | Compare working vs broken state |
| Minimal reproduction | Simplify to smallest failing case |
| Trace | Follow execution path through code |
| Pattern search | Grep for known anti-patterns |
| Working backwards | Start from error, trace to root cause |

## Establish Baseline (before loop)

1. Auto-scan for failures if no symptom provided
2. Create output directory: `autoresearch/debug-{YYMMDD}-{HHMM}/`
3. TSV header: `# metric_direction: higher_is_better\niteration\ttimestamp\thypothesis\tstatus\ttechnique\tevidence\tfile_line`
4. Metric = cumulative confirmed findings count

## Iteration Loop

> **Swarm Mode (Mode C Race-to-Repro Default-ON; opt-out `--no-swarm` / `--serial`):** By default on Swarm-capable hosts (Antigravity `swarm`, Claude Code Agent Teams, DSH `dsh-agent-team`), unless `--no-swarm`/`--serial` or `--dry-run` is passed (`--swarm` accepted as explicit alias; `--dry-run` prints planned topology without spawning), check the **Auto-Scale Guard** first: if the stack trace/error pinpoints a single file + single line with no competing hypotheses, print `[swarm] auto-serial: <reason>` and run the sequential Iteration Loop below. Otherwise follow **Mode C (Race-to-Repro)** in `references/swarm-protocol.md` (`swarm-ctl.mjs init --mode pipeline --critique-cap 1`): dispatch parallel technique-sharded investigators (`Trace`, `Differential`, `Pattern`, `Binary-search`) claiming shards via `propose --channel pipeline` (no forced 2-round `#debate`). **Race-to-Repro Early Halt:** the first investigator to confirm a Minimal Reproduction broadcasts `[FOUND_REPRO]` and closes the race via `node <skill_dir>/scripts/swarm-ctl.mjs close --state <run_dir>/swarm-state.json --reason found_repro` to halt sibling scouts immediately, then hands off to root-cause writeup or an isolated `fix` worktree worker when `--fix` is set. If `--no-swarm`/`--serial` is passed or the host lacks native swarm/team tools, fall back silently to the sequential Iteration Loop below.

### Phase 1: Review Context
- Read results TSV (past findings)
- Assess: what's been tested, what vectors remain
- If no hypotheses left → early stop

### Phase 2: Hypothesize
- Form ONE specific, falsifiable hypothesis
- Format: "I hypothesize that {X} because {evidence}. Test by {Y}."
- Hypothesis must be testable and different from all previous

### Phase 3: Investigate
- Apply appropriate technique for this hypothesis
- Read relevant code, run targeted tests, check logs
- Collect evidence (file:line references required)

### Phase 4: Classify
- **confirmed** — hypothesis correct, bug found with evidence
- **disproven** — hypothesis wrong, evidence against it
- **inconclusive** — can't prove or disprove, needs different approach

### Phase 5: Log
Append to TSV: iteration, timestamp, hypothesis, status, technique, evidence, file_line

### Eval Checkpoint
If --evals: check if current_iteration % interval == 0 → run checkpoint analysis.

### Bounded Check
If bounded: current_iteration >= max_iterations → exit loop, print summary.

## Summary

Print: total hypotheses tested, confirmed/disproven/inconclusive counts, and confirmed bugs with severity and file:line. If `--severity <level>` is set (`critical|high|medium|low`), filter the surfaced summary findings and `handoff.json` findings to items at or above that minimum severity threshold (while preserving all confirmed rows with their severity in `debug-results.tsv`).
Follow `references/knowledge-loop.md` to check prior `autoresearch/LEARNINGS.md` entries before hypothesizing and optionally persist up to 3 confirmed root causes / `[DEAD_END]` traps.

## Eval Checkpoint (--evals flag)

If --evals present:
- Compute interval: floor(max_iterations / 3), min 1. Fixed 10 if unbounded. Override: --evals-interval N.
- Every {interval} iterations, pause and analyze current results TSV.
- Print: `--- Eval Checkpoint (iterations {X}-{Y}) ---\nFindings: {confirmed} confirmed | Trend: {up/flat/down}\n{one-line recommendation}\n---`
- If plateau 3+ checkpoints (no new confirmed) → recommend early stop.
- At loop end → full evals summary to evals-summary.md in output directory.

## Chain Handoff

After completion, write handoff.json to output directory: version "2.1.0", source "debug", timestamp, status (COMPLETE|USER_INTERRUPT|BOUNDED|ERROR), results_tsv path, findings = confirmed bugs with severity + file:line, config{scope, symptom}.
If --fix flag → chain to fix automatically.
Invoke next target in --chain order via the `autoresearch` skill's Subcommand routing. Propagate --evals flag.
