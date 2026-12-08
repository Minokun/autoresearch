---
name: autoresearch
description: "Autonomous iteration & RSI (Recursive Self-Improvement) loop: 4-gate readiness audit, immutable verifier lock, Self-Improvement Memory (SIM), modify, verify, keep/discard, and adversarial critic review against any metric"
version: 2.3.06
---

# Autoresearch — Autonomous Goal-directed Iteration

## Safety Invariants (all subcommands)
- Never push, publish, or deploy without explicit user approval.
- Bounded by default. Override with `Iterations: unlimited`.
- All results logged to `autoresearch/{subcommand}-{YYMMDD}-{HHMM}/` directory.
- Chain handoff via `handoff.json`. Evals reads `*-results.tsv`.

## Dispatch (bare `/autoresearch`)

Parse the invocation in this order (first match wins):

| Condition | Mode |
|---|---|
| `--classic` flag | Force Classic regardless of goal text |
| `--auto` flag | Force Orchestrator regardless of goal text |
| `rsi` keyword/subcommand or goal explicitly requesting RSI / 自我进化 / 模块提升闭环 | **RSI** — follow `/autoresearch:rsi` (4-gate audit + immutable verifier lock + SIM/CRSI + diagnostics loop + critic + brief) |
| `Metric:` or `Verify:` present | **Classic** — existing metric loop, unchanged |
| Free-form natural-language goal, no metric/verify | **Orchestrator** — see Orchestrator section |
| Nothing | **Setup wizard** — interactive config builder |

Print a banner on every invocation: `[autoresearch] mode: classic | orchestrator | rsi | wizard`.

## Subcommands

| Command | Does | Default Iterations |
|---|---|---|
| `/autoresearch` | Iterate against a metric: modify → verify → keep/discard | 25 |
| `/autoresearch:rsi` | RSI/CRSI module-improvement loop: 4-gate audit → immutable verifier lock → SIM-guided diagnostics loop → adversarial critic → promotion brief | 20 |
| `/autoresearch:plan` | Convert a goal into validated Scope, Metric, Verify config | N/A |
| `/autoresearch:debug` | Hunt bugs: hypothesize → test → falsify → repeat | 15 |
| `/autoresearch:fix` | Crush errors one-by-one until zero remain | 20 |
| `/autoresearch:security` | STRIDE + OWASP audit with red-team personas | 15 |
| `/autoresearch:ship` | Ship through 8 phases: checklist → dry-run → deploy → verify | N/A |
| `/autoresearch:scenario` | Generate edge cases across 12 dimensions | 20 |
| `/autoresearch:predict` | 5 expert personas debate before implementation | N/A |
| `/autoresearch:learn` | Scout codebase → generate docs or wiki → validate → fix loop | 10 |
| `/autoresearch:reason` | Adversarial debate with blind judges until convergence | 8 |
| `/autoresearch:probe` | 8 personas interrogate requirements until saturation | 15 |
| `/autoresearch:improve` | Research ICP challenges, discover improvements, generate PRDs | 15 |
| `/autoresearch:evals` | Analyze iteration results: trends, plateaus, regressions | N/A |
| `/autoresearch:regression` | Regression stability gate: baseline vs candidate, verdict STABLE/UNSTABLE | N/A |

### Subcommand routing

