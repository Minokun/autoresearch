---
name: autoresearch:plan
description: "Convert a goal into validated Scope, Metric, Direction, Verify config"
argument-hint: "[Goal: <text>] [--chain <targets>] [--skip-contract-probe]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY.

## Parse Arguments

Extract from $ARGUMENTS:
- `Goal:` — text after keyword, or full $ARGUMENTS if no keyword
- `--chain <targets>` — comma-separated downstream commands
- `--skip-contract-probe` — explicit user override to allow `--chain` auto-advance past `CONTRACT_PROBE_BLOCKED` (records `contract_probe.overridden: true`)
- `--<subcommand>` — chain shorthand

Remaining text = goal description.

## Upstream Handoff Ingestion (when chained from `improve` / `reason` / `probe` / Orchestrator or given `handoff.json`)

If invoked with an upstream `handoff.json` (from `improve`, `reason`, `probe`, or Orchestrator, or via `--from-improve`):
1. Read `findings[]`, `selected_direction` (from `reason`), and any `experiment_seed` entries (if multiple candidates exist, ask user which seed/direction to plan via `request_user_input`).
2. If `experiment_seed.measurable == false` → do NOT fabricate a proxy metric; advise routing via `experiment_seed.recommended_route` (e.g. `reason`, `probe`, or `build-feature` TDD ladder) and exit cleanly unless user overrides.
3. If `experiment_seed.measurable == true` or `selected_direction` is concrete → pre-fill `Goal`, `Scope`, `Metric`, `Direction`, `Guard`, `Confirm`, and `Holdout` hints from upstream and skip redundant `Setup` questions. Do **not** bypass Phase 0.5 on external boundaries unless upstream `handoff.json` already records `contract_probe.status === "VERIFIED"` (or `oracle_audit.live_parity_status === "LIVE_PARITY_VERIFIED"` from `discover`) for the same target surface/version/schema; only when upstream verification matches (or Phase 0.5 is `NOT_APPLICABLE`) jump directly to `Verify` derivation + `screen-cmd` + dry-run.

## Setup (if Goal missing)

request_user_input (single batch):
  Q1 (Goal): "What do you want to achieve?" — open text
  Q2 (Type): "What kind of goal?" — improve a metric, fix errors, audit security, explore edge cases, document code, ship something
If Goal provided → skip.

## Phase 0: Safe Auto-Discovery

Before executing any auto-discovered repository test, lint, or benchmark command:
1. **Safety Screen First**: run `bash <skill_dir>/scripts/orchestrate.sh screen-cmd "<cmd>"` BEFORE probing or running any discovered command; refuse immediately on `refuse`.
2. **Headroom Check (Pass-Rate Only)**: verify `baseline < 100%` headroom ONLY when optimizing a pass-rate or coverage metric. Never reject a 100%-passing test suite on latency, throughput, memory, or other behavior-preserving optimization goals (where 100% pass rate serves as the `Guard`).

## Phase 0.5: Read-Only External Contract Probe

