---
name: autoresearch:fix
description: "Crush errors one-by-one until zero remain: tests, types, lint, build"
argument-hint: "[Target: <cmd>] [Scope: <glob>] [Guard: <cmd>] [Iterations: N] [--evals] [--from-debug] [--no-swarm]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY.

## Parse Arguments

Extract from $ARGUMENTS:
- `Target:` or `--target` — command that shows errors (e.g., `npm test`, `tsc --noEmit`)
- `Scope:` or `--scope` — file globs to modify
- `Guard:` or `--guard` — safety command (must always pass)
- `Iterations:` or `--iterations` — default 20. "unlimited" for unbounded.
- `--from-debug` — read handoff.json from previous debug run
- `--category` — filter: test, type, lint, build
- `--evals`, `--evals-interval N`, `--chain`
- `--no-swarm` / `--serial` — opt out of Swarm Mode and run the sequential single-agent error loop below
- `--swarm` — explicit backward-compatible alias for Mode C Disjoint Error-Shard Swarm (`references/swarm-protocol.md`; already **ON by default** on Swarm-capable hosts)
- `Swarm-Workers: N` — override parallel `fixer-*` worker count when Swarm Mode is active

## Setup (if required context missing)

If Target and Scope both missing:
1. Auto-detect failures: run test suite, type checker, linter, build
2. Present results via request_user_input (single batched call):
   Q1 (Fix What): "Found [N] test failures, [M] type errors, [K] lint errors. Fix what?" — everything, only tests, only types, only lint
   Q2 (Guard): "Safety command that must always pass?" — npm test, tsc, npm run build, skip
   Q3 (Scope): "Which files can I modify?" — suggested globs from error locations + all
   Q4 (Launch): "Ready?" — fix until zero, fix with limit, cancel
If all provided → skip setup.
If --from-debug → read handoff.json for scope and findings.

## Precondition Checks

Verify: git repo exists, clean working tree, no lock files, no detached HEAD. Fail fast on critical issues.

## Establish Baseline (Iteration 0)

1. Create output directory: `autoresearch/fix-{YYMMDD}-{HHMM}/`
2. Write TSV header: `# metric_direction: lower_is_better\niteration\ttimestamp\terror_type\terror_fixed\tcommit\tmetric\tdelta\tguard\tstatus\tdescription`
3. Run Target command → count errors (metric = error count, direction = lower_is_better; if `--category` is set, count only errors matching that category)
4. Record baseline as iteration 0 in TSV

## Iteration Loop (until zero errors or max_iterations)

> **Swarm Mode (Mode C Default-ON; opt-out `--no-swarm` / `--serial`):** By default on Swarm-capable hosts (Antigravity `swarm`, Claude Code Agent Teams, DSH `dsh-agent-team`), unless `--no-swarm`/`--serial` or `--dry-run` is passed (`--swarm` accepted as explicit alias; `--dry-run` prints planned topology without spawning), run `Target` once to collect the baseline error list and check the **Auto-Scale Guard**: if there are `< 3` errors total OR all errors reside in a single file / single shared root symbol, print `[swarm] auto-serial: <reason>` and run the sequential Iteration Loop below. Otherwise follow **Mode C (Disjoint Error-Shard Swarm)** in `references/swarm-protocol.md`: initialize `node <skill_dir>/scripts/swarm-ctl.mjs init --run-dir <run_dir> --mode pipeline --incumbent-sha <head_sha> --budget <N> --critique-cap 1`, partition errors by disjoint file/module `write_scopes`, spawn parallel `fixer-*` workers in isolated worktrees (`workspace:"share"` / `isolation:"worktree"` / `git worktree`) claiming shards via `propose --channel pipeline --write-scopes ...` (`scope_conflict` mutex enforced), run targeted checks per shard and `swarm-ctl.mjs submit`, and funnel candidate SHAs through Coordinator's serial `next-eval` -> `git merge --squash <sha>` -> full `Target` + `Guard` (Verify-before-Commit, confirming strict error-count reduction and handling `STALE_BASE` rebases if needed). If `--no-swarm`/`--serial` is passed or the host lacks native swarm/team tools, fall back silently to the sequential Iteration Loop below.

### Phase 1: Review
- Read results TSV + recent `git log --oneline -20`
- Run Target to get current error list
- If error count (for active `--category`, or total) == 0 → exit loop (SUCCESS)

### Phase 2: Prioritize
- If `--category <test|type|lint|build>` is set → filter the candidate error list to that category ONLY before ordering.
- Order: crash/fatal → test failures → type errors → lint → warnings.
- Within category: easiest first (single-file fixes before cross-file).

### Phase 3: Fix ONE Thing
- Pick the highest-priority error
- Make ONE focused fix (atomic — addresses exactly one error)
- Record error type and which error was fixed

### Phase 4: Verify (before commit)
- Run Target → count errors → compute delta
- Expected: error count decreased by 1 or more
- Note: tools like `npm test`, `tsc --noEmit`, and linters legitimately exit non-zero whenever remaining errors > 0. Do NOT treat a non-zero exit with a parseable error count as a crash.

### Phase 5: Guard (before commit)
- If Guard set → run Guard. If fails → reject regardless of error-count drop.

### Phase 6: Decide & Commit (Verify-before-Commit)
- **keep** — error count strictly decreased (even if Target exited non-zero because other errors remain) AND guard passes → stage and commit `experiment: fix {error_type} — {description}`
- **keep (reworked)** — fix needed adjustment, second attempt worked → stage and commit
- **discard** — error count same/increased or guard failed → restore modified files (`git checkout -- <changed-files>`, remove untracked temp files); do NOT pollute git history with `experiment` + `Revert` commits
- **crash** — Target crashed/aborted without producing a parseable error count → restore working tree without committing
- **hook-blocked** — git hook blocked the commit → log and restore if needed
- **metric-error** — target output not parseable → restore working tree without committing

### Phase 7: Log
Append row: iteration, timestamp, error_type, error_fixed, commit/-, metric (error count), delta, guard, status, description

### Eval Checkpoint
If --evals: check if current_iteration % interval == 0 → run checkpoint analysis.

### Bounded Check
If bounded: current_iteration >= max_iterations → exit loop, print summary.

## Summary

Print: total errors fixed, remaining errors, error types distribution, fix success rate.

## Eval Checkpoint (--evals flag)

If --evals present:
- Compute interval: floor(max_iterations / 3), min 1. Fixed 10 if unbounded. Override: --evals-interval N.
- Every {interval} iterations, pause and analyze current results TSV.
- Print: `--- Eval Checkpoint (iterations {X}-{Y}) ---\nErrors: {start} → {end} ({delta}) | Kept: {n}/{total} | Trend: {up/flat/down}\n{one-line recommendation}\n---`
- If plateau 3+ checkpoints → recommend early stop.
- At loop end → full evals summary to evals-summary.md in output directory.

## Chain Handoff

After completion, write handoff.json to output directory: version "2.1.0", source "fix", timestamp, status (COMPLETE|USER_INTERRUPT|BOUNDED|ERROR), results_tsv path, findings = unfixed errors, config{target, scope, guard}.
Invoke next target in --chain order via the `autoresearch` skill's Subcommand routing. Propagate --evals flag.
