# Orchestrator Routing

## Goal Archetypes

| Archetype | Trigger Keywords | Mode | Preset Pipeline |
|---|---|---|---|
| `rsi-improve` | rsi, 自我进化, 递归改进, 递归自改进, 模块自迭代, 模块提升闭环 | loop | rsi (audit → lock → loop → critic → brief) |
| `discover-system` | discover, 挖掘缺陷, 找突破, 突破边界, 实证挖掘, 探索新方案 | loop | discover → reason → plan → rsi (or staged-research) |
| `evolve-system` | how to improve next, next milestone, 怎么继续提升, 继续演进, 还有什么提升空间 | loop | discover, reason, plan, rsi (improve for product/SaaS PRDs) |
| `ship-ready` | ship, release, deploy, publish, production-ready, merge | loop | probe, debug, fix, regression, ship |
| `optimize-metric` | improve, optimize, increase, reduce, faster, smaller, coverage, score | loop | plan, (rsi or classic loop), evals |
| `fix-broken` | fix, broken, failing, error, crash, bug, can't run, tests fail | loop | debug, fix, regression |
| `harden` | security, vulnerability, audit, OWASP, CVE, harden, lock down | loop | security, fix, security |
| `build-feature` | build, add, implement, create, new feature, acceptance test | loop | (acceptance-test derive), debug, fix, regression |
| `explore` | understand, explore, investigate, what does, how does, edge cases | loop | probe, scenario, plan |
| `document` | document, wiki, generate docs, explain codebase, write guide | dispatch | learn |
| `what-to-build` | what should I build, ideas, improvements, PRD, roadmap | dispatch | improve |
| `decide-design` | which approach, compare options, design decision, architecture choice | dispatch | reason |

`scripts/orchestrate.sh classify` and `triage` emit an **advisory hint only**; the model's Phase 0 repo-aware judgment always wins over keyword regex. In particular, when `orchestrate.sh triage` sets `quant_or_ml_domain: true` solely from scanned paths (`model`, `prompt`, `eval`) in an AI-enabled SaaS codebase while the user goal targets SaaS UX, onboarding, pricing, quota/leakage, or conversion rather than model/prompt/ranking/eval quality metrics, override `suggested_pipeline` to product **Sub-Lane A** (`improve --depth shallow --chain reason`). When a goal matches multiple archetypes, prefer the more specific one (`fix-broken` over `explore`; `ship-ready` over `fix-broken` if "ship" is explicit), and present the top candidate + alternatives in the upfront sign-off brief.

## Phase 0: Autonomous Deep Triage (Repo-Aware, Model-Primary)

Before routing any natural-language goal, inspect the workspace **read-only** (never execute unscreened repo commands during triage):

1. **Read-Only Discovery Checklist:**
   - Run `bash <skill_dir>/scripts/orchestrate.sh triage "<goal>"` to get `classify_hint`, `goal_signals`, `repo_signals`, `rsi_elevation`, and `suggested_pipeline`.
   - Read key repo artifacts (bounded): README / roadmap / milestone docs (e.g., M1–M3 specs), core module entrypoints, existing test/eval/backtest harness files (note any leakage or missing holdouts), recent git commits, `autoresearch/LEARNINGS.md`, `autoresearch/sim/*.json`, and latest `handoff.json`.

