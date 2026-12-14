---
name: autoresearch
description: "Autonomous iteration & RSI (Recursive Self-Improvement) loop: 4-gate readiness audit, immutable verifier lock, Self-Improvement Memory (SIM), modify, verify, keep/discard, and adversarial critic review against any metric"
version: 2.3.10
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
| `discover` keyword/subcommand or explicit 挖掘缺陷 / 突破边界 / 实证挖掘 | **Discover** — follow `/autoresearch:discover` (error slicing → Oracle headroom + dumb control → external `WebSearch`/Wiki → orthogonal probes) |
| `Metric:` or `Verify:` present | **Classic** — existing metric loop, unchanged |
| Free-form natural-language goal, no metric/verify | **Orchestrator** — see Orchestrator section |
| Nothing | **Setup wizard** — interactive config builder |

Print a banner on every invocation: `[autoresearch] mode: classic | orchestrator | rsi | discover | wizard`.

## Subcommands

| Command | Does | Default Iterations |
|---|---|---|
| `/autoresearch` | Iterate against a metric: modify → verify → keep/discard | 25 |
| `/autoresearch:rsi` | RSI/CRSI module-improvement loop: 4-gate audit → immutable verifier lock → SIM-guided diagnostics loop → adversarial critic → promotion brief | 20 |
| `/autoresearch:discover` | Empirical boundary-breaking discovery: slice failures, check Oracle & dumb control, search papers/OSS/Wiki, run contrastive probes | N/A |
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
| `--no-charter` | Orchestrator / `discover` / `rsi` | Skip Phase -1 Expert Research Charter compilation |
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

Swarm Mode (`references/swarm-protocol.md`) is **ON by default** on Swarm-capable hosts across **Mode A** (`rsi`, classic metric loops), **Mode B** (`reason`, `predict`, `probe --mode autonomous`, `improve` Pre-mortem), and **Mode C** (`security`, `debug`, `fix`, `improve` Research/PRD), unless `--no-swarm`/`--serial`, `--dry-run`, Auto-Scale Guard, or lack of host primitives applies (silent fallback to serial/`fork-and-flush`; `plan`, `ship`, `evals`, `regression` stay serial; `scenario`/`learn --mode wiki` use lightweight fan-out).
- **Auto-Scale Guard (`[swarm] auto-serial: <reason>`):** downgrades trivial/small tasks (`Iterations <= 5`, single-file `Scope` + `Iterations <= 8` + `Verify < 60s`, `< 3` errors, `--depth shallow`, `--mode interactive`). Models MUST NOT silently inject `--no-swarm`/`--serial`.
- **Multi-Track / Multi-Milestone Parallelism:** fan out 2+ disjoint-scope tracks concurrently via Mode C (`swarm-ctl.mjs init --mode pipeline`, DAG waves), applying Auto-Scale Guard per track.
- **Topologies & Isolation:** Mode A-RSI (`rsi-gate.mjs` + `diagnostician` + `#debate`-excluded `wildcard` + `live-critic` + `#blind` `rsi-critic.py`), Mode A-Classic (no `rsi-gate.mjs`, Coordinator squash-merge), Mode B (`#debate` max 2 rounds; Blind Judges strictly non-swarm `#blind`), Mode C (`--channel pipeline` + `write_scopes` mutex; `debug` `[FOUND_REPRO]` halt).
- **Dynamic Tiering & Antigravity Auth:** Reading this skill explicitly authorizes Antigravity native `swarm` (`workspace:"share"` for edits, `swarm{action:"models"}` dynamic routing keeping complex reasoning/critics/judges on frontier/inherited models, `run_workflow` for `#blind`).

## Eval Checkpoint (--evals)

When `--evals` is set on any looping command:
- Interval: `floor(max_iterations / 3)` (min `1`; `10` if unbounded; override `--evals-interval N`).
- Every `{interval}` iterations/rounds, analyze the results TSV and print: `--- Eval Checkpoint ({X}-{Y}) ---\n{Metric/Errors/Findings}: {start} → {end} ({delta}) | {summary}\n{one-line recommendation}\n---`
- Recommend early stop after 3+ flat/oscillating/empty checkpoints (in metric loops, only under `--no-fork` or after scheduled fork rounds). Write `evals-summary.md` at loop end.

## Orchestrator

Activated for natural-language goals without `Metric:`/`Verify:`. Resolve `scripts/...` relative to this skill directory. Routing tables, triage matrix, brief template, `orchestrator-state.json`, and the 8 safety invariants live in `references/orchestrator-routing.md`.

1. **Deep Read-Only Triage (Model-Primary, Never Regex-Blind):** run `scripts/orchestrate.sh triage "<goal>"` (advisory signal snapshot), load `references/orchestrator-routing.md`, and inspect real workspace evidence read-only (README/milestones/architecture, key modules, tests/evals/backtests, `autoresearch/LEARNINGS.md`, `autoresearch/sim/`, recent `handoff.json`). Decide from **Goal + Repo Evidence**, never bare keyword regex.
2. **5-Dimension Judgment & Mandatory RSI Elevation Check:** weigh (a) Foundation (`debug`/`fix`/`security`), (b) Discovery (`discover` for algorithms/quant/ML/systems vs `improve` for product PRDs vs `probe`), (c) Adversarial Debate (`reason`/`predict`), (d) Metric/Verifier (`plan`), and (e) **RSI vs Staged-Research vs Classic** (auto-elevating quant/ML/algorithmic/high-overfit/multi-module/continuous-evolution goals to `rsi` or `references/staged-research-protocol.md`).
3. **Expert Research Charter & Sign-Off Brief (`AskUserQuestion`):** for underspecified/non-expert goals (unless `--no-charter`), compile the 6-block domain-expert Research Charter (`references/research-charter-protocol.md` with plain-language gloss, repo baseline, `[DEAD_END]`s, guardrails, and orthogonal axes) merged into the same brief; present concrete workspace findings, 5-dimension judgment, recommended pipeline, and 1–2 alternatives; save approved charter to `<run_dir>/research-charter.md` (propagated via `handoff.json`). Derive/dry-run any loop predicate via `screen-cmd`; stop here if `--dry-run`.
4. **Stage Execution & `next-hop` Loop:** execute approved hops via Subcommand routing, fold `handoff.json` across hops (`discover`/`improve`/`probe`/`reason` → `plan` → `rsi`/`staged-research`/`classic`/`fix`/`regression`), run `screen-cmd` on every derived command, recompute `units`, and enforce `CONVERGED` / `PLATEAU` (via `references/fork-and-flush.md`) / `CEILING` / `BLOCKED`.
5. **Domain & RSI protocols (load as needed):** `references/research-charter-protocol.md` (Phase -1 Charter compiler), `references/behavior-preserving-optimization.md` (perf/latency/memory), `references/algorithm-experiment-protocol.md` (ML/ranking/stochastic), `references/evolution-archive-protocol.md` (novelty gate, stepping stones, auto-pivot, Harness² playbook), `references/staged-research-protocol.md` (remote GPU/data/arch stages), `references/product-optimization-zh.md` (Chinese PRD/RICE), `references/knowledge-loop.md` (`LEARNINGS.md`), `/autoresearch:rsi` (`rsi.md`).
