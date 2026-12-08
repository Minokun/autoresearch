---
name: autoresearch:plan
description: "Convert a goal into validated Scope, Metric, Direction, Verify config"
argument-hint: "[Goal: <text>] [--chain <targets>]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY.

## Parse Arguments

Extract from $ARGUMENTS:
- `Goal:` — text after keyword, or full $ARGUMENTS if no keyword
- `--chain <targets>` — comma-separated downstream commands
- `--<subcommand>` — chain shorthand

Remaining text = goal description.

## Upstream Handoff Ingestion (when chained from `improve` or given `handoff.json`)

If invoked with an upstream `improve` `handoff.json` (or `--from-improve`):
1. Read `findings[]` and locate selected `experiment_seed` entries (if multiple, ask user which seed to plan via request_user_input).
2. If `experiment_seed.measurable == false` → do NOT fabricate a proxy metric; advise routing via `experiment_seed.recommended_route` (e.g. `probe` → `build-feature` TDD ladder) and exit cleanly unless user overrides.
3. If `experiment_seed.measurable == true` → pre-fill `Goal`, `Scope`, `Metric`, `Direction`, and `Guard` from `experiment_seed`, skip redundant `Setup` questions, and jump directly to `Verify` derivation + `screen-cmd` + dry-run.

## Setup (if Goal missing)

request_user_input (single batch):
  Q1 (Goal): "What do you want to achieve?" — open text
  Q2 (Type): "What kind of goal?" — improve a metric, fix errors, audit security, explore edge cases, document code, ship something
If Goal provided → skip.

## Phase 0: Safe Auto-Discovery

Before executing any auto-discovered repository test, lint, or benchmark command:
1. **Safety Screen First**: run `bash <skill_dir>/scripts/orchestrate.sh screen-cmd "<cmd>"` BEFORE probing or running any discovered command; refuse immediately on `refuse`.
2. **Headroom Check (Pass-Rate Only)**: verify `baseline < 100%` headroom ONLY when optimizing a pass-rate or coverage metric. Never reject a 100%-passing test suite on latency, throughput, memory, or other behavior-preserving optimization goals (where 100% pass rate serves as the `Guard`).

## Phase 1: Analyze Goal

Parse the goal to determine:
- Is it measurable? (metric-driven vs subjective)
- What's the natural scope? (files, modules, entire codebase)
- What subcommand fits best? (core loop, fix, debug, security, etc.)

## Phase 2: Derive Scope

1. Scan project structure
2. Identify files relevant to the goal
3. Propose file globs
4. If ambiguous → ask user to confirm

## Phase 3: Derive Metric + Direction

For metric-driven goals:
- Identify what to measure (test coverage, error count, bundle size, latency, etc.)
- Determine direction: higher_is_better or lower_is_better
- Propose metric name and description

For performance, latency, throughput, runtime, CPU, memory, allocations, binary
size, power, energy, bandwidth, or compute-cost goals, read
`references/behavior-preserving-optimization.md` in the autoresearch skill directory.
Derive a behavior/resource Guard and a held-out confirmation plan separately
from the headline metric; do not let the optimized metric certify itself.

For subjective / non-mechanically-verifiable goals:
- Never fabricate proxy metrics — route strictly to `$autoresearch reason` or report `L3_BLOCKED` with the exact missing mechanical prerequisite.

## Phase 4: Derive Verify Command

1. Identify how to extract the metric as a number from a shell command (when wrapping regex, JSONPath, or numeric assertions, prefer piping stdout into `node <skill_dir>/scripts/assert-eval.mjs --config <rules.json>` — strictly `stdin`-only, emitting exit-0 Diagnostics JSON unless `--strict-exit` is passed for `Guard`)
2. Propose Verify command (e.g., `npm test -- --coverage | grep "All files" | awk '{print $10}'`)
3. **Safety screen:** run `bash <skill_dir>/scripts/orchestrate.sh screen-cmd "<cmd>"` (check for `rm -rf`, fork bombs, `curl|sh`, credentials) BEFORE dry-running
4. Dry-run the Verify command → confirm it outputs a valid number (or valid Diagnostics JSON)
5. If dry-run fails → adjust command and retry

## Phase 5: Derive Guard (optional)

Propose a Guard command if applicable:
- Test suite: `npm test` / `pytest` / `go test ./...`
- Type check: `tsc --noEmit` / `mypy`
- Build: `npm run build`
- None if not applicable

## Phase 6: Suggest Iterations

Based on goal complexity:
- Simple metric improvement → 10-15
- Moderate refactoring → 20-25
- Complex multi-file changes → 30+
- Recommend bounded default, mention `Iterations: unlimited` option

## Phase 7: Present Config

Output a ready-to-run autoresearch config block:

```
$autoresearch
Goal: {derived goal}
Scope: {derived globs}
Metric: {derived metric}
Direction: {higher_is_better|lower_is_better}
Verify: {derived command}
Guard: {derived guard or omit}
Iterations: {suggested count}
```

Ask user: "Run this config now, or adjust?"

## Chain Handoff

If --chain set:
- Write handoff.json: version "2.1.0", source "plan", timestamp, status COMPLETE, config = derived config block
- Invoke next target via the `autoresearch` skill's Subcommand routing, with the derived config