2. **5-Dimension Triage Matrix:**
   1. **Foundation (`debug` / `fix` / `security` / `regression`)**: failing tests, crashes, lookahead/data-leakage bugs in evals/backtests, or security gaps → **always repair foundation BEFORE metric optimization**.
   2. **Discovery (`discover` vs `improve` / `probe`)**: open-ended elevation or unclear bottleneck → pick **`discover`** for **algorithms, quant, ML/CV, or systems** (empirical error slicing, Scope Oracle headroom, dumb structural baseline, mandatory external `WebSearch`/Wiki, contrastive probes); reserve **`improve`** for **product/SaaS** PRDs (splitting into **Sub-Lane A**: grounded existing repo incremental UX/pricing/conversion → `improve --depth shallow --chain reason`, forwarding `Domain: product --lightweight` when `experiment_seed.measurable == false` for 1-pass code-verifying Critic + revision, or `Iterations: 4 --convergence 2 --judges 3` when multi-option debate is needed; and **Sub-Lane B**: 0→1 greenfield / new ICP / new vertical / unfamiliar market → full 5-category `improve --depth standard|deep`); use `probe` when requirements/constraints are ambiguous. **Never** route ML/CV, ranking/retrieval, quant/trading, prompt-eval optimization, or systems latency/throughput internals to `improve --depth shallow` (those stay on `discover -> reason -> plan -> rsi`).
   3. **Adversarial Debate (`reason` / `predict`)**: 2+ competing candidate directions or high-cost architecture/strategy trade-offs → run `reason` (adversarial debate + blind judges) or `predict` (pre-mortem) before editing code.
   4. **Metric & Verifier (`plan`)**: clear target direction needing validated `Scope`, `Metric`, `Direction`, `Verify`, `Confirm`, `Guard`, `Guard-Metric`, and `Holdout`.
   5. **Execution Engine & Mandatory RSI / Staged-Research Elevation (`rsi` vs `staged-research` vs `classic`)**:
      - **MUST recommend `rsi` (or `references/staged-research-protocol.md` when heavy remote GPU / dataset construction / architecture swaps are required)** whenever ANY holds:
        - (a) Quant/trading, ML, algorithmic, ranking, retrieval, prompt, or heuristic domain (high overfitting, lookahead, or metric-gaming risk → needs `Confirm`/`Holdout` + SHA256 verifier lock + 10-point Critic);
        - (b) Multi-module coupled system or milestone-based continuous evolution (benefits from SIM/CRSI cross-run memory + stepping-stone archive + `Guard-Metric` guardrails);
        - (c) High-stakes core pipeline where silent regressions are costly.
      - **Keep `classic`** only for simple, single-file, deterministic micro-optimizations with exact unit verification.
      - **Honest `L3_BLOCKED` guard**: if mechanical verifiability (`Gate 1`) or reversible rollback (`Gate 4`) cannot yet be satisfied, do NOT fabricate a proxy metric or force `rsi` — route upstream (`discover` / `improve` / `reason` / `plan` to build a clean verifier, or `build-feature` TDD ladder).

