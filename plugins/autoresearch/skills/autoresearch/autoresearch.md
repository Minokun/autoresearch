---
name: autoresearch
description: "Autonomous iteration loop: modify, verify, keep/discard against any metric"
argument-hint: "[Goal: <text>] [Scope: <glob>] [Metric: <text>] [Verify: <cmd>] [Guard: <cmd>] [Iterations: N] [--evals] [--no-swarm]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY — do not deliberate before reading this protocol and (unless `--no-swarm`/`--serial` is passed) `references/swarm-protocol.md`.

## Parse Arguments

Extract from $ARGUMENTS:
- `Goal:` — what to improve
- `Scope:` or `--scope` — file globs
- `Metric:` — what to measure
- `Direction:` — higher_is_better (default) or lower_is_better
- `Verify:` — shell command that outputs a number
- `Confirm:` — optional confirmation command (e.g. multi-seed or held-out dev slice) run ONLY when `Verify` beats the incumbent
- `Min-Delta:` — optional minimum improvement margin required to promote a candidate (prevents Winner's Curse on noisy metrics)
- `Guard:` — optional safety command (must always pass)
- `Guard-Metric:` — optional quantitative guardrail threshold (e.g. `p99 <= 200`, `cost <= 0.02`, checked alongside `Guard`)
- `Iterations:` or `--iterations` — integer N for bounded mode (default: 25). "unlimited" for unbounded.
- `--evals` — enable mid-loop checkpoints
- `--evals-interval N` — checkpoint frequency override
- `--chain <targets>` — comma-separated downstream commands
- `--no-fork` — disable fork-and-flush rounds
- `Forks: K` — branches per fork-and-flush round (default 4)
- `Guided: R` — fraction of each round's branches that get an Advisor-assigned experiment (default 0.5); the rest are random
- `--no-swarm` / `--serial` — opt out of Swarm Mode and force the single-agent serial loop + `fork-and-flush` protocol below
- `--swarm` — explicit backward-compatible alias for Mode A-Classic Swarm (`references/swarm-protocol.md`; already **ON by default** on Swarm-capable hosts)
- `Swarm-Workers: N` — number of parallel explorer workers when Swarm Mode is active (default 3)
- `--shared-resource` — serialize shared GPU/DB evaluations via a single `evaluator` queue in Swarm Mode (or sequential fork in serial mode)

## Setup (if required context missing)

If Goal, Scope, Metric, or Verify missing → use request_user_input (single batched call):
  Q1 (Goal): "What do you want to improve?"
  Q2 (Scope): "Which files?" — suggest globs from project
  Q3 (Metric+Verify): "How to measure? Provide a shell command that outputs a number"
  Q4 (Guard): "Safety command that must always pass?" — options: test cmd, build cmd, skip
If ALL provided inline → skip setup, proceed directly.

## Conditional Performance Reference

If Goal or Metric targets performance, latency, throughput, runtime, CPU,
memory, allocations, binary size, power, energy, bandwidth, or compute cost, read
`references/behavior-preserving-optimization.md` in the autoresearch skill directory
before establishing the baseline. Apply its exploration/confirmation split: a
metric-improving `keep` is an exploratory incumbent, not proof that behavior is
preserved.

If Goal or Metric targets algorithms, ML models, ranking, retrieval, prompts,
or stochastic/noisy benchmarks, also read `references/algorithm-experiment-protocol.md`
before establishing the baseline (multi-seed reproducibility, holdout isolation,
and equal-budget fairness).

## Precondition Checks

1. Verify git repo exists (`git rev-parse --git-dir`)
2. Check clean working tree (`git status --porcelain`) — warn if dirty
3. If currently on `main` or `master`, recommend creating an isolated experiment branch (`git checkout -b autoresearch/exp-{YYMMDD}-{HHMM}`) before looping
4. Check for stale lock files, detached HEAD
5. Screen `Verify`, `Confirm` (if set), and `Guard` (if set) via `scripts/orchestrate.sh screen-cmd` before running any of them
6. If Guard set → run Guard to establish guard baseline
7. Fail fast on any critical issue. Warn on non-critical.

## Verify Safety Screen

Before first dry-run, screen **all derived/configured commands (`Verify`, `Confirm`, and `Guard`)** (via `scripts/orchestrate.sh screen-cmd` and inspection) for: rm -rf, fork bombs, curl|sh, embedded credentials, unsafe DB URLs, or outbound writes. Refuse dangerous commands in any field.

## Establish Baseline (Iteration 0)

1. Create output directory: `autoresearch/loop-{YYMMDD}-{HHMM}/`
2. Write TSV header: `# metric_direction: {direction}\niteration\ttimestamp\tcommit\tmetric\tdelta\tguard\tguard-metric\tstatus\tdescription`
3. Run Verify command → extract numeric metric
4. Record as iteration 0 in TSV: `0\t{timestamp}\t{commit}\t{metric}\t0.0\t{guard}\t-\tbaseline\tinitial state`

## Iteration Loop

### Execution Mode Decision Gate (Swarm Default-ON; opt-out `--no-swarm` / `--serial`)

**Never silently inject `--no-swarm` or `--serial`.** Before starting Iteration 1, evaluate in order:
1. **Multi-Track / Multi-Milestone Goal (2+ disjoint scopes):** fan out independent tracks concurrently via **Mode C** (`swarm-ctl.mjs init --mode pipeline`), applying rules 2–4 inside each track.
2. **User Opt-Out (`--no-swarm` / `--serial`) or Host Lacks Native Swarm/Team Primitives:** fall back silently to the serial Iteration Loop + `fork-and-flush` protocol below.
3. **Auto-Scale Guard:** triggers ONLY when `Iterations <= 5`, OR (**single-file `Scope`** with no multi-file glob AND `Iterations <= 8` AND single `Verify < 60s`), OR trivial single-parameter sweep. Print `[swarm] auto-serial: <reason>` and run the serial Iteration Loop below.
4. **Default (Swarm-Capable Host — Mode A-Classic):** Reading this skill explicitly authorizes calling Antigravity's native `swarm` tool (`--swarm` accepted as explicit alias; if `--dry-run`, print planned topology without spawning). Follow **Mode A-Classic** in `references/swarm-protocol.md` (**explicitly NO `rsi-gate.mjs`, NO `rsi-manifest.json`, and NO `diagnostician` required**): initialize `node <skill_dir>/scripts/swarm-ctl.mjs init --run-dir <run_dir> --mode experiment ...`, spawn lightweight isolated workers (`explorer-1..2` or `Swarm-Workers: N`, a `#debate`-excluded `wildcard`, optional `live-critic`, and optional `evaluator` if `--shared-resource`) using native `workspace:"share"` / `git worktree add --detach`, and funnel candidate SHAs through Coordinator's serial `git merge --squash <sha>` -> `Verify`/`Confirm`/`Guard` (Verify-before-Commit) -> commit or clean rollback -> `loop-results.tsv` + `STALE_BASE` cherry-pick stacking.

### Serial Fallback Loop (`--no-swarm` / `--serial` / Auto-Scale Guard)

For each iteration (1 to max_iterations, or unbounded):

### Phase 1: Review (read git history as memory)
- Read last 10-20 lines of results TSV
- Run `git log --oneline -20` — see what worked/failed
- If last iteration was "keep" → run `git diff HEAD~1` to see what improved metric
- Identify: what worked, what failed, what's untried

### Phase 2: Modify
- Based on review, make ONE focused change to improve the metric
- Change must be atomic — one logical unit of work

### Phase 3: Verify & Confirm (before commit)
- Run `Verify` command → extract new metric value and compute delta against the current incumbent
- Check `Min-Delta:` (if configured): candidate must beat incumbent by at least `Min-Delta`
- If `Confirm:` is configured and `Verify` passed → run `Confirm` (multi-seed / variance check); if `Confirm` fails to confirm the gain, mark `discard-noise`
- Candidate passes only when both `Verify` (plus `Min-Delta`) and `Confirm` (if set) pass

### Phase 4: Guard & Guard-Metric (before commit)
- If `Guard:` set → run `Guard` command. If fails → reject regardless of metric improvement
- If `Guard-Metric:` set → check quantitative threshold (record value in TSV `guard-metric` column). If violated → reject

### Phase 5: Decide & Commit (Verify-before-Commit)
- **keep** — metric improved (beyond `Min-Delta`), `Confirm` passed, `Guard`/`Guard-Metric` passed → stage and commit `experiment: {description}` (record commit SHA; keep git history clean with kept commits only)
- **discard** — metric did not beat incumbent or `Guard`/`Guard-Metric` failed → restore modified files (`git checkout -- <changed-files>` and remove untracked temp files); never create `experiment` + `Revert` commit spam
- **discard-noise** — fast `Verify` improved, but `Confirm` failed to reproduce → restore working tree without committing
- **crash** — verify/confirm/guard command aborted → restore working tree without committing
- **no-op** — no change made this iteration
- **hook-blocked** — git hook blocked the commit → log and restore if needed
- **metric-error** — verify output not a valid number → restore working tree without committing

### Phase 6: Log
Append row to TSV: iteration, timestamp, commit/-, metric, delta, guard status, guard-metric, status, description (never skip failed attempts in TSV — negative results are the memory for Phase 1 & Advisor)

### Fork-and-Flush Round
Unless `--no-fork`: when the iteration count reaches a scheduled round (33% and 66% of N; 50% when N < 12;
every 20 when unbounded), or the last 5 iterations since the last `keep` or fork-and-flush round produced no `keep`, run one fork-and-flush round from the
incumbent before the next iteration. Follow `references/fork-and-flush.md`. An early round replaces the next
scheduled one. Of the K branches, `floor(K × R)` are guided (a stateless Advisor assigns each one experiment)
and the rest are random (fresh context, no assignment).

### Eval Checkpoint
If --evals: check if current_iteration % interval == 0 → run checkpoint analysis.

### Bounded Check
If bounded: current_iteration >= max_iterations → exit loop, print summary.

## Summary (after loop ends)

Print: total iterations, kept/discarded counts, starting metric → best metric reached in any lineage, improvement %, top 3 most effective changes, fork rounds run and which ones moved the incumbent, and fork wins by kind (random vs guided).
Follow `references/knowledge-loop.md` to recall prior `autoresearch/LEARNINGS.md` before Phase 1 and distill up to 3 `[VALIDATED]`/`[DEAD_END]` lessons (with user confirmation unless `--persist-memory`) after the loop ends.

## Eval Checkpoint (--evals flag)

If --evals present:
- Compute interval: floor(max_iterations / 3), min 1. Fixed 10 if unbounded. Override: --evals-interval N.
- Every {interval} iterations, pause and analyze current results TSV.
- Print: `--- Eval Checkpoint (iterations {X}-{Y}) ---\nMetric: {start} → {end} ({delta}) | Kept: {n}/{total} | Trend: {up/flat/down}\n{one-line recommendation}\n---`
- If plateau 3+ checkpoints → recommend early stop when `--no-fork` is set, or when at least min(2, rounds scheduled for this N) fork-and-flush rounds have run since the last `keep`. Otherwise the next fork round is the response to the plateau.
- At loop end → full evals summary to evals-summary.md in output directory.

## Chain Handoff

After completion, write handoff.json to output directory: version "2.1.0", source "loop", timestamp, status (COMPLETE|USER_INTERRUPT|BOUNDED|ERROR), results_tsv path, findings[], config{goal, scope, metric, direction, verify}.
Invoke next target in --chain order via the `autoresearch` skill's Subcommand routing. Propagate --evals flag.