- **Trigger**: Run whenever the goal touches an external CLI, live/prod DB, cloud auth/API, or physical hardware. For pure local deterministic tasks, mark `contract_probe.status = "NOT_APPLICABLE"`.
- **Run Directory**: Create `autoresearch/plan-{YYMMDD}-{HHMM}/` whenever Phase 0.5 runs or `--chain` is set (matching `discover`, `reason`, and `rsi`).
- **Two-Layer Read-Only Contract (`scripts/orchestrate.sh` unchanged)**:
  - *Known limit*: `screen-cmd` blocks backticks (`` ` ``), `$...`, brace expansions, and non-allowlisted remote `postgres://` URLs — not HTTP or SQL verbs.
  - **Layer 1 (Protocol rules before execution)**:
    1. **CLI/API**: `--help`, version, list, or `GET` only (forbid `POST`/`PUT`/`PATCH`/`DELETE`, login/token-reset, and write flags); probe pending auth states (`PAT_BATCH_AUTH_PENDING`), browser-launch flags, async delay/pagination, and single-session token exclusivity.
    2. **Data/DB**: enforce read-only role/mode (`default_transaction_read_only=on` for Postgres; `readonly=1` / `SETTINGS readonly = 1` for ClickHouse), and run `LIMIT 5` / `DESCRIBE` (`DESCRIBE TABLE` in ClickHouse) / `max(date)` comparing offline cache vs live source for column semantics (e.g., early-redemption date overwrite) and freshness lag.
    3. **Hardware/Cloud**: read device ID, NVS, cloud registration, and reset/boot path before provisioning or OTA edits.
  - **Layer 2 (`screen-cmd`)**: screen every shell probe via `bash <skill_dir>/scripts/orchestrate.sh screen-cmd "<cmd>"` before running it. Never bypass refusals; on `rc=1`, prefer secret-free MCP/CLI wrappers, else print the exact command for one-shot human run or record `CONTRACT_PROBE_BLOCKED: screen_cmd_refused_needs_human_run`. Never fabricate contracts from docs or training weights.
- **Record**: Track `contract_probe: { status: "VERIFIED"|"CONTRACT_PROBE_BLOCKED"|"NOT_APPLICABLE", checks: [], unresolved: [], overridden: false }` (setting `overridden: true` only when `--skip-contract-probe` is explicitly passed) and persist it in `<run_dir>/handoff.json`.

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
For Quant/Portfolio/Trading or CV/Detection/ML goals, read `references/domain-anti-goodhart.md` when drafting `Guard-Metric` and anti-Goodhart rules.
Derive a behavior/resource Guard and a held-out confirmation plan separately
from the headline metric; do not let the optimized metric certify itself.

For subjective / non-mechanically-verifiable goals:
- Never fabricate proxy metrics — route strictly to `$autoresearch reason` or report `L3_BLOCKED` with the exact missing mechanical prerequisite.

## Phase 4: Derive Verify Command

1. Identify how to extract the metric as a number from a shell command (when wrapping regex, JSONPath, or numeric assertions, prefer piping stdout into `node <skill_dir>/scripts/assert-eval.mjs --config <rules.json>` — strictly `stdin`-only, emitting exit-0 Diagnostics JSON unless `--strict-exit` is passed for `Guard`, or `--expect-fail` in a negative smoke fixture)
2. Propose Verify command (e.g., `npm test -- --coverage | grep "All files" | awk '{print $10}'`) and optionally a clean negative smoke check for `rsi-gate.mjs init --smoke-cmd "<negative-fixture | assert-eval.mjs --config <rules.json> --expect-fail>"` (exits `0` only if known-bad stdin actually fails)
3. **Safety screen:** run `bash <skill_dir>/scripts/orchestrate.sh screen-cmd "<cmd>"` (check for `rm -rf`, fork bombs, `curl|sh`, credentials) BEFORE dry-running
4. Dry-run the Verify command → confirm it outputs a valid number (or valid Diagnostics JSON)
5. If dry-run fails → adjust command and retry

## Phase 5: Derive Guard & RSI Readiness Check

Propose a Guard command if applicable:
- Test suite: `npm test` / `pytest` / `go test ./...`
- Type check: `tsc --noEmit` / `mypy`
- Build: `npm run build`
- None if not applicable

**RSI Readiness Check (`recommended_executor: "rsi" | "classic"`):**
Evaluate whether the goal/repo exhibits high-overfit, stochastic, quant/trading, ML/ranking/retrieval/prompt, multi-module coupled, or continuous milestone-evolution signals (or `--rsi` / Orchestrator targets `rsi`). When true:
- Also derive `Confirm:` (out-of-sample / multi-seed / held-out dev slice), `Guard-Metric:` bounds, and `Holdout:` patterns (never place evaluators or holdouts inside `Scope`).
- When optimizing a composite metric (`F1`, `Sharpe`, composite score) with a `Confirm` split, lock **both** splits' core floor metrics in `Guard-Metric` using stage-namespaced keys (e.g., `verify.recall_50 >= 0.50; confirm.recall_50 >= 0.50` or `confirm.max_dd >= -0.15`) so silent `Confirm` degradation is rejected in-loop BEFORE burning the sealed `Holdout`.
- Default `recommended_executor` to `"rsi"` (keep `"classic"` only for simple, single-file, deterministic micro-optimizations).

## Phase 6: Suggest Iterations

Based on goal complexity:
- Simple metric improvement → 10-15
- Moderate refactoring → 20-25
- Complex multi-file changes → 30+
- Recommend bounded default, mention `Iterations: unlimited` option

## Phase 7: Present Config

Output a ready-to-run autoresearch config block (emit `$autoresearch rsi` when RSI Readiness Check recommends `"rsi"`; `$autoresearch` Classic only for simple deterministic single-file tasks):

```
$autoresearch rsi   # or $autoresearch for simple deterministic single-file loops
Goal: {derived goal}
Scope: {derived globs}
Metric: {derived metric}
Direction: {higher_is_better|lower_is_better}
Verify: {derived command}
Confirm: {derived confirm command or omit}
Guard: {derived guard or omit}
Guard-Metric: {derived quantitative bounds or omit}
Holdout: {sealed holdout pattern or omit}
Iterations: {suggested count}
```

Ask user: "Run this config now, or adjust?"

## Chain Handoff

Whenever `--chain` is set **or** Phase 0.5 (`contract_probe`) ran (creating `autoresearch/plan-{YYMMDD}-{HHMM}/` if not already created):
- Write `<run_dir>/handoff.json`: `version: "2.1.0"`, `source: "plan"`, `timestamp`, `status` (`"COMPLETE"` or `"CONTRACT_PROBE_BLOCKED"`), `contract_probe` (`{ status: "VERIFIED"|"CONTRACT_PROBE_BLOCKED"|"NOT_APPLICABLE", checks: [], unresolved: [], overridden: false }`), `recommended_executor` (`"rsi"` | `"classic"`), `rsi_signals` (`[string]`), `config` (`Goal`, `Scope`, `Metric`, `Direction`, `Verify`, optional `Confirm`, `Guard`, `Guard-Metric`, `Holdout`, `Iterations`).
- **Hard `--chain` Halt Gate**: On `CONTRACT_PROBE_BLOCKED` (unless `--skip-contract-probe` is explicitly passed, setting `contract_probe.overridden: true`), write `handoff.json.status = "CONTRACT_PROBE_BLOCKED"` (not `"COMPLETE"`), populate `contract_probe.unresolved[]`, and **halt `--chain` auto-advance** until resolved, manually verified, or explicitly overridden via `--skip-contract-probe`.
- Otherwise, if `--chain` is set, invoke next target via the `autoresearch` skill's Subcommand routing, with the derived config.

## Closeout

Follow `references/knowledge-loop.md`: when `<run_dir>` exists, propose at most `<= 2` concise `autoresearch/LEARNINGS.md` entries (confirm via `request_user_input` unless `--persist-memory` was passed) and persist approved entries via `node <skill_dir>/scripts/learnings.mjs append autoresearch/LEARNINGS.md --type <VALIDATED|DEAD_END|DECISION|CORRECTION> --source <run_dir> --summary "<text>" [--scope "<glob>"] --resolve-origin`. Inside a git repo when `<run_dir>` exists, run `bash <skill_dir>/scripts/orchestrate.sh closeout-check . --run-dir <run_dir>` and surface any non-empty `warnings[]` before concluding.