To run a subcommand yourself (an orchestrator hop or a `--chain` target), Read its protocol file and follow it:
`../../commands/autoresearch/<name>.md` (relative to this skill's directory), or `../../commands/autoresearch.md` for the classic loop.
The commands are user-typed only, so the model loads them from here instead of invoking them.

## Universal Flags

| Flag | Applies To | Purpose |
|---|---|---|
| `Iterations: N` | All looping | Set iteration count |
| `Iterations: unlimited` | All looping | Opt-in unbounded |
| `--evals` | All looping | Mid-loop checkpoints + final summary |
| `--evals-interval N` | All looping | Override checkpoint frequency |
| `--chain <targets>` | All | Sequential handoff after completion |
| `--<subcommand>` | All | Shorthand for `--chain <subcommand>` |
| `--dry-run` | Orchestrator | Print derived config + planned pipeline; no execution |
| `--max-cycles N` | Orchestrator | Hard ceiling on orchestration cycles (default 50) |
| `--classic` | Bare `/autoresearch` | Force Classic metric-loop mode |
| `--auto` | Bare `/autoresearch` | Force Orchestrator mode |
| `--no-fork` | Metric loops | Disable fork-and-flush rounds |
| `Forks: K` | Metric loops | Branches per fork-and-flush round (default 4; 2 when Verify is slow or uses a shared resource) |
| `Guided: R` | Metric loops | Fraction of fork branches given an Advisor-assigned experiment (default 0.5; 0 = all random) |
| `--swarm` | `rsi`, metric loops, `reason`, `predict`, `probe` (`--mode autonomous`), `security`, `debug`, `fix`, `improve` | Explicit alias for Tri-Mode Swarm v2 orchestration (already **ON by default** on Swarm-capable hosts; `references/swarm-protocol.md`) |
| `--no-swarm`, `--serial` | `rsi`, metric loops, `reason`, `predict`, `probe`, `security`, `debug`, `fix`, `improve` | Opt out of Swarm Mode; force single-agent serial / `run_workflow` execution |
| `Swarm-Workers: N` | Swarm runs | Override explorer / worker count (default 3 in Mode A-RSI, 2+wildcard in Mode A-Classic; preset/shard-based in Modes B & C) |
| `--shared-resource` | `rsi`, metric loops, `fix`, Swarm runs | Serialize GPU / single-DB / shared-stack evaluations (`evaluator` queue or sequential fork) |

## Getting Unstuck: Fork-and-Flush

Metric loops run fork-and-flush rounds on a fixed schedule: at 33% and 66% of the budget, plus early when 5
iterations pass with no `keep`. A round forks K fresh-context branches from the best commit so far, runs each
for a small budget, and keeps the winner. A fresh context means the files and results log only, with none of
the leader's reasoning. Half the branches (by default) are random and pick their own ideas; the other half are
guided, each given one distinct experiment by a stateless Advisor that reads the results log. Protocol:
`references/fork-and-flush.md` (arXiv:2610.07447, arXiv:2610.07625).

## Swarm Mode (Tri-Mode v2 Default-ON; opt-out `--no-swarm` / `--serial`)

Swarm Mode (`references/swarm-protocol.md`) is **ON by default** on Swarm-capable hosts (Antigravity `swarm`, Claude Code Agent Teams, DSH `dsh-agent-team`) across **Mode A** (`rsi`, classic metric loops), **Mode B** (`reason`, `predict`, `probe --mode autonomous`, `improve` Pre-mortem), and **Mode C** (`security`, `debug`, `fix`, `improve` Research/PRD), unless `--no-swarm` or `--serial` is passed, `--dry-run` is set (print planned topology without spawning), the Auto-Scale Guard downgrades to serial, or the host lacks native swarm/team primitives. Passing `--swarm` is accepted as an explicit backward-compatible alias.

- **Auto-Scale Guard (`[swarm] auto-serial: <reason>`):** Automatically downgrades to single-agent serial (without spawning workers) when `Iterations <= 5`, single-file `Scope` + `Iterations <= 8` + fast `Verify < 60s`, or trivial single-parameter sweep (`rsi` / classic), single-file + single-line stack trace (`debug`), `< 3` errors or single-file / shared-symbol root (`fix`), `--depth shallow` or 1–2 small files (`predict` / `improve`), or `--mode interactive` (`probe`). Models MUST NOT silently inject `--no-swarm`/`--serial` without matching a rule and printing `[swarm] auto-serial: <reason>`.
- **Multi-Track / Multi-Milestone Parallelism:** When a goal spans 2+ independent tracks/modules with disjoint file scopes, fan out independent tracks concurrently via Mode C (`swarm-ctl.mjs init --mode pipeline`, DAG waves for dependencies) and apply the Mode A Auto-Scale Guard inside each track.
- **Always serial vs lightweight fan-out:** `plan`, `ship`, `evals`, and `regression` (performance/resource sampling MUST NOT run concurrently with noisy workers; only Hunter/Fix handoff invokes Swarm) remain serial by design; `scenario` and `learn --mode wiki` use lightweight non-debate fan-out only.
- **Silent graceful fallback:** When `--no-swarm` / `--serial` is passed or the current host lacks native swarm/team tools, fall back silently to single-agent serial execution + `fork-and-flush` / `run_workflow`. Auto-Scale Guard downgrades MUST always print `[swarm] auto-serial: <reason>`.
- **Mode A-RSI (`rsi`):** `coordinator` (single-writer gatekeeper running `scripts/rsi-gate.mjs` + `scripts/swarm-ctl.mjs --mode experiment`) coordinates `diagnostician`, `explorer-1..M`, a `#debate`-excluded `wildcard`, `live-critic` (`critique_cap = 1`), and optional `evaluator` (`--shared-resource`) across isolated worktrees, while keeping Phase 3 `workflows/rsi-critic.py` and Phase 4 sealed holdout in `#blind`.
- **Mode A-Classic (classic metric loops):** Lightweight topology (`coordinator` + `explorer-1..2` + `wildcard` + optional `live-critic`, **NO `rsi-gate.mjs`**, **NO `rsi-manifest.json`**, **NO `diagnostician`**) using `swarm-ctl.mjs init --mode experiment`, isolated `workspace:"share"` / `git worktree` workers, Coordinator serial `git merge --squash <sha>` -> `Verify`/`Confirm`/`Guard` -> commit/rollback -> `loop-results.tsv` + `STALE_BASE` cherry-pick stacking.
- **Mode B (`reason`, `predict`, `probe --mode autonomous`, `improve` Pre-mortem):** Parallel cold-start pass -> `#debate` cross-examination (`file:line` evidence, max 2 rounds) -> anti-herd synthesis; `predict` stays pure read-only (`workspace:"inherit"`, skipping `verify-poc`/`fix`/`blind-judge`). For `reason`, **Blind Judges MUST NEVER be spawned as Swarm or Team members** — run `scripts/blind-judge.mjs` strictly via `run_workflow` (Antigravity), standalone non-team `Agent` (Claude Code), or `workflow` tool (DSH).
- **Mode C (`security`, `debug`, `fix`, `improve` Research/PRD):** Initialized via `swarm-ctl.mjs init --mode pipeline --critique-cap 1`; workers claim disjoint shards via `--channel pipeline` (no forced 2-round debate) while enforcing `write_scopes` mutex: vector-sharded `security` scouts -> `verify-poc` -> `--fix`; `debug` Race-to-Repro (`[FOUND_REPRO]` + `close --reason found_repro` halts siblings immediately); `fix` disjoint error-shard `fixer-*` worktrees + Coordinator serial squash-merge; `improve` 5-category parallel research + hostile `pre-mortem` critic + parallel `prd-<slug>.md` generation.
- **Antigravity default native `swarm` invocation:** Reading this skill explicitly authorizes calling Antigravity's native `swarm` tool whenever Swarm Mode is active (do NOT abstain under the unprompted-swarm rule); use `workspace:"share"` for code-editing workers (`workspace:"inherit"` for read-only scouts/personas/critics), `swarm_monitor`, `swarm.model` failover, and `run_workflow` for `#blind` judging/critic runs.

## Orchestrator

Activated when a plain-language goal is given without `Metric:`/`Verify:`. Classifies the goal into a **Goal archetype** — see `references/orchestrator-routing.md` for the archetype table and router decision table.

Resolve every `scripts/...` path below relative to this installed skill directory, never relative to the caller's working directory.

For performance, latency, throughput, runtime, CPU, memory, allocations, binary
size, power, energy, bandwidth, or compute-cost goals, read
`references/behavior-preserving-optimization.md`. The working metric ranks
candidates; independent behavior evidence decides whether a candidate survives.

For algorithm research, ML/ranking/retrieval/prompt tuning, or stochastic
benchmarks, read `references/algorithm-experiment-protocol.md` (multi-seed
variance checks, train/dev/holdout isolation, equal-budget fairness).

For Chinese product optimization, discovery, or PRD workflows, read
`references/product-optimization-zh.md` (Wiki/codebase grounding, Chinese output
rules, RICE matrix, hypothesis cards, and PRD templates).

For cross-session knowledge recall and end-of-run distillation (`autoresearch/LEARNINGS.md`
+ optional Wiki/Memory MCP), follow `references/knowledge-loop.md`.

For RSI module-improvement loops with immutable verifier locks, structured error-bucket diagnostics, Self-Improvement Memory (SIM/CRSI), and adversarial Critic review, follow `/autoresearch:rsi` and `references/rsi-critic-protocol.md`.

**Two modes based on archetype:**
- **Orchestration loop** — predicate-bearing archetypes (ship-ready, rsi-improve, optimize-metric, fix-broken, harden, build-feature, explore). Goal has a mechanical Success predicate; the loop runs until that predicate is met.
- **Single-pass dispatch** — subjective/terminal archetypes (document, what-to-build, decide-design). Routes once to the fitting subcommand (learn / improve / reason), lets it self-terminate, then reports. No loop, no Plateau, no ship gate.

### Orchestration Loop Steps

Backed by `scripts/orchestrate.sh` (deterministic seam — all routing logic lives there). Subcommands exposed: `classify`, `next-hop`, `units`, `plateau`, `screen-cmd`, `verdict`, `validate-state`, `screen-state-predicate`.

1. **Classify** — `scripts/orchestrate.sh classify "<goal>"` → archetype label + mode.
2. **Derive predicate** — reuse `plan` logic to produce a concrete Success predicate: exact shell command + expected output. For `optimize-metric`, run the full plan/wizard derivation internally.
3. **Confirm** — ONE `AskUserQuestion` showing: archetype, mode, concrete predicate (command + expected output), terminal choice (stop-at-verified vs proceed-to-ship). Misclassifications are caught here, not mid-run.
4. **Round-0 dry-run** — prove the predicate command runs and returns a value; safety-screen every derived command via `screen-cmd`; print projected cycle budget. Stop here if `--dry-run`.
5. **Loop** until predicate satisfied:
   a. Assess state via cheap signals (last `handoff.json`, regression verdict, error count) + affected-test verify.
   b. `scripts/orchestrate.sh next-hop orchestrator-state.json` → next subcommand.
   c. Run subcommand via Subcommand routing (its own bounded inner loop).
   d. Record per-hop outcome ∈ {progressed, no-op, failed, blocked}.
   e. Fold hop's `handoff.json` into `orchestrator-state.json`.
   f. `scripts/orchestrate.sh units <results.json>` → recompute **Units remaining** and append the number or `unknown` to the state's `units_remaining` array.
6. **Stop conditions** (checked after each hop):
   - Predicate met and `pending_verify` unset or false → enter the ship gate for a shipping pipeline or report `CONVERGED` for any other pipeline. While independent verification is pending, continue routing through `next-hop`.
   - Cycles > ceiling (default 50, override `--max-cycles N`) → stop + report `CEILING`. Checked first: a reached ceiling is never extended by fork rounds.
   - `scripts/orchestrate.sh plateau orchestrator-state.json` → exit 0 (flat): unless `--no-fork` or `fork_rounds_since_progress` is already 2, run one fork-and-flush round from the incumbent (`references/fork-and-flush.md`), add 1 to `fork_rounds_since_progress`, and continue; otherwise stop + report `PLATEAU`. Exit 1: continue. Exit 3: stop + report `BLOCKED`.
   - Hop outcome `blocked`/`failed` with no alternative route → checkpoint + stop + report `BLOCKED`.

### Orchestrator State

`orchestrator-state.json` — orchestrator-owned, additive. Tracks: goal, archetype, predicate, terminal_choice, `units_remaining` history, cycle count, per-hop pipeline log with outcomes, current incumbent, `fork_rounds_since_progress` (reset to 0 whenever units improve), plus routing fields required by `next-hop`: `errors_remaining` (non-negative int), `regression_verdict` (non-empty string), `untested_gaps` (non-negative int), and `pending_verify` (boolean). Each hop's `handoff.json` is unchanged (single-hop bridge); the orchestrator reads it and folds it in. Two clearly-owned state objects, no overlap.

### Orchestrator Safety Invariants

- **Never auto-approve ship/deploy/push.** The orchestrator never passes `--auto` to `ship`; deploy always requires explicit user approval.
- **Data-migration behind anchored DB-URL allowlist.** Reuses regression's allowlist — host must be `localhost`/`127.0.0.1`/container hostname, or database name carries `_test`/`_ci` suffix. Bare substring match does not qualify. Anything else refused.
- **screen-cmd on every derived command** — run before the loop starts AND on every command read from a persisted state file on resume. Persisted commands are never trusted; resume re-screens the pinned predicate via `screen-state-predicate` and refuses on `refuse`.
- **No un-screened commands mid-loop.** The autonomous loop cannot introduce new shell commands that bypass `screen-cmd`.
- **Predicate pinned, not re-derived.** Round-0 writes the derived Success predicate verbatim into `orchestrator-state.json`; every cycle and every resume reuses that exact string so "done" is reproducible across runs.
- **Validate the ledger before routing.** `validate-state` gates `orchestrator-state.json` (required fields + coarse types); a malformed ledger is not trusted to route from.
- **Independent verify before convergence.** High-impact changes accepted on the working signal set `pending_verify`; `next-hop` routes to a `verify` hop (held-out / adversarial check) before `DONE` or ship. The verify hop never auto-approves ship.
- **Unknown-units cycles excluded from Plateau counter.** A cycle where `units` returns `unknown` (e.g. runner crash) is not counted as zero-progress; repeated `unknown` routes to `BLOCKED`.
