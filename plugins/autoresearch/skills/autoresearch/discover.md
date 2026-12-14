---
name: autoresearch:discover
description: "Empirical boundary-breaking discovery engine for algorithms, quant, ML, and complex engineering systems: slice failures, measure Scope Oracle headroom + dumb structural baseline, inject external papers/OSS/Wiki, decompose orthogonal axes, and run contrastive Propose-Probe-Compose before RSI or Staged Research"
argument-hint: "[Goal: <text>] [Scope: <glob>] [Domain: <quant|cv|ml|systems|general>] [--depth shallow|standard|deep] [--no-search] [--no-charter] [--chain <targets>|--rsi|--plan]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY — read this protocol and (if `autoresearch/playbook.md` exists in the repo) read it before probing.

All `scripts/...` and `references/...` paths resolve relative to the `autoresearch` skill directory (`<skill_dir>`).

## Purpose (Why `discover` != `improve`)

- `$autoresearch improve` is for **product/SaaS** discovery (`ICP`, `Competitor`, `Market`, `UX`, `Revenue` PRDs).
- `$autoresearch discover` is for **algorithms, quant strategies, ML/CV, and engineering systems** where micro-tuning inside pre-baked toggles plateaus quickly and true gains require finding real defects, checking theoretical headroom, breaking LLM priors via external research, and running cheap contrastive probes before committing heavy compute.

## Phase 0: Expert Research Charter Compilation (`references/research-charter-protocol.md`)

Create `autoresearch/discover-{YYMMDD}-{HHMM}/` before starting (**IMPORTANT**: "read-only" applies strictly to repository source code and sealed holdouts — NEVER skip writing `<run_dir>` artifacts `research-charter.md`, `discovery-state.json`, `discovery-report.md`, and `handoff.json`):
- Check upstream `handoff.json` for an already-approved `charter_path` (`research-charter.md`). If present, read and anchor Phases 1–5 to it.
- Otherwise, if `--no-charter` is NOT set and the user prompt is brief/casual/underspecified (lacking explicit baseline, `[DEAD_END]` blacklist, pain-point guardrails, and orthogonal axes), load `references/research-charter-protocol.md`, inspect codebase/history/knowledge vaults read-only, compile the 6-block domain-expert Research Charter (with plain-language glosses), align once with `request_user_input`, and save to `<run_dir>/research-charter.md` before Phase 1.

## Phase 1: Empirical Error & Bottleneck Slicing (StatefulDiscovery Ledger)

Inside `<run_dir>`, initialize `discovery-state.json` (externalized investigation ledger: `verified_facts`, `open_hypotheses`, `falsified_dead_ends`, `frontier_axes`, `oracle_headroom`, `dumb_baseline`).

1. Inspect codebase, recent runs (`autoresearch/LEARNINGS.md`, `autoresearch/sim/*.json`, `autoresearch/playbook.md`), and evaluation harnesses **read-only**.
2. Screen any diagnostic/eval command via `bash <skill_dir>/scripts/orchestrate.sh screen-cmd "<cmd>"` before execution.
3. Run or write a **read-only diagnostic slicer** on the development/search split (NEVER touch sealed holdouts!) that decomposes failures/drags across concrete measurable attributes (if the domain is Quant/Portfolio/Trading or CV/Detection/ML, also check `references/domain-anti-goodhart.md` during baseline/probe audit):
   - **Vision / ML**: luminance/contrast quantiles, target scale/area ratio, class/OOV breakdown, domain/environment split, ROI clip vs oversized box rate.
   - **Quant / Trading**: year/month/regime PnL, portfolio deployment gaps (actual vs target weight), trigger frequency, slippage sensitivity, top-K trade concentration.
   - **Systems / Perf**: p50/p95/p99 breakdown by stage, lock contention, I/O vs CPU share, cache miss rates.
4. Record every measured slice into `discovery-state.json` under `verified_facts` with exact numbers and source commands. **Zero unmeasured causal guesses allowed.**

## Phase 2: Scope Oracle Headroom & Dumb Structural Baseline (TS-RSI Control)

Before proposing any optimization loop inside a candidate `Scope`:
1. **Oracle Headroom Check**: Compute or bound the theoretical maximum achievable on the primary metric if the candidate module behaved optimally given frozen upstream inputs (e.g., upper bound of frozen proposals `Oracle@0.75`, or 100%-deployed target sleeve without new signals).
   - If headroom over baseline is below the target break-even threshold (or violates user pain-point floors), mark that `Scope` as **`SCOPE_EXHAUSTED`** in `discovery-state.json` and **escalate upstream** (data, features, model architecture, or execution boundary) instead of wasting an RSI budget.
2. **Minimal Non-LLM Structural Baseline ("Dumb Control")**: Benchmark the simplest 1-rule/1-feature structural control (e.g., equal-weight / simple 2-choice period / single clean threshold) so subsequent LLM-proposed pipelines must beat a rigorous non-LLM baseline rather than rediscovering trivial structure.

## Phase 3: Mandatory External Knowledge Injection (`WebSearch` + Local Wiki/Memory)

Unless `--no-search` is passed, break closed-world LLM priors by running targeted external & internal retrieval:
1. Search recent papers (arXiv, benchmarks, SOTA heuristics), open-source implementations, and any configured local knowledge vaults (`wiki_context` / `memory_recall` / `autoresearch/playbook.md` / `autoresearch/LEARNINGS.md`) specifically targeting the bottleneck axes uncovered in Phase 1.
2. **Ground-to-Codebase Check**: Every externally sourced idea MUST be mapped before entering the candidate pool:
   - Which architectural layer/file changes? (`data_input`, `representation_model`, `decision_allocation`, or `postprocess_execution`)
   - What new data, labels, or GPU/compute does it require (if any)?
   - What is the **cheapest (< 2 min) falsification probe** to test its premise locally?
   Discard purely hand-wavy ideas that cannot be grounded or falsified.