3. **Expert Research Charter + Evidence-Backed Sign-Off Brief (Single Batch, User's Language):**
   For open-ended, technical, or underspecified goals (unless smart-skipped per `references/research-charter-protocol.md` or `--no-charter`), compile the **6-Block Domain-Expert Research Charter** (translating casual user terms into domain-expert metrics, baseline, `[DEAD_END]` blacklist, pain-point guardrails, and orthogonal axes, paired with plain-language glosses) directly inside this sign-off brief:
   - **专家研究任务书摘要 / Expert Research Charter**: domain-expert problem formulation (+ plain-language intent), verified repo baseline, extracted `[DEAD_END]` blacklist, locked pain-point guardrails/holdouts, and orthogonal breakthrough axes.
   - **现状深挖发现 / Repo Findings**: concrete modules, milestones, tests/evals/backtests, prior runs, and top bottlenecks/risks observed.
   - **五维自主研判 / 5-Dimension Judgment**: one crisp line each for Foundation, Discovery, Debate, Metric/Verifier, and RSI Elevation (explicitly stating *why* `rsi`/`staged-research` is or isn't required).
   - **推荐路线（首选） / Recommended Primary Route**: single hop or staged pipeline (e.g. `discover → reason → plan → rsi` for technical/ML/quant/systems, `improve --depth shallow --chain reason` for grounded Sub-Lane A product UX/conversion, or `improve --depth standard` for Sub-Lane B 0→1/new-ICP product discovery) with concrete deliverable and decision gate per stage.
   - **备选路线 / Alternatives (1–2)**: e.g. `improve --depth standard` (when Primary is Sub-Lane A), faster shortcut (`reason` directly or `plan → rsi`), or read-only discovery only (`discover`).
   - **拍板确认 / User Sign-Off (`request_user_input`)**: confirm the Research Charter + route + cadence in ONE batch (choose Primary / Alternative / Custom; stage-by-stage vs auto-advance up to RSI 4-Gate & Verifier Lock). Persist the approved charter to `<run_dir>/research-charter.md` and pass `"charter_path"` in `handoff.json`.

4. **Stage-Gate Handoff (`discover`/`improve` → `reason` → `plan` → `rsi`):**
   Each hop writes `handoff.json` consumed losslessly by the next stage (carrying `charter_path`, bounded `grounded_constraints[]`, `discover` / `improve` `findings[]` / `experiment_seed` → `reason` `selected_direction` + reconciled `experiment_seed` → `plan` `config` + `recommended_executor: "rsi"` → `rsi`, reserving `improve` for product/SaaS PRDs and Sub-Lane A decision handoffs). Entering `rsi` **always** enforces Phase 0 Gate 0–4 Audit, `orchestrate.sh screen-cmd`, and SHA256 immutable lock (Phase 1 `request_user_input` may be skipped only via Conditional Seamless Handoff when `user_approved_launch: true` with concrete Scope/Metric/Direction/Guard-Metric/Holdout/Verify, Gate 0–4 passes, `screen-cmd` returns `ok`, and zero material scaffolding deviations occur).

## Router Decision Table

The `next-hop` subcommand of `scripts/orchestrate.sh` reads `orchestrator-state.json` and applies these rules in order. First match wins.

| State Signal | Source | Next Hop |
|---|---|---|
| `errors > 0` in last handoff | handoff.json `findings` | `fix` |
| regression verdict `UNSTABLE` | handoff.json `verdict` | `regression` |
| `untested_gaps` flagged | handoff.json or units output | `debug` |
| `pending_verify` true | orchestrator-state.json | `verify` (fresh independent acceptance check) |
| predicate met | Success predicate command exit/output | `DONE` (exit loop) |
| hop outcome `blocked` or `failed`, no retry route | orchestrator-state.json | `BLOCKED` (checkpoint + stop) |
| plateau detected, fewer than 2 fork rounds since progress, no `--no-fork` | `scripts/orchestrate.sh plateau` exit 0 + `fork_rounds_since_progress` in orchestrator-state.json | fork-and-flush round (`references/fork-and-flush.md`), then continue |
| plateau detected, 2 fork rounds since progress (or `--no-fork`) | `scripts/orchestrate.sh plateau` exit 0 + `fork_rounds_since_progress` in orchestrator-state.json | `PLATEAU` (stop + report) |
| archetype pipeline has remaining steps | preset pipeline sequence | next preset step |
| all preset steps exhausted, predicate not met | — | `regression` (convergence re-check) |

State signals are cheap reads — last `handoff.json` plus the regression verdict field and error count. No re-run of the full suite just to route.

## Independent Verify & Overfit Guard

The orchestrator must not optimize and accept against the same signal — that lets a
change game its own metric. For `optimize-metric` and `build-feature`, the acceptance
check runs on a **held-out** set (a fresh scenario set or holdout assertions), separate
from the `units` signal used to choose the change. When a high-impact change is accepted
on the working signal, the orchestrator sets `pending_verify` in `orchestrator-state.json`;
`next-hop` then routes to a **verify** hop (dispatched to `reason` or `predict` as an
independent adversarial check) before declaring `DONE` or shipping. The verify hop is
advisory input to convergence — it never auto-approves ship, which stays human-gated.

## Build-Feature: TDD Ladder

The `build-feature` archetype has no pre-existing metric, so progress is reframed as `green-assertion-count` (monotone integer, higher-is-better). A change that turns a red sub-test green is kept; a change that regresses a green sub-test is reverted. A floor-guard prevents reverting scaffolding commits that compile and add no new failures but pass zero new tests. Large net-new scope (greenfield with no existing test suite) is detected and the orchestrator advises handing off to a dedicated build command rather than grinding cycles.

## Orchestrator State

`orchestrator-state.json` — orchestrator-owned, additive. Tracks: goal, archetype, predicate, terminal_choice, `units_remaining` history, cycle count, per-hop pipeline log with outcomes, current incumbent, `fork_rounds_since_progress` (reset to 0 whenever units improve), plus routing fields required by `next-hop`: `errors_remaining` (non-negative int), `regression_verdict` (non-empty string), `untested_gaps` (non-negative int), and `pending_verify` (boolean). Each hop's `handoff.json` is unchanged (single-hop bridge); the orchestrator reads it and folds it in. Two clearly-owned state objects, no overlap.

## Orchestrator Safety Invariants

- **Never auto-approve ship/deploy/push.** The orchestrator never passes `--auto` to `ship`; deploy always requires explicit user approval.
- **Data-migration behind anchored DB-URL allowlist.** Reuses regression's allowlist — host must be `localhost`/`127.0.0.1`/container hostname, or database name carries `_test`/`_ci` suffix. Bare substring match does not qualify. Anything else refused.
- **screen-cmd on every derived command** — run before the loop starts AND on every command read from a persisted state file on resume. Persisted commands are never trusted; resume re-screens the pinned predicate via `screen-state-predicate` and refuses on `refuse`.
- **No un-screened commands mid-loop.** The autonomous loop cannot introduce new shell commands that bypass `screen-cmd`.
- **Predicate pinned, not re-derived.** Round-0 writes the derived Success predicate verbatim into `orchestrator-state.json`; every cycle and every resume reuses that exact string so "done" is reproducible across runs.
- **Validate the ledger before routing.** `validate-state` gates `orchestrator-state.json` (required fields + coarse types); a malformed ledger is not trusted to route from.
- **Independent verify before convergence.** High-impact changes accepted on the working signal set `pending_verify`; `next-hop` routes to a `verify` hop (held-out / adversarial check) before `DONE` or ship. The verify hop never auto-approves ship.
- **Unknown-units cycles excluded from Plateau counter.** A cycle where `units` returns `unknown` (e.g. runner crash) is not counted as zero-progress; repeated `unknown` routes to `BLOCKED`.
