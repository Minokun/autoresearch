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
- `--evals`, `--evals-interval N`, `--chain` — see `SKILL.md` Universal Flags / Eval Checkpoint
- `--no-swarm` / `--serial` | `--swarm` | `Swarm-Workers: N` — opt out / explicit alias / override `fixer-*` count (`references/swarm-protocol.md`)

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

> **Swarm Mode (Mode C Default-ON; `references/swarm-protocol.md`):** Unless `--no-swarm`/`--serial`/`--dry-run` or unavailable, run `Target` once and check Auto-Scale: if `< 3` errors total OR single file / single shared root symbol, print `[swarm] auto-serial: <reason>` and run serially below.
> Otherwise run `swarm-ctl.mjs init --mode pipeline --critique-cap 1`: partition errors into disjoint `write_scopes` claimed via `propose --slim --channel pipeline` (`scope_conflict` write-lock enforced) across isolated `fixer-*` worktrees (`workspace:"share"` / `isolation:"worktree"` / `git worktree`), and funnel `submit --slim` SHAs through Coordinator serial `next-eval` -> `git merge --squash <sha>` -> `Target` + `Guard` (Verify-before-Commit).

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

### Eval Checkpoint & Bounded Check
- If `--evals` and `current_iteration % interval == 0` → run `SKILL.md` Eval Checkpoint (metrics: `Errors: {start} -> {end}`).
- If bounded and `current_iteration >= max_iterations` → exit loop, print summary.

## Summary

Print: total errors fixed, remaining errors, error types distribution, fix success rate. If `--evals`, write `evals-summary.md`.

## Chain Handoff

After completion, write handoff.json to output directory: version "2.1.0", source "fix", timestamp, status (COMPLETE|USER_INTERRUPT|BOUNDED|ERROR), results_tsv path, findings = unfixed errors, config{target, scope, guard}.
Invoke next target in --chain order via the `autoresearch` skill's Subcommand routing. Propagate --evals flag.