## Phase 4: Orthogonal Structural Axis Decomposition & Counter-Prior Hypotheses

1. Partition the research space into **3–4 orthogonal structural axes** (never lump all ideas into one monolithic script):
   - Axis A: Upstream Data / Signals / Features
   - Axis B: Core Model / Representation / Alpha / Detector Architecture
   - Axis C: Decision / Sizing / Portfolio / Routing Policy
   - Axis D: Post-Processing / Calibration / Execution Timing
2. **Anti-Pre-Baking Rule**: Do NOT pre-wire 10+ boolean parameter switches into code before probing. Define clean, minimal extension hooks only for directions selected after Phase 5.
3. **Counter-Prior Requirement (TS-RSI Dual-Prior Break)**: Generate at least **1 explicit counter-prior hypothesis** that flips 2+ conventional defaults simultaneously (e.g., changing both feature normalization and horizon/scale, or replacing frozen post-hoc filtering with native-resolution open-vocab proposals).

## Phase 5: Contrastive `Propose–Probe–Compose` (Harness²) & Sign-Off

1. **Cheap Contrastive Probes**: For top candidate hypotheses across orthogonal axes, run lightweight probes (seconds to a few minutes; trigger counts, intermediate distribution shift, small-slice ablation — no full training or holdout needed).
   - Immediately mark 0-trigger, premise-falsified, or dominated ideas as `falsified_dead_ends` in `discovery-state.json` with measured evidence.
2. **Compose & Rank**: Synthesize surviving non-conflicting mechanisms into 2–4 concrete **Research Tracks** (`Quick RSI Track` vs `Staged Heavy Track` per `references/staged-research-protocol.md`), each specifying:
   - Target bottleneck & expected headroom
   - Exact `Scope`, `Metric`, `Guard-Metric` (locking user pain points explicitly!), and `Holdout` isolation
   - Dumb structural baseline to beat & concrete falsification threshold
   - **Probe-to-Prod Gap Checklist (`probe_to_prod_gaps`)**: list every production/live constraint omitted or approximated by lightweight probes (e.g., integer lots/fees, cross-sleeve overlap, closed-loop re-triggering, real GPU latency/VRAM, OOD split coverage) and map how `Verify` / `Confirm` / `Guard-Metric` in RSI will enforce it.
   - **Metric Self-Consistency Check**: cross-check each Track's proposed `Metric` and `Guard-Metric` against Phase 1 `verified_facts`; if Phase 1 proved systematic bias in a benchmark/proxy (e.g., loose pre-annotation GT boxes), forbid making that biased metric the sole primary `Metric` without pairing a corrected metric or explicit anti-gaming `Guard-Metric` floor.
3. **Mandatory Disk Persistence**: Write `<run_dir>/discovery-report.md` (with measured attribution tables, `verified_facts`, and `probe_to_prod_gaps`) and `<run_dir>/handoff.json`:
   - `version`: `"2.1.0"`, `source`: `"discover"`, `status`: `"COMPLETE"`, `charter_path`: `"<run_dir>/research-charter.md"` (if compiled or inherited),
   - `findings`: surviving research tracks with `track_type` (`"quick_rsi" | "staged_research"`), `axis`, `oracle_headroom`, `dumb_baseline`, `probe_to_prod_gaps` (non-empty list of `{gap, impact, guard_plan}` or `["none"]` if full-fidelity), and `experiment_seed: { measurable, goal, scope, metric, direction, guard_metric, verify, confirm, holdout, recommended_route }`,
   - `recommended_executor`: `"rsi"` or `"staged-research"`, plus `user_approved_launch` (initially `false`, set `true` once the user selects a launch track below).
4. Optional epistemic audit: when findings make strong causal attribution claims, validate `<run_dir>/discovery-report.md` against the 9-point/10-point Critic (`attribution_evidence_verified`, `structural_baseline_checked`) before locking heavy compute.
5. **Pre-Exit Artifact Gate & Sign-Off**: Before presenting `request_user_input` (or `--chain` auto-advance), verify on disk that `<run_dir>/discovery-state.json`, `<run_dir>/discovery-report.md`, and `<run_dir>/handoff.json` all exist and are non-empty. Then present a concise discovery summary + ranked tracks via `request_user_input` (keep 2–4 concise option labels, details in description) so the user selects which track(s) to launch (`--chain <targets>` auto-advances when explicitly requested). When the user picks a track, update `handoff.json` with `user_approved_launch: true` and `selected_track`.
6. **Human-Gated Memory Closeout (`LEARNINGS.md` + `playbook.md`)**: At closeout, propose at most `<= 2` concise `autoresearch/LEARNINGS.md` entries (including falsified `[DEAD_END]`s) and at most `<= 2` `autoresearch/playbook.md` entries (`PROBE` / `BASELINE` / `SEARCH` / `TRAP`). Confirm via `request_user_input` (unless `--persist-memory` was passed), then persist approved entries with `node <skill_dir>/scripts/learnings.mjs append autoresearch/LEARNINGS.md --type <VALIDATED|DEAD_END|DECISION|CORRECTION> --source <run_dir> --summary "<text>" [--scope "<glob>"] --resolve-origin` and `node <skill_dir>/scripts/learnings.mjs playbook autoresearch/playbook.md --category <PROBE|BASELINE|SEARCH|TRAP> --source <run_dir> --summary "<text>" [--scope "<glob>"] [--pin] [--prune] --resolve-origin`.
