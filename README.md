<div align="center">

[English](README.md) · [简体中文](README.zh-CN.md)

# Autoresearch (`Minokun/autoresearch-swarm`)

**Turn [Google Antigravity](antigravity-plugin/), [Claude Code](https://docs.anthropic.com/en/docs/claude-code), [DeepSeek Harness (DSH)](dsh-plugin/), [Devin](devin-plugin/), [OpenCode](https://opencode.ai), [OpenAI Codex](https://developers.openai.com/codex), [pi](https://github.com/earendil-works/pi-coding-agent), or Muse into a relentless autonomous improvement & RSI engine.**

Actively maintained fork of [uditgoenka/autoresearch](https://github.com/uditgoenka/autoresearch), based on [Karpathy's autoresearch](https://github.com/karpathy/autoresearch) — constraint + mechanical metric + autonomous iteration = compounding gains.

[![Antigravity](https://img.shields.io/badge/Antigravity-Plugin-4285F4)](antigravity-plugin/)
[![Claude Code Skill](https://img.shields.io/badge/Claude_Code-Skill-blue?logo=anthropic&logoColor=white)](https://docs.anthropic.com/en/docs/claude-code)
[![DSH](https://img.shields.io/badge/DeepSeek_Harness-Plugin-6366F1)](dsh-plugin/)
[![Devin](https://img.shields.io/badge/Devin-Plugin-0EA5E9)](devin-plugin/)
[![OpenCode](https://img.shields.io/badge/OpenCode-Skill-purple)](https://opencode.ai)
[![Codex](https://img.shields.io/badge/Codex-Skill-green?logo=openai&logoColor=white)](https://developers.openai.com/codex)
[![pi](https://img.shields.io/badge/pi-Extension-teal)](https://github.com/earendil-works/pi-coding-agent)
[![Version](https://img.shields.io/badge/version-2.3.11-blue.svg)](https://github.com/Minokun/autoresearch-swarm/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Based on](https://img.shields.io/badge/Based_on-Karpathy's_Autoresearch-orange)](https://github.com/karpathy/autoresearch)

<br>

*"Set the GOAL → The agent runs the LOOP → You wake up to verified results"*

*You don't need AGI. You need a goal, a mechanical verifier, a leakage firewall, and a loop that compounds.*

**Supports Google Antigravity, Claude Code, DeepSeek Harness (DSH), OpenAI Codex, Devin, OpenCode, pi, and Muse across the core 16-command skill, deterministic tooling, and verification surface. Native runtime guardrails ship for Antigravity, Claude Code, DSH, OpenAI Codex, Devin, and pi; native Tri-Mode Swarm orchestration ships for Antigravity, Claude Code Agent Teams, DSH, and OpenAI Codex Multi-Agent.**

> **v2.3.11 (`v3.1.1`) — Lossless Lightweight Product-Decision Lane, Symmetric `reason` Wiring & Blind-Judge Materiality Fix:** Refactors `improve --depth shallow` into a **`[swarm] auto-serial` Counter-Prior-First 5-iteration lane** (Iter 1 independent external ICP/competitor `WebSearch` *before* Iter 2 codebase/UX/contract audit and Iter 3 unit-economics/anti-leakage audit, CJK-fair `<= 120`-line `research-findings.md`, grounded Setup skip, shallow saturation, and fail-closed `USER_INTERRUPT` chain halt on conflict); **deduplicates redundant red-teaming** on `improve --chain reason` (skipping standalone Mode B `Pre-mortem` and unrequested PRDs while preserving inline `Pre-mortem & Falsification` and forwarding downstream `Domain: product Iterations: 4 --convergence 2 --judges 3`); wires symmetric `grounded_constraints[]` (`<= 10`), `charter_path`, `experiment_seed`, and `<= 250`-line candidate density discipline across `reason.md`; splits Phase 0 product routing into **Sub-Lane A vs. Sub-Lane B** with an **AI-SaaS triage override** and **6-Block Bounded Compact Charter** (never weakening `discover` / `rsi`); and fixes `scripts/blind-judge.mjs` so 3rd-place incumbents defeated by two close finalists (`+delta >= min_score_delta`) no longer falsely block `material_upgrade`.

> **v2.3.10 (`v3.1`) — Domain Anti-Goodhart Checklists, Stage Ledger CLI, Playbook Memory, Confirm Crash Fix & Multi-Run Morning Auditor:** Adds lazily loaded **`references/domain-anti-goodhart.md`** checklists (`Quant / Portfolio / Trading` & `CV / Object Detection / ML`) locked into `research-charter.md` and audited by Critic; **`rsi-gate.mjs stage`** (`register` / `complete` / `status`) for tamper-resistant pre-registered staged gates (`G0 -> G1 -> G2`); **`learnings.mjs playbook`** (`<= 80` lines, `[PIN]` preservation, FIFO eviction, `--resolve-origin`) plus `eval-guard` & rollback allowlists and human-gated `discover`/`rsi` closeout distillation; **`Confirm` crash reclassification + `--confirm-timeout`** so infra/timeout failures roll back without poisoning `seen-hashes.json` or `consecutive_non_keep`; and **`eval-tsv.mjs audit-runs` / `/autoresearch:evals --audit-runs`** for cross-run & linked-worktree morning triage.

> **v2.3.09 (`v3`) — Expert Research Charter + Empirical Boundary-Breaking Discovery & Battle-Tested Hardening (`research-charter` + `discover` + `staged-research` + 10-Point Critic):** Replaces closed-world parameter tweaking with true scientific discovery: **Phase -1 (`research-charter-protocol.md`)** compiles casual/non-expert user goals into a repo-grounded 6-block **Expert Research Charter (`research-charter.md`)** (baseline, `[DEAD_END]` blacklist, pain-point guardrails, orthogonal axes + plain-language glosses, locked across downstream hops & Critic); **`/autoresearch:discover`** performs multi-slice empirical error anatomy, checks **Scope Oracle Headroom** & **minimal non-LLM structural baselines** (TS-RSI), triggers external `WebSearch` + local Wiki/Memory retrieval, decomposes orthogonal axes with counter-prior hypotheses, runs cheap contrastive **`Propose–Probe–Compose`** probes (`Harness²`), enforces **Probe-to-Prod gap & metric self-consistency checks**, and mandates pre-exit disk persistence (`discovery-state.json`, `discovery-report.md`, `handoff.json`); **`/autoresearch:reason`** locks a **Scope Anchor + frozen Side-Findings appendix**, short-circuits polish rounds with `0 [BLOCKING]` objections, and enforces a blind-safe **Materiality Gate** (`--incumbent` / `--min-score-delta 3`); **`swarm-ctl.mjs discard-local`**, **`sim record-probe`**, **`stepping-stone`**, **Tiered Novelty Rejection**, **Auto-Pivot**, Antigravity zero-history non-swarm `wildcard`, **`staged-research-protocol.md`**, and the **10-Point Blind Critic** (`attribution_evidence_verified`, `structural_baseline_checked`, and `multi_lever_ablation_verified`) plus project-local **`autoresearch/playbook.md`** complete the two-level evolution loop alongside conditional seamless `discover → rsi` handoff and hardened `rsi-gate.mjs` (structured brief rendering, context-aware knob matching, full SIM `bucket_deltas`, and unprefixed holdout guard enforcement).

> **Fork-and-flush:** metric and RSI loops escape plateaus the way [Cai et al. (arXiv:2610.07447)](https://arxiv.org/abs/2610.07447) do. At 33% and 66% of the budget, or after 5 iterations with no `keep`, the loop forks fresh-context branches from the best commit so far, runs each briefly, and keeps the winner. Half the branches pick their own ideas (randomness); the other half each get a distinct experiment from a stateless Advisor that reads the results log ([Zhang et al., arXiv:2610.07625](https://arxiv.org/abs/2610.07625)); `Guided: R` sets the split. See [guide/autoresearch.md](guide/autoresearch.md#getting-unstuck-fork-and-flush).

> **Autonomous Orchestrator:** Type a plain-language goal to `/autoresearch` and it classifies your goal, derives a Success predicate, confirms it once, then loops across subcommands until done. No manual chaining required. `Metric:`/`Verify:` invocations run the classic loop unchanged. See [guide/autoresearch-orchestrator.md](guide/autoresearch-orchestrator.md).

<br>

[What's New](#whats-new-in-this-fork-v2311) · [How It Works](#how-it-works) · [Commands](#commands) · [Quick Start](#quick-start) · [RSI & CRSI](#autoresearchrsi--rsi--crsi-module-improvement) · [Guides](guide/) · [FAQ](#faq)

</div>

---

```
     PLAN             LOOP             RSI              DEBUG             FIX             SECURE            SHIP
 ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐
 │   Goal   │     │  Modify  │     │  4-Gate  │     │   Find   │     │   Fix    │     │  STRIDE  │     │  Stage   │
 │  Metric  │────▶│  Verify  │────▶│ SIM/Lock │────▶│   Bugs   │────▶│  Errors  │────▶│  OWASP   │────▶│  Deploy  │
 │  Scope   │     │Keep/Drop │     │  Critic  │     │  Trace   │     │  Repair  │     │ Red Team │     │ Release  │
 └──────────┘     └──────────┘     └──────────┘     └──────────┘     └──────────┘     └──────────┘     └──────────┘
 /autoresearch:   /autoresearch    /autoresearch:   /autoresearch:   /autoresearch:   /autoresearch:   /autoresearch:
   plan                              rsi              debug            fix              security         ship

 ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐
 │  Probe   │     │ Scenario │     │ Predict  │     │  Reason  │
 │ Require- │     │   Edge   │     │ 5-Expert │     │  Debate  │
 │  ments   │     │  Cases   │     │  Swarm   │     │ Converge │
 └──────────┘     └──────────┘     └──────────┘     └──────────┘
 /autoresearch:   /autoresearch:   /autoresearch:   /autoresearch:
   probe            scenario         predict          reason

 ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐
 │  Learn   │     │ Improve  │     │   Eval   │     │ Baseline │
 │   Docs   │     │ Research │     │ Analyze  │     │   Diff   │
 │   Gen    │     │   PRDs   │     │ Results  │     │ Verdict  │
 └──────────┘     └──────────┘     └──────────┘     └──────────┘
 /autoresearch:   /autoresearch:   /autoresearch:   /autoresearch:
   learn            improve          evals            regression
```

---

## What's New in This Fork (`v2.3.11`)

This fork (`main` branch on `Minokun/autoresearch-swarm`; upstream reference tracked on `upstream-master`) ships `v2.3.11` **Lossless Lightweight Product-Decision Lane, Symmetric `reason` Wiring & Blind-Judge Materiality Fix**, building on `v2.3.10` (`v3.1`) Domain Anti-Goodhart & Morning Auditor, `v2.3.09` (`v3`) Research Charter & Empirical Discovery, `v2.3.08` Repo-Aware Deep Triage, `v2.3.07` Token Subtraction, `v2.3.06` deduplication/memory/guardrail hardening, the Default-ON Tri-Mode Swarm engine, and production RSI/CRSI control plane:

1. **`v2.3.11` (`v3.1.1`) Lossless Lightweight Product-Decision Lane, Symmetric `reason` Wiring & Blind-Judge Fix**
   - **Focused Counter-Prior-First `improve --depth shallow` (`improve.md`)**: executes serially per Auto-Scale Guard (`[swarm] auto-serial`) with Iter 1 independent external `WebSearch` *before* Axis 1 (codebase UX/sleeping-assets/contracts) and Axis 2 (unit-economics/anti-leakage/guardrails) to block confirmation bias, enforces CJK-fair line/item caps (`<= 120` non-empty lines in one `research-findings.md`), skips redundant `Setup` prompts once `Goal`/`ICP` are grounded, exits cleanly via shallow saturation (`iter >= 4`), halts `--chain reason` with `status: "USER_INTERRUPT"` on conflict escalation, and passes downstream `reason` args at handoff instead of colliding with `improve`'s CLI.
   - **Deduplicated Red-Teaming & Symmetric Cold-Start `reason.md` Wiring**: skips redundant standalone Mode B Swarm `Pre-mortem` (and unrequested Phase 3/4 PRD batches when `--features` is omitted) on `--chain reason` while retaining inline `Pre-mortem & Falsification`; injects bounded `grounded_constraints[]` (`<= 10`) & distilled `charter_path` guardrails identically across all 5 `reason` roles; enforces `<= 250`-line candidate density discipline without sacrificing source-level verification; and propagates `charter_path` + reconciled `experiment_seed` to `plan` / `probe -> build-feature`.
   - **Sub-Lane A/B Product Routing, AI-SaaS Triage Override & Compact Charter (`orchestrator-routing.md`, `research-charter-protocol.md`)**: separates grounded incremental product/UX optimization (**Sub-Lane A**: `improve --depth shallow --chain reason`) from 0→1 greenfield/new-ICP work (**Sub-Lane B**: `--depth standard|deep`), overrides false-positive `orchestrate.sh triage` ML flags on AI-SaaS UX/pricing goals while strictly isolating `discover` / `rsi`, and retains all 6 canonical Charter blocks via a Bounded Compact Charter (preserving `[DEAD_END]` recall via `learnings.mjs`).
   - **3rd-Place Incumbent Materiality-Gate Fix (`scripts/blind-judge.mjs`)**: scopes `"marginal"` margin checks to votes where the incumbent is actually `#2` runner-up, ensuring unanimous new winners beating a defeated 3rd-place incumbent by `>= min_score_delta` cleanly advance `effective_incumbent`.
2. **`v2.3.10` (`v3.1`) Domain Anti-Goodhart Checklists, Stage Ledger CLI, Playbook Memory, Confirm Crash Fix & Multi-Run Morning Auditor**
   - **Lazy Domain Anti-Goodhart Checklists (`references/domain-anti-goodhart.md`)**: concise conditionally loaded checklists for `Quant / Portfolio / Trading` and `CV / Object Detection / ML`, wired via 1-line conditional pointers in `research-charter-protocol.md`, `discover.md`, `plan.md`, `rsi.md`, and `rsi-critic-protocol.md` so applicable traps and `Guard-Metric` rules persist cleanly into `research-charter.md` without `SKILL.md` bloat.
   - **Pre-Registered Stage Ledger CLI (`rsi-gate.mjs stage`)**: adds `stage register`, `stage complete`, and `stage status` (working with `--run-dir` or `--manifest` even before `rsi-manifest.json` exists), enforcing criteria immutability and sequential `G0 -> G1 -> G2` gate ordering alongside active `eval-guard` ledger protection.
   - **Metabolic Playbook Memory & Cross-Platform Allowlists (`learnings.mjs playbook`)**: supports `PROBE`/`BASELINE`/`SEARCH`/`TRAP` entries, `[PIN]` slots, `--prune` FIFO eviction under a default 80-line cap, `--resolve-origin` in linked worktrees, `eval-guard` allowlists across Antigravity/Claude/DSH/Devin, `rsi-gate.mjs` scope/rollback exemptions + read-only `distillation_hint`, and human-gated `discover`/`rsi` closeout persistence.
   - **`Confirm` Crash Reclassification & `--confirm-timeout` (`rsi-gate.mjs`, `rsi.md`)**: adds optional per-stage `--confirm-timeout <sec>` and classifies single/multi-seed `Confirm` timeouts, non-zero exits, or unparseable outputs as `status: 'crash'` (rolling back cleanly without poisoning `seen-hashes.json` or `consecutive_non_keep`), reserving `'discard-noise'` strictly for valid evaluated runs.
   - **Multi-Run Morning Auditor (`eval-tsv.mjs audit-runs`, `evals.md --audit-runs`)**: scans local and linked-worktree `.worktree-runs.json` directories fail-soft, tails `rsi-results.tsv` + critic/swarm/stage state, handles both `reason` handoff schemas, and emits a compact triage table or structured JSON summary.
2. **`v2.3.09` (`v3`) Expert Research Charter, Empirical Discovery, 10-Point Critic & Convergence Hardening**
   - **Phase -1 Expert Research Charter Compiler (`references/research-charter-protocol.md`)**: automatically translates casual/non-expert user requests into a repo-grounded 6-block **Expert Research Charter** (`research-charter.md` with plain-language glosses, verified baseline, `[DEAD_END]` blacklist, pain-point guardrails, and orthogonal breakthrough axes), confirmed in one batch and locked by `eval-guard` + `rsi-critic.py` across the whole lifecycle (`--no-charter` to skip).
   - **Empirical `/autoresearch:discover` Engine (`discover-system` + default for quant/ML/algorithmic `evolve-system`)**: performs read-only multi-slice error anatomy (`discovery-state.json`), **Scope Oracle Headroom** & **minimal non-LLM structural baselines** (TS-RSI), mandatory external `WebSearch` + local Wiki/Memory retrieval, orthogonal axis + counter-prior generation (no pre-baked toggle cages), contrastive `Propose–Probe–Compose` probes (`Harness²`), **Probe-to-Prod Gap & Metric Self-Consistency verification**, and mandatory disk persistence (`discovery-state.json`, `discovery-report.md`, `handoff.json`).
   - **Reason Scope Lock, Critic Short-Circuit & Blind-Safe Materiality Gate (`reason.md`, `scripts/blind-judge.mjs`)**: isolates out-of-scope discoveries into a frozen `Side Findings` appendix, adds `[BLOCKING]`/`[MINOR]` Critic tagging with Round `>=2` zero-blocking convergence short-circuit, and enforces `--incumbent` / `--min-score-delta 3` + incumbent-tie protection so 1-point editorial wins hold incumbent instead of looping indefinitely.
   - **Zero-Lost-History Control Plane, Novelty Gate, Pareto Stepping Stones & Auto-Pivot**: `swarm-ctl.mjs discard-local` + `rsi-gate.mjs sim record-probe` unlock failed `IMPLEMENTING` proposals and persist probe failures into `sim-memory.json` + `probe-ledger.tsv`; Tiered Novelty Rejection caps `param_tweak` at 1/axis while never blocking `bugfix_on_prior` or `structural_new`; `rsi-gate.mjs stepping-stone` keeps `<= 4` Pareto stones for disjoint crossover; `iteration-context` + `ACTION=PIVOT_RECOMMENDED` breaks stalled loops back to `discover`; and Antigravity `wildcard` executes strictly outside the shared swarm board.
   - **Staged Research, 10-Point Blind Critic & Hardened `rsi-gate.mjs`**: `references/staged-research-protocol.md` manages heavy remote GPU/data/architecture pipelines via pre-registered gates (`stage-ledger.json`); `workflows/rsi-critic.py` upgrades to **10-Point Blind Critic** (`attribution_evidence_verified`, `structural_baseline_checked`, and `multi_lever_ablation_verified` for multi-mechanism incumbents); `rsi.md` supports 4-condition **Conditional Seamless Handoff** from `discover`/`plan` alongside OOS safety-buffer guidance; and `rsi-gate.mjs` cleanly formats structured guard metrics in `promotion-brief.md` (no `[object Object]`), improves `checkDiffClaimConsistency` with `-U3` context & stem+value knob matching, records full SIM `bucket_deltas`, and enforces unprefixed `guard_metric_rules` directly on sealed holdouts.
2. **`v2.3.08` Repo-Aware Autonomous Deep Triage & Lossless Stage Handoffs**
   - **Model-Primary Deep Triage (`orchestrate.sh triage`, `evolve-system`)**: inspects workspace milestones, modules, test/backtest/holdout harnesses, and prior `LEARNINGS.md` / `sim/*.json` read-only, runs the **5-Dimension Judgment** (Foundation, Discovery, Adversarial Debate, Metric/Verifier, and mandatory **RSI Auto-Elevation** for quant/ML/high-overfit/multi-module systems), and presents an evidence-backed plain-language brief for user sign-off before execution.
   - **Lossless Upstream → RSI Pipeline Handoffs**: `discover.md`, `reason.md`, `plan.md`, and `rsi.md` ingest upstream `handoff.json` context cleanly across `discover → reason → plan → rsi` (reserving `improve` for product/SaaS PRDs) while enforcing RSI 4-Gate audits, `screen-cmd`, and SHA256 verifier locks.
3. **`v2.3.08` Battle-Tested RSI & Swarm Hardening**
   - **Same-Family Default Model Routing & Dual-Split Guardrails**: prefers same-family/vendor workers & failover models to prevent cross-vendor `429` exhaustion (`references/swarm-protocol.md`); `rsi-gate.mjs evaluate` preserves backward-compatible unprefixed keys alongside stage-namespaced `verify.*` / `confirm.*` / `guard.*` metrics so `Guard-Metric` enforces core floors across both Verify and Confirm before burning sealed Holdout.
   - **Symlink-Safe `worktree-sync`, Hook Cleanup Exemptions & Self-Healing Hints**: `rsi-gate.mjs worktree-sync` advances worker worktrees to the promoted incumbent while preserving untracked `.venv`/cache symlinks; `dangerous-cmd-block.cjs` (Claude, Antigravity, Devin) narrowly allows strictly literal `.autoresearch-worktrees/` cleanup and temporary candidate branch deletion (`rsi-cand-*`, `ar-tmp-*`, `ar-fork-*`); `rsi-gate.mjs` (`Unknown --problem-id`) and `swarm-ctl.mjs` (`STALE_BASE`) emit actionable recovery hints.
4. **Token Subtraction (`v2.3.07`)**: compile-time per-host `strip_host_blocks` (`scripts/transform.sh`, `-11–16 KB` cross-host noise per host while keeping `regression.md` parity), slimmed `SKILL.md` (`-43.0%`) & 7 Mode B/C protocols, default compact single-line JSON across 5 control-plane CLIs (`--pretty` / `AR_PRETTY_JSON=1` opt-in), consecutive `trigger_fork` `fork_args` caching, `sim show --since-round --summary --problem-id`, `swarm-ctl --slim` + `board --limit --summary`, `eval-tsv.mjs tail --rows 5` with Anti-Amnesia `[Prior negative/dead-ends]`, static-first KV cache prefix ordering (`fork-and-flush.py` LCP `85.5%–87.7%`), deterministic `multi-seed-confirm.py`, and hook `shouldSkipDuplicate`.
5. **Pre-Submit & Serial `--scope-hash` Deduplication, Self-Metabolizing Memory & Hardened 4-Host Parity (`v2.3.06`)**
   - **Deduplication**: git-free `swarm-ctl.mjs hash-files` + `submit --scope-hash` pre-submit rejection and `rsi-gate.mjs` `<run_dir>/seen-hashes.json` serial rollback dedup.
   - **Self-Metabolizing Memory (`scripts/learnings.mjs`)**: first-class `[CORRECTION]` rules, `[scope:<glob>]`, monotonic `[L-xxx]` IDs (`os.tmpdir()` exclusive lock), CJK-aware `<=800`-token BM25 + `<=320`-token pinned slot, Coordinator `--resolve-origin`, `supersede`, and human-gated `consolidate --apply`.
   - **Verification & 5-Host `eval-guard` Parity**: `stdin`-only ReDoS-safe `scripts/assert-eval.mjs`, `rsi-gate.mjs cmdInit` command screening, dual-domain `protected_hashes` + `external_tool_hashes`, static anti-gaming diff probes, safe Phase 0 auto-discovery (`plan.md` / `rsi.md`), and unified linked-worktree + swarm control-plane + `origin_repo_root` `LEARNINGS.md` protection across **Antigravity**, **Claude Code**, **DSH**, **OpenAI Codex**, and **Devin**.
6. **Tri-Mode Default-ON Swarm Engine (`references/swarm-protocol.md`, `scripts/swarm-ctl.mjs`)**
   - **Default-ON with Graceful Opt-Out, Auto-Scale Guard & Multi-Track Sharding**: Swarm Mode is **ON by default** on Swarm-capable hosts (Antigravity native `swarm`, Claude Code Agent Teams, DSH `dsh-agent-team`, OpenAI Codex Multi-Agent `spawn_agent` + `.codex/agents/autoresearch-*.toml`), with `--no-swarm` / `--serial` opt-out (`--swarm` explicit alias, `--dry-run` topology preview), automatic fallback when team primitives are unavailable, **Auto-Scale Guard** (`[swarm] auto-serial: <reason>`) with `--execution-mode` / `--serial-reason` tracking, and **Multi-Track Mode C Sharding** for 2+ disjoint tracks.
   - **Mode A / Mode B / Mode C**: **Mode A-RSI** (`coordinator` + `rsi-gate.mjs`, `diagnostician`, `#debate`-excluded `wildcard`, `live-critic`, `STALE_BASE` cherry-pick, `#blind` review) & **Mode A-Classic**; **Mode B** (`predict`, `reason` zero-history `#blind` via `blind-judge.mjs`, `probe --mode autonomous`, `improve` Pre-mortem); **Mode C** (`security`, `debug` Race-to-Repro `[FOUND_REPRO]`, `fix`, `improve`).
7. **Five-Host Native Guardrails + Four-Host Swarm + `v2.3.04` Paired Holdout / Worktree Gate**
   - **Google Antigravity (`antigravity-plugin/`)**: native `swarm` + `workspace:"share"` + `swarm_monitor` + `run_workflow` `#blind` (`workflows/rsi-critic.py`) + linked-worktree & `origin_repo_root` `eval-guard.cjs`.
   - **Claude Code (`claude-plugin/`)**: Agent Teams (`TeamCreate` / `SendMessage` / `TaskCreate` / `isolation: "worktree"`, non-team `Agent` for `wildcard` and `#blind` judges) + linked-worktree `eval-guard.cjs` + Swarm-aware `subagent-context.cjs`.
   - **DeepSeek Harness (`dsh-plugin/`)**: `transform.sh --dsh`, `install.sh --dsh`, `subagent(cwd=worktree)` + `team_task_*` (`dsh-agent-team`) + native `workflow` `#blind` + **0-LLM-tool Cordis Guard plugin** (`dsh-autoresearch-guard`, `ctx.tools.guard` + `tools/pre-execute`).
   - **OpenAI Codex (`plugins/autoresearch/`)**: `transform.sh --codex`, `install.sh --codex` (skills + 5 custom `.codex/agents/autoresearch-*.toml` roles + `hooks.json` guardrails), Default-ON Multi-Agent Swarm (`spawn_agent` / `send_input` / `wait_agent` / `close_agent` + isolated git worktrees, zero-history `autoresearch-blind-judge`), and full `Bash`/`apply_patch` linked-worktree `eval-guard.cjs` + `subagent-context.cjs`.
   - **Devin (`devin-plugin/`) & `v2.3.04` Paired Holdout / Worktree Gate**: native Devin CLI / Desktop plugin (`transform.sh --devin`, `install.sh --devin`, `PreToolUse` + `UserPromptSubmit` hooks) alongside `v2.3.04` paired baseline-vs-incumbent sealed holdout comparison and `rsi-gate.mjs` (`worktree-prep`, `evaluate --from-sha`, `worktree-clean`).
8. **`/autoresearch:rsi` — RSI & CRSI Module-Improvement Control Plane, Tooling & Knowledge Compounding**
   - **4-Gate Readiness Audit** (`L1_AUTO` / `L2_GATED` / `L3_BLOCKED`), **SHA256 Immutable Verifier & Holdout Lock** (`scripts/rsi-gate.mjs`), **SIM / CRSI** (`autoresearch/sim/<module>.json`), **10-Point Anti-Goodhart Critic & Human Promotion Brief** (**never auto-merges or deploys**), deterministic CLI suite (`swarm-ctl.mjs`, `rsi-gate.mjs`, `assert-eval.mjs`, `eval-tsv.mjs`, `blind-judge.mjs`, `fork-select.mjs`, `learnings.mjs`), `references/algorithm-experiment-protocol.md`, `references/knowledge-loop.md`, and `references/product-optimization-zh.md`.

---

## Why This Exists

[Karpathy's autoresearch](https://github.com/karpathy/autoresearch) demonstrated that a 630-line Python script could autonomously improve ML models overnight — **100 experiments per night** — by following simple principles: one metric, constrained scope, fast verification, automatic rollback, git as memory.

**Autoresearch generalizes these principles to ANY domain** — code, algorithms, ML/prompts, content, marketing, sales, security, DevOps, or anything with a mechanical verifier.

**Architecture (`v2.1+` → `v3`):** A thin routing `SKILL.md` dispatches to **16 self-contained command protocols** (with compile-time per-host protocol stripping via `transform.sh` and slimmed prompts), backed by deterministic shell/Node control-plane scripts (`orchestrate.sh`, `swarm-ctl.mjs`, `rsi-gate.mjs`, `assert-eval.mjs`, `eval-tsv.mjs`, `blind-judge.mjs`, `fork-select.mjs`, `learnings.mjs`) and runtime safety hooks.

---

## How It Works

```
LOOP (N iterations or until done):
  1. Review current state + git history + results log (+ SIM / LEARNINGS)
  2. Pick the next change (based on what worked, what failed, what's untried)
  3. Make ONE focused change (strictly inside Scope)
  4. Git commit (before or gated on verification)
  5. Run mechanical verification (tests, benchmarks, Confirm seeds, Guard)
  6. If improved → keep. If worse / noisy / guard-fail → auto-revert. If crashed → fix or skip.
  7. Log the result (TSV + SIM attribution)
  8. Repeat until N iterations complete, plateau triggers fork-and-flush, or goal is met.
```

Every improvement stacks. Every failure auto-reverts. Progress is logged in TSV format.

### The Setup Phase

Before looping, the agent performs a one-time setup:

1. **Read context** — reads all in-scope files (and recalls `autoresearch/LEARNINGS.md` / SIM memory)
2. **Define goal** — extracts or asks for a mechanical metric
3. **Define scope** — which files can be modified vs read-only / protected
4. **Establish baseline** — runs verification on current state (iteration #0)
5. **Confirm and go** — shows setup, then begins the loop

### 8 Critical Rules

| # | Rule |
|---|------|
| 1 | **Bounded by default** — every command has a default iteration count; unlimited is opt-in via `Iterations: unlimited` |
| 2 | **Read before write** — understand full context before modifying |
| 3 | **One change per iteration** — atomic changes; if it breaks, you know why |
| 4 | **Mechanical search signal, independent acceptance** — no subjective "looks good"; the optimized metric never certifies behavior preservation |
| 5 | **Automatic rollback** — failed changes revert instantly |
| 6 | **Simplicity wins** — equal results + less code = keep |
| 7 | **Git is memory** — experiments committed with `experiment:` / `rsi:` prefix; agent reads `git log` + `git diff` before each iteration |
| 8 | **When stuck, think harder** — re-read, combine near-misses, run Fork-and-Flush, try radical changes |

---

## Hooks & Safety

Hooks are defense-in-depth guardrails, not a security sandbox. **Google Antigravity**, **Claude Code**, **DeepSeek Harness (DSH)** (via 0-LLM-tool Cordis plugin `dsh-autoresearch-guard`), **OpenAI Codex**, and **Devin** ship native runtime guardrails; **pi** ships equivalent guardrails via extension events (`tool_call`, `before_agent_start`, `input`, `session_start`, `session_shutdown`). OpenCode and Muse ship the core 15-command skill/runtime/install surface without hook parity.

### What's Protected

| Hook | What it does | Event (Claude Code / Antigravity / DSH / Codex / Devin) |
|------|-------------|----------------------------------------------------------|
| **eval-guard** *(Antigravity, Claude Code, DSH, Codex, Devin)* | Resolves linked worktree context (`worktree-prep` / `isolation: "worktree"`); blocks holdout reads, blocks writes/edits/`apply_patch` on `rsi-manifest.json`, `rsi-results.tsv`, `sim-memory.json`, `swarm-state.json`, `swarm-board.jsonl`, locked verifiers, and `autoresearch/sim/`, and prompts on writes outside `Scope` (`ctx.tools.guard` + `tools/pre-execute` on DSH) | `PreToolUse` / `ctx.tools.guard` |
| **scout-block** *(Claude Code)* | Blocks `node_modules/`, `.git/`, `__pycache__/`, etc. from filling your context | `PreToolUse` |
| **privacy-block** | Blocks `.env`, SSH keys, credentials from being read or written in sessions | `PreToolUse` |
| **dangerous-cmd-block** | Blocks force-push, `rm -rf`, `git reset --hard` | `PreToolUse` |
| **iteration-context** | Injects recent TSV iteration data after context compaction | `UserPromptSubmit` / `PreInvocation` |
| **subagent-context** *(Claude Code, Codex)* | Resolves linked worktrees and injects active RSI manifest, `incumbent_sha`, allowed scope, and Swarm state (`Mode`, `Evaluations`, `Critique Cap`, `wildcard` `#debate` exclusion) | `SubagentStart` |
| **dev-rules-reminder** *(Claude Code)* | Re-injects plan path and code standards after compaction | `UserPromptSubmit` |
| **simplify-gate** *(Claude Code)* | Warns at 400 LOC, blocks at 800 LOC before shipping | `UserPromptSubmit` |
| **session-init** *(Claude Code)* | Sets up project context at session start | `SessionStart` |
| **stop-notify** *(Claude Code)* | Terminal notification + optional webhook on session end | `SessionEnd` |

### Configuration

All hooks are **on by default**. Disable individually only for troubleshooting:

```bash
# Disable a specific hook
export AR_DISABLE_SCOUT_BLOCK=1
export AR_DISABLE_PRIVACY_BLOCK=1
export AR_DISABLE_DANGEROUS_CMD_BLOCK=1
# ... etc for each hook name
```

Optional webhook for session completion notifications:

```bash
export AR_NOTIFY_WEBHOOK=https://hooks.slack.com/services/...
```

Customize blocked directories with a `.ckignore` file (gitignore syntax) at your project root.

See [guide/hooks.md](guide/hooks.md) for full reference. Release preparation and contributor verification live in [scripts/release.md](scripts/release.md).

---

## Commands

| Command | What it does | Default Iterations |
|---------|--------------|--------------------|
| `/autoresearch` | **Classic:** Core iterate loop: modify → verify → keep/discard · **Orchestrator:** free-form goal → auto-select pipeline → loop until predicate met | 25 / goal-bounded |
| `/autoresearch:rsi` | **RSI/CRSI loop:** 4-gate readiness audit → SHA256 verifier lock → SIM-guided diagnostics loop → 9-point Critic → human promotion brief | 20 |
| `/autoresearch:discover` | **Boundary-breaking discovery:** error slicing → Oracle & dumb baseline → external search → orthogonal `Propose–Probe–Compose` | one-shot / probes |
| `/autoresearch:plan` | Convert goal into validated config | one-shot |
| `/autoresearch:debug` | Hunt bugs via hypothesis iteration | 15 |
| `/autoresearch:fix` | Crush errors one-by-one to zero | 20 |
| `/autoresearch:security` | STRIDE + OWASP audit with red-team | 15 |
| `/autoresearch:ship` | Ship through 8 phases | linear |
| `/autoresearch:scenario` | Generate edge cases across 12 dimensions | 20 |
| `/autoresearch:predict` | 5 expert personas debate | one-shot |
| `/autoresearch:learn` | Scout → generate docs → validate → fix | 10 |
| `/autoresearch:reason` | Adversarial debate with blind judges | 8 |
| `/autoresearch:probe` | 8 personas interrogate requirements | 15 |
| `/autoresearch:improve` | Product/SaaS research: ICP challenges, competitor gaps, PRDs (use `discover` for algorithms/quant/ML/systems) | 15 |
| `/autoresearch:evals` | Analyze iteration results: trends, plateaus | one-shot |
| `/autoresearch:regression` | Stability gate: baseline vs candidate, verdict STABLE/UNSTABLE | one-shot |

**Universal flags:** `Iterations: N`, `Iterations: unlimited`, `--evals`, `--evals-interval N`, `--chain <targets>`, `--<subcommand>` shorthand, `--no-swarm` / `--serial`, `--swarm`, `--dry-run`, `--shared-resource`, `--no-fork`, `Forks: K`, `Guided: R`.

**All commands use interactive setup when invoked without arguments.** Just type the command — the agent asks for what it needs with smart defaults based on your codebase.

> **Antigravity users:** Invoke via natural language or `autoresearch <subcommand>` (e.g., `autoresearch rsi ...`, `autoresearch debug ...`). Tri-Mode Swarm runs Default-ON via native `swarm` + `workspace:"share"` + `swarm_monitor`, with `run_workflow` for `#blind` Critic/Judges and Fork-and-Flush.
>
> **DeepSeek Harness (DSH) users:** Invoke via `autoresearch <subcommand>` with Default-ON `dsh-agent-team` + `subagent(cwd=worktree)` + `workflow` `#blind` judging and 0-LLM-tool `dsh-autoresearch-guard`.
>
> **Devin users:** Invoke via `/autoresearch` in Devin CLI or Devin Desktop with full `eval-guard` / `privacy-block` / `dangerous-cmd-block` / `iteration-context` hook protection.
>
> **OpenCode users:** Commands use underscore naming (`/autoresearch_rsi`, `/autoresearch_debug`, `/autoresearch_fix`, etc.). All 16 commands available.
>
> **Codex users:** Invoke via `$autoresearch` mention syntax (`$autoresearch rsi`, `$autoresearch debug`, `$autoresearch plan`, etc.). Tri-Mode Swarm runs Default-ON via Multi-Agent (`spawn_agent` + `.codex/agents/autoresearch-*.toml` + isolated git worktrees) with native `PreToolUse` / `UserPromptSubmit` / `SubagentStart` hooks.

### Quick Decision Guide

| I want to... | Use |
|--------------|-----|
| Give a plain-language goal, let it self-orchestrate | `/autoresearch <goal>` (bare, no Metric/Verify) |
| Run a locked RSI/CRSI module-improvement loop with Critic audit | `/autoresearch:rsi` |
| Improve test coverage / reduce bundle size / any metric | `/autoresearch` |
| Run bounded iterations | Add `Iterations: N` to any command |
| Don't know what metric to use | `/autoresearch:plan` |
| Run a security audit | `/autoresearch:security` |
| Ship a PR / deployment / release | `/autoresearch:ship` |
| Optimize without breaking existing tests | Add `Guard: npm test` |
| Prevent Winner's Curse on stochastic/ML metrics | Add `Confirm:` / `Confirm-Seeds:` + `Min-Delta:` |
| Hunt all bugs in a codebase | `/autoresearch:debug` |
| Fix all errors (tests, types, lint) | `/autoresearch:fix` |
| Debug then auto-fix | `/autoresearch:debug --fix` |
| Check if something is ready to ship | `/autoresearch:ship --checklist-only` |
| Explore edge cases for a feature | `/autoresearch:scenario` |
| Generate test scenarios | `/autoresearch:scenario --format test-scenarios` |
| Get expert opinions before starting | `/autoresearch:predict` |
| Analyze from multiple angles then debug | `/autoresearch:predict --chain debug` |
| Generate docs for a new codebase | `/autoresearch:learn --mode init` |
| Update existing docs after changes | `/autoresearch:learn --mode update` |
| Debate an architecture decision | `/autoresearch:reason --domain software` |
| Surface hidden constraints before starting | `/autoresearch:probe` |
| Pre-flight a fuzzy goal then loop | `/autoresearch:probe --chain plan,autoresearch` |
| Discover what to build next for your ICP | `/autoresearch:improve` |
| Research competitors and generate PRDs | `/autoresearch:improve --depth deep` |
| Probe requirements then research improvements | `/autoresearch:probe --improve` |
| Analyze trends and plateaus across past runs | `/autoresearch:evals` |
| Check if a run has stalled | `/autoresearch:evals --file *-results.tsv` |
| Verify a change won't regress before pushing | `/autoresearch:regression` |
| Gate a PR: predict, fix, re-gate, then ship | `/autoresearch:regression --predict --fix --ship` |

---

## Quick Start

### Google Antigravity

Clone `Minokun/autoresearch-swarm` and symlink the native `antigravity-plugin` directory into `~/.gemini/config/plugins/autoresearch`:

```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
mkdir -p ~/.gemini/config/plugins
ln -sfn "$(pwd)/autoresearch-swarm/antigravity-plugin" ~/.gemini/config/plugins/autoresearch
agy plugin list
```

You should see `autoresearch (enabled, 2.3.11-agy.1)` with 1 skill and 1 hook group (`eval-guard`, `dangerous-cmd-block`, `privacy-block`, `iteration-context`) plus native `swarm` and `run_workflow` support. Because it is symlinked to your clone, `git pull` updates Antigravity immediately.

### DeepSeek Harness (DSH) Quick Start

**Guided installer (recommended):**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --dsh --global
```

Then enable the **0-LLM-tool** Cordis guard plugin in your DSH profile `cordis.patch.yml`:
```yaml
- insert:
    - id: autoresearch-guard
      name: 'dsh-autoresearch-guard'
      config: { skill: true, guard: true }
```

> Syncs `dsh-plugin/skills/autoresearch` + `dsh-plugin/lib` (`dsh-autoresearch-guard`, using `ctx.tools.guard` and `tools/pre-execute` with 0 registered LLM tools). Supports Default-ON `dsh-agent-team` + `subagent(cwd=worktree)` + native `workflow` `#blind` judging.

### Devin Quick Start

**Guided installer (CLI / Desktop, global or project-local):**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --devin --global   # or --local for project .devin/
```

> Installs the 15-command skill + `PreToolUse` / `UserPromptSubmit` hooks (`eval-guard.cjs`, `privacy-block.cjs`, `dangerous-cmd-block.cjs`, `iteration-context.cjs`) into `~/.config/devin/` (or `.devin/`). Run `/autoresearch` in Devin CLI or Devin Desktop to start.

### Claude Code

**Option A — npx install (recommended):**

```bash
npx skills add Minokun/autoresearch-swarm
```

All 15 commands are available after restarting Claude Code.

**Option B — Plugin install:**

```
/plugin marketplace add Minokun/autoresearch-swarm
/plugin install autoresearch@autoresearch
```

> **Note:** Start a new Claude Code session after installing. Reference files aren't resolvable in the same session where installation happened — this is a Claude Code platform limitation.

**Updating (no reinstall needed):**
```
/plugin update autoresearch
```

Run `/reload-plugins` to activate. No need to uninstall or re-clone.

**Option C — Manual copy:**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git

# Copy skill + subcommands to your project
cp -r autoresearch-swarm/.claude/skills/autoresearch .claude/skills/autoresearch
cp -r autoresearch-swarm/.claude/commands/autoresearch .claude/commands/autoresearch
cp autoresearch-swarm/.claude/commands/autoresearch.md .claude/commands/autoresearch.md
```

Or install globally:
```bash
cp -r autoresearch-swarm/.claude/skills/autoresearch ~/.claude/skills/autoresearch
cp -r autoresearch-swarm/.claude/commands/autoresearch ~/.claude/commands/autoresearch
cp autoresearch-swarm/.claude/commands/autoresearch.md ~/.claude/commands/autoresearch.md
```

**Option D — Guided installer:**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --claude --global
```

### OpenCode Quick Start

**Option A — Guided installer (recommended):**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --opencode --global
```

**Option B — Manual copy:**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git

cp -r autoresearch-swarm/.opencode/skills/autoresearch .opencode/skills/autoresearch
cp autoresearch-swarm/.opencode/commands/autoresearch*.md .opencode/commands/
```

Or globally:
```bash
cp -r autoresearch-swarm/.opencode/skills/autoresearch ~/.config/opencode/skills/autoresearch
cp autoresearch-swarm/.opencode/commands/autoresearch*.md ~/.config/opencode/commands/
```

> All 15 commands available as `/autoresearch_rsi`, `/autoresearch_debug`, `/autoresearch_fix`, `/autoresearch_improve`, etc.

### Codex Quick Start

**Option A — Guided installer (recommended — installs skills + 5 Swarm agent roles + native hooks):**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --codex --global   # or --local for project .codex/
```

1. Enable Multi-Agent Swarm in `~/.codex/config.toml` (or `.codex/config.toml`):
```toml
[features]
multi_agent = true

[agents]
max_threads = 6
max_depth = 1
```
2. Run `/hooks` in Codex CLI to review and trust the installed hooks (`eval-guard`, `privacy-block`, `dangerous-cmd-block`, `iteration-context`, `subagent-context`; ensure `[features] hooks = true` if disabled).

**Option B — Manual skill-only copy (without hooks or Swarm agent templates):**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cp -r autoresearch-swarm/.agents/skills/autoresearch ~/.codex/skills/autoresearch
```

> Invoke via `$autoresearch` mention syntax. Subcommands are keywords: `$autoresearch rsi`, `$autoresearch plan`, `$autoresearch debug`, `$autoresearch evals`, etc.
> The guided installer places the 5 custom Swarm role definitions (`autoresearch-explorer`, `autoresearch-wildcard`, `autoresearch-scout`, `autoresearch-critic`, `autoresearch-blind-judge`) under `.codex/agents/` and merges `hooks.json` alongside your existing Codex hooks.

### pi Quick Start

**Option A — Guided installer (recommended):**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --pi --global
```

**Option B — pi package install:**
```bash
pi install git:github.com/Minokun/autoresearch-swarm
```

**Option C — Try without installing:**
```bash
pi -e ./pi-extension
```

> Invoke commands as pi prompt templates: `/autoresearch`, `/autoresearch_rsi`, `/autoresearch_debug`, `/autoresearch_fix`, … (underscore names). The dispatcher is a skill: `/skill:autoresearch`.
> The pi extension ports the Claude hook guardrails (scout/privacy/dangerous-cmd block, iteration context, simplify gate, stop-notify) to pi extension events. See [`pi-extension/README.md`](pi-extension/README.md) for the full hook→event mapping and `AR_DISABLE_*` flags.

### Muse Quick Start

**Option A — Guided installer (recommended):**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --muse --global
```

**Option B — Manual install with the Muse CLI:**
```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
muse skills install autoresearch-swarm/.muse/skills/autoresearch --scope user
```

Or project-local, so every Muse session in that project picks it up. Run it from your project folder:
```bash
cd /path/to/your-project
bash /path/to/autoresearch-swarm/scripts/install.sh --muse --local
```

> Invoke by asking Muse to use the autoresearch skill with a subcommand keyword: `autoresearch rsi`, `autoresearch plan`, `autoresearch debug`, `autoresearch fix`, etc.
> The installed Muse package includes the bundled orchestrator, RSI gate, and regression helpers under `.muse/skills/autoresearch/`.

### Run It

```
/autoresearch
Goal: Increase test coverage from 72% to 90%
Scope: src/**/*.test.ts, src/**/*.ts
Metric: coverage % (higher is better)
Verify: npm test -- --coverage | grep "All files"
Iterations: 25
```

The agent reads all files, establishes a baseline, and starts iterating — one change at a time. Keeps improvements, auto-reverts failures, logs everything. Stops after N iterations or when you interrupt.

---

## /autoresearch:rsi — RSI & CRSI Module Improvement

Recursive Self-Improvement (`rsi`) & Continual RSI (`CRSI`) engine for high-rigor module, algorithm, heuristic, and pipeline optimization where Goodhart's Law, evaluator tampering, and stochastic noise must be prevented mechanically.

```
/autoresearch:rsi
Goal: Improve retrieval recall@10 without hurting p95 latency
Module: retriever
Scope: src/retriever/**
Metric: recall_at_10 (higher_is_better)
Verify: python eval/search_eval.py --split dev --json
Confirm: python eval/search_eval.py --split confirm --seed {seed} --json
Confirm-Seeds: 42,123,2026
Guard: pytest tests/retriever_contract.py
Guard-Metric: p95_ms <= 120
Protect: eval/search_eval.py, data/dev.jsonl
Holdout: data/sealed_holdout.jsonl
Dataset: rag-v2-dev
Policy: qwen3-reranker
Carry-SIM: auto
Iterations: 20
```

**4-Phase Architecture:**
1. **Phase 0 — 4-Gate Readiness Audit:** Checks Mechanical Verifiability, Split & Leakage Firewall (`search_dev` / `confirm_dev` / `sealed_holdout`), Multi-Metric Guardrails, and Cheap Git Rollback → assigns `L1_AUTO`, `L2_GATED`, or `L3_BLOCKED` (hard stop if Gate 1 or Gate 4 fails — never invents proxy metrics).
2. **Phase 1 — Immutable Verifier Lock (`scripts/rsi-gate.mjs`):** Records SHA256 hashes of evaluators/fixtures in `rsi-manifest.json` and captures iteration 0 baseline. In Antigravity, `hooks/eval-guard.cjs` enforces at runtime that holdout reads and verifier/manifest writes are denied.
3. **Phase 2 — SIM-Guided Diagnostics Loop:** Recalls prior module SIM (`autoresearch/sim/<module>.json`) + `autoresearch/LEARNINGS.md`, forms one root-cause-grouped hypothesis (`--problem-id`, `--action add|revise|replace|remove`, `--predict-buckets`), and gates every candidate through `rsi-gate.mjs evaluate` (scope check → SHA256 verify → `Verify` → `Confirm` / `1.5σ` multi-seed check → `Guard` / `Guard-Metric` → deterministic `fixed`/`missed`/`regressed` SIM attribution → atomic commit or rollback). Runs Fork-and-Flush on plateaus.
4. **Phase 3 & 4 — 7-Point Anti-Goodhart Critic & Human Promotion Brief:** Launches a zero-history independent Critic (`workflows/rsi-critic.py` or `rsi-gate.mjs critic-packet` + fresh `research` subagent) returning `APPROVE`, `NEEDS_HUMAN_REVIEW`, or `REJECT_CHEAT`, then generates `promotion-brief.md` and updates SIM/CRSI only after human confirmation (**never auto-merges or deploys**).

| Argument | Purpose |
|----------|---------|
| `Confirm:` / `Confirm-Seeds:` | Independent confirmation command & comma-separated seeds (`1.5σ` Winner's Curse filter) |
| `Min-Delta:` / `Confirm-Min-Delta:` | Minimum improvement required to beat incumbent on `Verify` / `Confirm` |
| `Guard-Metric:` | Quantitative guardrail bounds (e.g., `latency_ms <= 200; avg_boxes <= 15`) |
| `Protect:` / `Holdout:` | Extra paths SHA256-locked (`Protect`) or forbidden from reads/writes (`Holdout`) |
| `Carry-SIM:` / `Dataset:` / `Policy:` | CRSI memory inheritance (`auto` \| `none` \| `<path>`) and provenance labels |

---

## /autoresearch:plan — Goal to Config

The hardest part isn't the loop — it's defining Scope, Metric, and Verify correctly. `/autoresearch:plan` converts your plain-language goal into a validated, ready-to-execute configuration.

```
/autoresearch:plan
Goal: Make the API respond faster
```

Walks through 5 steps: capture goal → define scope → define metric → define direction → validate verify command (dry-run). Every gate is mechanical — scope must resolve to files, metric must output a number, verify must pass a dry-run. Emits a `handoff.json` for chaining.

---

## /autoresearch:debug — Autonomous Bug Hunter

Scientific method meets autoresearch loop. Doesn't stop at one bug — iteratively hunts ALL bugs using falsifiable hypotheses, evidence-based investigation, and 7 investigation techniques.

```
/autoresearch:debug
Scope: src/api/**/*.ts
Symptom: API returns 500 on POST /users
Iterations: 15
```

**How it works:** Gather symptoms → Recon → Hypothesize (specific, testable) → Test (one experiment per iteration) → Classify (confirmed/disproven/inconclusive) → Log → Repeat.

Every finding requires code evidence (file:line + reproduction steps). Every disproven hypothesis is logged — equally valuable.

| Flag | Purpose |
|------|---------|
| `--fix` | After hunting, auto-switch to `/autoresearch:fix` |
| `--scope <glob>` | Limit investigation scope |
| `--symptom "<text>"` | Pre-fill symptom |
| `--severity <level>` | Minimum severity to report |

---

## /autoresearch:fix — Autonomous Error Crusher

Takes a broken state and iteratively repairs it until everything passes. ONE fix per iteration. Atomic, committed, verified, auto-reverted on failure.

```
/autoresearch:fix
Iterations: 20
```

Auto-detects what's broken (tests, types, lint, build) → Prioritizes (blockers first) → Fixes ONE thing → Commits → Verifies error count decreased → Guard check → Keep/Revert → Repeat. **Stops automatically when error count hits zero.**

| Flag | Purpose |
|------|---------|
| `--target <command>` | Explicit verify command |
| `--guard <command>` | Safety command that must always pass |
| `--category <type>` | Only fix specific type (test, type, lint, build) |
| `--from-debug` | Read findings from latest debug session |

**Chain them:** `/autoresearch:debug` → `/autoresearch:fix --from-debug`

---

## /autoresearch:security — Autonomous Security Audit

Read-only security audit using STRIDE threat modeling, OWASP Top 10 sweeps, and red-team adversarial analysis with 4 hostile personas.

```
/autoresearch:security
Iterations: 15
```

Codebase recon → asset inventory → trust boundaries → STRIDE threat model → attack surface map → autonomous testing loop → structured report. Every finding requires code evidence (file:line + attack scenario).

| Flag | Purpose |
|------|---------|
| `--diff` | Only audit files changed since last audit |
| `--fix` | Auto-fix confirmed Critical/High findings |
| `--fail-on <severity>` | Exit non-zero for CI/CD gating |

**Output:** Creates `autoresearch/security-{date}-{slug}/` with structured report files.

---

## /autoresearch:ship — Universal Shipping Workflow

Ship anything through 8 phases: **Identify → Inventory → Checklist → Prepare → Dry-run → Ship → Verify → Log.**

```
/autoresearch:ship --auto
```

Auto-detects what you're shipping (code PR, deployment, blog post, email campaign, sales deck, research paper, design assets) and generates domain-specific checklists — every item mechanically verifiable.

| Flag | Purpose |
|------|---------|
| `--dry-run` | Validate everything but don't ship |
| `--auto` | Auto-approve if checklist passes |
| `--force` | Skip non-critical items (blockers still enforced) |
| `--rollback` | Undo last ship action |
| `--monitor N` | Post-ship monitoring for N minutes |
| `--checklist-only` | Just check readiness |

**9 supported types:** code-pr, code-release, deployment, content, marketing-email, marketing-campaign, sales, research, design.

---

## /autoresearch:scenario — Scenario Explorer

Autonomous scenario exploration engine. Takes a seed scenario and iteratively generates situations across 12 dimensions — happy paths, errors, edge cases, abuse, scale, concurrency, temporal, data variation, permissions, integrations, recovery, and state transitions.

```
/autoresearch:scenario
Scenario: User attempts to checkout with multiple payment methods
Iterations: 20
```

Seed analysis → Decompose into 12 dimensions → Generate ONE situation per iteration → Classify (new/variant/duplicate) → Expand edge cases → Log → Repeat.

| Flag | Purpose |
|------|---------|
| `--domain <type>` | software, product, business, security, marketing |
| `--depth <level>` | shallow (10), standard (20), deep (50+) |
| `--format <type>` | use-cases, user-stories, test-scenarios, threat-scenarios |
| `--focus <area>` | edge-cases, failures, security, scale |

---

## /autoresearch:predict — Multi-Persona Prediction

Before you debug, fix, or ship — get 5 expert perspectives in 2 minutes.

Simulates a team (Architect, Security Analyst, Performance Engineer, Reliability Engineer, Devil's Advocate) who independently analyze your code, debate findings, and reach consensus.

```
/autoresearch:predict --chain debug
```

- `--chain debug` — pre-ranked hypotheses before debugging
- `--chain security` — multi-persona red team analysis
- `--chain scenario,debug,fix` — full quality pipeline

---

## /autoresearch:learn — Autonomous Documentation Engine

Scout codebase → generate docs → validate → fix → repeat. 4 modes: init (create from scratch), update (refresh existing), check (read-only health report), summarize (quick overview).

```
/autoresearch:learn --mode init --depth deep
Iterations: 10
```

Dynamic doc discovery, project-type detection, validation-fix loop, git-diff scoping for updates, selective single-doc update with `--file`. Auto-generates Mermaid architecture diagrams, API reference, testing guide, config guide, and cross-reference links.

---

## /autoresearch:reason — Adversarial Refinement

Extends autoresearch to **subjective domains** where no objective metric exists. The blind judge panel (backed by deterministic randomization and vote tallying in `scripts/blind-judge.mjs`) is the fitness function.

```
/autoresearch:reason
Task: Should we use event sourcing for our order management system?
Domain: software
Iterations: 8
```

**How it works:** Generate-A → Critic attacks → Author-B responds → Synthesizer merges → Blind judge panel (randomized labels) picks winner → Winner becomes new A → Repeat until convergence. Every agent is a cold-start fresh invocation — no history bleed.

| Flag | Purpose |
|------|---------|
| `--judges N` | Judge count (3-7, odd preferred) |
| `--convergence N` | Consecutive wins to converge (default 3) |
| `--mode <mode>` | convergent (default), creative, debate |
| `--domain <type>` | software, product, business, security, research, content |
| `--chain <targets>` | Chain converged output to any autoresearch command |

**Output:** Creates `autoresearch/reason-{date}-{slug}/` with lineage.md, candidates.md, judge-transcripts.md, reason-results.tsv, handoff.json.

---

## /autoresearch:probe — Adversarial Requirement Interrogation

Eight adversarial personas interrogate user and codebase together until net-new constraints saturate. Output is the 5 autoresearch primitives (Goal/Scope/Metric/Direction/Verify) plus a `handoff.json` ready to feed any downstream command.

```
/autoresearch:probe --chain plan,autoresearch
Topic: Add multi-tenant isolation to the database layer
```

**The 8 personas:** Skeptic, Edge-Case Hunter, Scope Sentinel, Ambiguity Detective, Contradiction Finder, Prior-Art Investigator, Success-Criteria Auditor, Constraint Excavator.

| Flag | Purpose |
|------|---------|
| `--depth <level>` | shallow (5 rounds), standard (15), deep (30) |
| `--adversarial` | Rotate Skeptic + Contradiction Finder + Edge-Case Hunter to front |
| `--mode <mode>` | interactive (default) or autonomous |
| `--chain <targets>` | plan, predict, debug, scenario, reason, fix, ship, learn |

**Output:** Creates `autoresearch/probe-{date}-{slug}/` with probe-spec.md, constraints.tsv, autoresearch-config.yml, handoff.json.

---

## /autoresearch:improve — Product Improvement Engine

Research what to build next. Discovers ICP challenges via deep multi-source research, scores and ranks improvements (including RICE scoring matrix and Chinese grounding rules via `references/product-optimization-zh.md`), and generates per-feature PRDs with evidence chains. Supports bridging directly into `plan` via `handoff.json`.

```
/autoresearch:improve
Goal: Improve onboarding conversion
ICP: B2B SaaS product managers at 50-500 person companies
```

**How it works:** Resolve product context → Research across 5 categories (ICP challenges, competitor gaps, market trends, UX & experience, revenue & growth) → Saturate → ICP binary gate → Tiered ranking (Must-have / Nice-to-have / Moonshot) → User selects features → Generate PRDs.

| Flag | Purpose |
|------|---------|
| `--icp "<text>"` | Ideal customer profile |
| `--discover` | Force codebase scan even with existing context |
| `--no-discover` | Skip auto-discover |
| `--depth <level>` | shallow (5), standard (15), deep (30+) |
| `--seeds <categories>` | Override default research categories |

**Output:** Creates `autoresearch/improve-{date}-{slug}/` with research-findings.md, improvement-plan.md, per-feature PRDs, summary.md, improve-results.tsv, handoff.json.

**Chain into improve:** `/autoresearch:probe --improve`, `/autoresearch:predict --improve`, `/autoresearch:debug --improve`.

---

## /autoresearch:evals — Results Analyzer

Analyzes `*-results.tsv` files from any autoresearch run using deterministic `scripts/eval-tsv.mjs`. Surfaces trends, plateau detection, convergence signals, cross-run comparisons, and iteration efficiency. Backward compatible with v2.0.x TSV format.

```
/autoresearch:evals
/autoresearch:evals --file coverage-results.tsv
```

**Adaptive checkpoints:** floor(max_iterations/3), minimum 1 checkpoint. Reports per-checkpoint delta, stall detection, best iteration, and a recommendation (continue / stop / change strategy).

**Inline evals during a run:**
```
/autoresearch
Goal: Reduce bundle size below 200kb
Iterations: 30
--evals-interval 10
```

Prints a checkpoint report every 10 iterations without interrupting the loop.

---

## /autoresearch:regression — Stability Gate

Before you push, prove the change didn't break what already worked. Captures baseline behavior from a `git worktree` of the base ref, diffs the candidate across **8 dimensions**, and emits a single **STABLE / UNSTABLE** verdict.

```
/autoresearch:regression --predict --evals --fix --ship
```

**Core invariant:** a regression is a **green→red transition only**. Pre-existing failures (red→red), new tests (absent→red), and flaky tests (flake→red) are classified and excluded — never counted as regressions.

**Tiered verdict:**
- **HARD gate** (any green→red = UNSTABLE): `functional`, `api-contract`, `data-migration`, `integration-e2e`
- **SCORE** (0–100, noise-tolerant, weighted; UNSTABLE below threshold 95): `flakiness` .30, `performance` .30, `resource` .20, `visual-ui` .20

| Flag | Purpose |
|------|---------|
| `--select auto` | Use detected affected-test mapper (jest `--findRelatedTests`, nx affected) else FULL suite — never a silent subset |
| `--samples N` / `--noise-band %` | Tune the perf statistical gate (default 7 samples/side, Mann–Whitney U) |
| `--fix` / `--fix-cycles N` | Re-gate after fixing; each cycle must strictly shrink the blocking-set (max 3) |
| `--predict` | Pre-empt likely regressions before the gate runs |
| `--reason` | Adversarial root-cause when a regression's cause is ambiguous |
| `--debug` | Force the bisect Hunter (HARD dims passing 3/3 reproduction) |
| `--max-runs N` | Ceiling on dims×axes×samples×cells (warn+confirm past 200) |

**Output:** Creates `autoresearch/regression-{date}-{slug}/` with regression-results.tsv, stability-report.md, dimensions/<dim>.md, baseline/, evals-summary.md, handoff.json.

> **data-migration is hard-guarded:** opt-in, and refuses any DB URL that isn't ephemeral/allowlisted (`*test*`, `*ci*`, container). Migrations are forward-only by default.

---

## Guard — Prevent Regressions

When optimizing a metric, the loop might break existing behavior. **Guard** is an optional safety net.

```
/autoresearch
Goal: Reduce API response time to under 100ms
Verify: npm run bench:api | grep "p95"
Guard: npm test
```

- **Verify** = "Did the metric improve?" (the goal)
- **Guard** = "Did anything else break?" (the safety net)

If the metric improves but the guard fails, the agent reworks the optimization (up to 2 attempts). Guard/test files are never modified.

> **Credit:** Guard was originally contributed upstream by [@pronskiy](https://github.com/pronskiy) (JetBrains) in [uditgoenka/autoresearch#7](https://github.com/uditgoenka/autoresearch/pull/7).

---

## Results Tracking

Every iteration is logged in TSV format:

```tsv
iteration  commit   metric  delta   status    description
0          a1b2c3d  85.2    0.0     baseline  initial state
1          b2c3d4e  87.1    +1.9    keep      add tests for auth edge cases
2          -        86.5    -0.6    discard   refactor test helpers (broke 2 tests)
3          c3d4e5f  88.3    +1.2    keep      add error handling tests
```

Run `/autoresearch:evals` at any time to analyze trends across any TSV file. Adaptive checkpoints fire at `floor(max_iterations/3)` intervals. Cross-session insights are distilled into `autoresearch/LEARNINGS.md` and module-level `autoresearch/sim/<module>.json`.

---

## Crash Recovery

| Failure | Response |
|---------|----------|
| Syntax error | Fix immediately, don't count as iteration |
| Runtime error | Attempt fix (max 3 tries), then move on |
| Resource exhaustion | Revert, try smaller variant |
| Infinite loop / hang | Kill after timeout, revert |
| External dependency | Skip, log, try different approach |

---

## Repository Structure

```
autoresearch/
├── README.md                                      ← English documentation
├── README.zh-CN.md                                ← 简体中文文档 (Simplified Chinese)
├── COMPARISON.md                                  ← Karpathy's vs Autoresearch
├── guide/                                         ← Guides — one per command + advanced patterns
├── scripts/
│   ├── install.sh                                 ← Guided installer (Claude Code + OpenCode + Codex + pi + Muse + Devin + DSH)
│   ├── transform.sh                               ← Syncs .claude/ → claude-plugin/ + antigravity-plugin/ + devin-plugin/ + dsh-plugin/ + .opencode/ + .agents/ + .muse/ + pi-extension/ + plugins/
│   ├── orchestrate.sh                             ← Deterministic orchestrator router & safety screen
│   ├── swarm-ctl.mjs                              ← Deterministic Tri-Mode Swarm state & board controller (locked JSONL + --scope-hash dedup + STALE_BASE/budget/scope)
│   ├── rsi-gate.mjs                               ← Immutable RSI/CRSI control plane, SHA256/dual-domain lock, seen-hashes dedup, worktree-prep/clean, SIM & Promotion Brief
│   ├── assert-eval.mjs                            ← Standalone stdin-only, ReDoS-safe assertion runner (exit-0 Diagnostics JSON)
│   ├── eval-tsv.mjs                               ← Deterministic TSV analyzer & cross-run comparator
│   ├── blind-judge.mjs                            ← Deterministic label randomizer & vote tally for reason
│   ├── fork-select.mjs                            ← Fork-and-Flush selector & 1.5σ multi-seed confirmer
│   ├── learnings.mjs                              ← Self-metabolizing LEARNINGS.md recall ([CORRECTION], [L-xxx], CJK BM25, --resolve-origin, supersede, consolidate)
│   ├── antigravity-workflows/                     ← Parallel run_workflow scripts (fork-and-flush.py, multi-seed-confirm.py, rsi-critic.py)
│   ├── score-debug-fix.sh / score-regression.sh   ← Deterministic scoring helpers
│   ├── release.sh / release.md                    ← Release automation & checklist
├── antigravity-plugin/                            ← Native Google Antigravity plugin (skill + hooks + workflows)
│   ├── plugin.json
│   ├── hooks.json
│   ├── hooks/                                     ← dangerous-cmd-block, privacy-block, eval-guard, iteration-context
│   └── skills/autoresearch/                       ← 15 command protocols + references + scripts + workflows
├── claude-plugin/                                 ← Packaged Claude Code plugin mirror (Agent Teams + linked-worktree hooks)
├── devin-plugin/                                  ← Native Devin CLI / Desktop plugin (skill + PreToolUse/UserPromptSubmit hooks)
├── dsh-plugin/                                    ← Native DeepSeek Harness plugin (0-LLM-tool dsh-autoresearch-guard Cordis plugin + skill)
├── .claude/
│   ├── hooks/autoresearch/                        ← Claude Code native guardrails
│   ├── skills/autoresearch/
│   │   ├── SKILL.md                               ← Thin routing & orchestrator table
│   │   └── references/                            ← 11 focused reference protocols
│   │       ├── algorithm-experiment-protocol.md   ← Split isolation, 1.5σ multi-seed confirm, fairness
│   │       ├── behavior-preserving-optimization.md
│   │       ├── fork-and-flush.md
│   │       ├── knowledge-loop.md                  ← LEARNINGS.md + SIM + Wiki/Memory recall & distillation
│   │       ├── orchestrator-routing.md
│   │       ├── predict-personas.md
│   │       ├── product-optimization-zh.md         ← Chinese grounding, bilingual output, RICE matrix
│   │       ├── reason-judge-protocol.md
│   │       ├── rsi-critic-protocol.md             ← 4-Gate audit, Diagnostics JSON, 7-Point Critic
│   │       ├── security-checklist.md
│   │       └── swarm-protocol.md                  ← Tri-Mode Default-ON Swarm & 3-host adapter protocol
│   └── commands/
│       ├── autoresearch.md                        ← Core loop + orchestrator
│       └── autoresearch/                          ← 14 subcommand files
│           ├── rsi.md
│           ├── plan.md
│           ├── debug.md
│           ├── fix.md
│           ├── security.md
│           ├── ship.md
│           ├── scenario.md
│           ├── predict.md
│           ├── learn.md
│           ├── reason.md
│           ├── improve.md
│           ├── probe.md
│           ├── evals.md
│           └── regression.md
├── .opencode/                                     ← OpenCode port (15 commands + skill)
├── .agents/                                       ← Codex / Agent Skills port
├── .muse/                                         ← Muse port
├── pi-extension/                                  ← pi extension + 15 prompt templates + event hooks
├── plugins/autoresearch/                          ← Codex plugin metadata & skill bundle
├── tests/                                         ← Test suites (orchestrator, rsi, swarm-ctl, learnings, assert-eval, antigravity, claude-swarm, dsh, devin, hooks, maintenance, regression)
└── LICENSE
```

---

## FAQ

**Q: How does this fork differ from `uditgoenka/autoresearch`?**
A: `main` on `Minokun/autoresearch-swarm` adds the Default-ON **Tri-Mode Swarm Engine** (`references/swarm-protocol.md`, `scripts/swarm-ctl.mjs`), `/autoresearch:rsi` (4-Gate readiness audit, SHA256 verifier/holdout lock, paired sealed holdout comparison, SIM/CRSI memory, 7-point Anti-Goodhart Critic, and Promotion Brief), native plugins and runtime guardrails for **Google Antigravity** (`antigravity-plugin/`), **DeepSeek Harness** (`dsh-plugin/`), **OpenAI Codex** (`plugins/autoresearch/`), and **Devin** (`devin-plugin/`) alongside linked-worktree **Claude Code Agent Teams** (full 5-host `eval-guard` parity), deterministic CLI helpers (`swarm-ctl.mjs`, `rsi-gate.mjs`, `assert-eval.mjs`, `eval-tsv.mjs`, `blind-judge.mjs`, `fork-select.mjs`, `learnings.mjs` with `[CORRECTION]` & BM25 metabolism), `Confirm-Seeds:` multi-seed confirmation, and Chinese product optimization (`product-optimization-zh.md`). The untouched upstream reference is mirrored on `upstream-master`.

**Q: How do I sync updates from upstream if I clone this repo?**
A: `main` is the maintained default branch. `upstream-master` mirrors `uditgoenka/autoresearch` `master` for easy diffing (`git diff upstream-master..main`) or cherry-picking upstream fixes.

**Q: Does this work with Google Antigravity?**
A: Yes. Symlink `antigravity-plugin/` to `~/.gemini/config/plugins/autoresearch` and verify with `agy plugin list`. You get the full 15-command skill, runtime `eval-guard` / `privacy-block` / `dangerous-cmd-block` / `iteration-context` hooks, and parallel `run_workflow` templates for Fork-and-Flush, multi-seed confirmation, and independent RSI Critic audits.

**Q: When should I use `/autoresearch:rsi` vs `/autoresearch`?**
A: Use `/autoresearch` for quick metric loops or general plain-language goal orchestration. Use `/autoresearch:rsi` when improving critical modules, ML/retrieval heuristics, or prompt pipelines where you need an immutable verifier/holdout lock, `Confirm:` / `Confirm-Seeds:` anti-overfitting checks, structured root-cause memory across sessions (SIM/CRSI), an independent Anti-Goodhart Critic, and a human-reviewed Promotion Brief.

**Q: I don't know what metric to use.**
A: Run `/autoresearch:plan` — it analyzes your codebase, suggests metrics, and dry-runs the verify command before you launch.

**Q: How do bounded defaults work?**
A: Every looping command ships with a sensible default (e.g., `/autoresearch` defaults to 25 iterations, `/autoresearch:rsi` defaults to 20). Override inline: `Iterations: 50` for more, `Iterations: unlimited` for unbounded behavior.

**Q: How does `/autoresearch:evals` work?**
A: Point it at any `*-results.tsv` file from a previous run. It runs `scripts/eval-tsv.mjs` to report trends, plateau detection, cross-run diffs, and recommendations. Use `--evals-interval N` during a live run to get checkpoint reports without interrupting the loop.

**Q: Does this work with DeepSeek Harness (DSH), Devin, OpenCode, Codex, pi, and Muse?**
A: Yes. Run `./scripts/install.sh --dsh --global`, `--devin --global`, `--opencode --global`, `--codex --global`, `--pi --global`, or `--muse --global` (or install via `pi install git:github.com/Minokun/autoresearch-swarm`). All 15 commands are synced across every distribution.

**Q: How do I stop the loop?**
A: `Ctrl+C` or add `Iterations: N` to your inline config. Experiments commit before or on verified keep, and failures auto-revert cleanly.

**Q: What is `handoff.json`?**
A: A structured file emitted by `plan`, `probe`, `reason`, `improve`, `rsi`, and other commands that carries Goal/Scope/Metric/Verify config for downstream commands. When you `--chain plan,autoresearch`, the chain reads `handoff.json` automatically.

---

## Contributing

Contributions welcome! Please target the `main` branch when opening PRs on `Minokun/autoresearch-swarm`. See [CONTRIBUTING.md](CONTRIBUTING.md) for general guidelines.

If you edit skills, commands, references, or scripts under `.claude/`, run `./scripts/transform.sh` and the test suite (`tests/test-orchestrator.sh`, `tests/test-rsi.sh`, `tests/test-antigravity.sh`) so all distributions stay in sync.

---

## License

MIT — see [LICENSE](LICENSE).

---

## Credits

- **[Andrej Karpathy](https://github.com/karpathy)** — for [autoresearch](https://github.com/karpathy/autoresearch)
- **[Udit Goenka](https://udit.co)** — creator of upstream [uditgoenka/autoresearch](https://github.com/uditgoenka/autoresearch), which this fork builds upon
- **Cai, Ziakas, Kontonis, Pearce, Sen, Krishnamurthy, Garg, Papailiopoulos** — for [Fork-and-Flush](https://arxiv.org/abs/2610.07447)
- **Zhang, Ji, Sun, Li, et al.** — for [Stateless Language Agents](https://arxiv.org/abs/2610.07625) (the Advisor behind guided branches)
- **[Anthropic](https://anthropic.com)** — for [Claude Code](https://docs.anthropic.com/en/docs/claude-code) and the skills system
- **[Google DeepMind](https://deepmind.google)** — for Antigravity plugins, hooks, and workflow orchestration
- **[OpenCode](https://opencode.ai)** · **[OpenAI Codex](https://developers.openai.com/codex)** · **[pi](https://github.com/earendil-works/pi-coding-agent)** · **Muse**

<div align="center">

*Maintained on [`Minokun/autoresearch-swarm`](https://github.com/Minokun/autoresearch-swarm) (`main`) · Upstream reference tracked on `upstream-master`*

</div>
