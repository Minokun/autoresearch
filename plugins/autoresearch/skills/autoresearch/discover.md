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

## Phase 1: Empirical Error, Oracle Audit & Bottleneck Slicing (`Gate -0.5` & StatefulDiscovery Ledger)

Inside `<run_dir>`, initialize `discovery-state.json` (externalized investigation ledger: `oracle_audit`, `verified_facts`, `open_hypotheses`, `falsified_dead_ends`, `frontier_axes`, `oracle_headroom`, `dumb_baseline`, `shell_break_candidates`).

1. Inspect codebase, recent runs (`autoresearch/LEARNINGS.md`, `autoresearch/sim/*.json`, `autoresearch/playbook.md`, `autoresearch/holdout-ledger.json`), and evaluation harnesses **read-only**.
2. **Baseline & Oracle Pre-Audit (`Gate -0.5`)**: Never presume existing repo data, labels, or fast evaluators are clean. Verify upstream data integrity (`domain-anti-goodhart.md` Section 0) AND check whether offline cached proxy evaluators sit downstream of planned code edits (`PROXY_LIVE_DECOUPLED`). Record findings in `discovery-state.json.oracle_audit`; fix critical baseline/oracle defects before trusting marginal improvements.
3. Screen any diagnostic/eval command via `bash <skill_dir>/scripts/orchestrate.sh screen-cmd "<cmd>"` before execution.
4. Run or write a **read-only diagnostic slicer** on the development/search split (NEVER touch sealed holdouts!) that decomposes failures/drags across concrete measurable attributes (if the domain is Quant/Portfolio/Trading or CV/Detection/ML, also check `references/domain-anti-goodhart.md` during baseline/probe audit):
   - **Vision / ML**: luminance/contrast quantiles, target scale/area ratio, class/OOV breakdown, domain/environment split, ROI clip vs oversized box rate.
   - **Quant / Trading**: year/month/regime PnL, portfolio deployment gaps (actual vs target weight), trigger frequency, slippage sensitivity, top-K trade concentration.
   - **Systems / Perf**: p50/p95/p99 breakdown by stage, lock contention, I/O vs CPU share, cache miss rates.
5. Record every measured slice into `discovery-state.json` under `verified_facts` with exact numbers and source commands. **Zero unmeasured causal guesses allowed.**

## Phase 2: Scope Oracle Headroom, Shell-Break Escalation & Dumb Structural Baseline (TS-RSI Control)

Before proposing any optimization loop inside a candidate `Scope`:
1. **Oracle Headroom Check**: Compute or bound the theoretical maximum achievable on the primary metric if the candidate module behaved optimally given frozen upstream inputs (e.g., upper bound of frozen proposals `Oracle@0.75`, or 100%-deployed target sleeve without new signals).
   - If headroom over baseline is below the target break-even threshold (or violates user pain-point floors, or `LEARNINGS.md` already falsified in-shell tweaks), mark that `Scope` as **`SCOPE_EXHAUSTED`** in `discovery-state.json`, populate **`shell_break_candidates[]`** (explicitly naming which inherited soft-shell constraints — cadence, sleeve/module topology, modeling family, asset/data/tool boundary — must be lifted to reach the user's goal), and **escalate to greenfield / upstream paradigms** instead of wasting another RSI budget inside the exhausted shell.
2. **Minimal Non-LLM Structural Baseline ("Dumb Control")**: Benchmark the simplest 1-rule/1-feature structural control (e.g., equal-weight / simple 2-choice period / single clean threshold) so subsequent LLM-proposed pipelines must beat a rigorous non-LLM baseline rather than rediscovering trivial structure.

## Phase 3: Unshackled External Knowledge Injection (`WebSearch` + Local Wiki/Memory)

Unless `--no-search` is passed, break closed-world LLM priors by running targeted external & internal retrieval:
1. **External Search Breadth Floor**: When `LEARNINGS.md` already contains prior `[DEAD_END]`s or Phase 2 marks `SCOPE_EXHAUSTED`, run `>= 4` targeted **non-incumbent** external queries across arXiv/benchmarks, open-source implementations, cross-domain strategies, and configured local knowledge vaults (`wiki_context` / `memory_recall` / `autoresearch/playbook.md`) — explicitly avoiding recycled incumbent keywords.
2. **Two-Lane Ground-to-Codebase Check**: Map every externally sourced idea into one of two lanes before entering the candidate pool:
   - **`in_shell_probe`**: Incremental changes fitting existing codebase boundaries — specify target file(s), any new data/compute, and the cheapest (`< 2 min`) local falsification probe.
   - **`greenfield_staged`**: Paradigm shifts requiring new data sources, a different frequency/cadence, ML/model replacement, or a standalone sub-engine — specify **True Hard Constraints**, target architecture, and minimum viable Stage `G0` data/PoC falsification test. **NEVER discard a genuine higher-ceiling paradigm solely because it does not map cleanly into existing repo files or caches.**
   Discard only ungrounded hand-waving that has neither an `in_shell_probe` nor a testable `G0` PoC.
3. **Tool-Agnostic Evidence Tiering (`[snippet-only]` Guard)**: Require exact `file:line`, quote, or raw command output for primary-source claims (`repo`, `wiki_read`, or full primary text where host tools support it). External `WebSearch` claims backed only by search snippets without primary verification MUST be tagged `[snippet-only]`, **NEVER promoted into `discovery-state.json` `verified_facts`**, and any conflicting numbers or missing primary data MUST be routed to `## Unresolved` (leaving Phase 5 empirical `Axis Ω` probes and `discovery-state.json` schema untouched).

## Phase 4: Orthogonal Structural Axis Decomposition, `Axis Ω` & Counter-Prior Hypotheses

1. Partition the research space into **3–4 genuinely orthogonal structural axes** (never lump all ideas into one monolithic script):
   - Axis A: Upstream Data / Signals / Features
   - Axis B: Core Model / Representation / Alpha / Detector Architecture
   - Axis C: Decision / Sizing / Portfolio / Routing Policy
   - Axis D: Post-Processing / Calibration / Execution Timing
   - **Axis Ω (`greenfield_paradigm` — Mandatory)**: Starting from a blank sheet with ONLY **True Hard Constraints** and the user's ultimate goal (ignoring legacy soft-shell assumptions), formulate at least **1–2 greenfield architectures** (e.g., standalone sub-engine decoupled from incumbent cadence, cross-asset/hedged/risk-parity/ML replacement, or upstream architecture swap).
2. **Standalone Sub-Engine Evaluation Rule**: When a new signal/dataset shows statistically significant standalone efficacy (e.g., event study `t > 2.5` or isolated OOD gain), NEVER reject it solely because bolting it onto an incompatible incumbent cadence/weight shell dilutes it — test it as an independent **standalone sub-engine or replacement track** first.
3. **Anti-Pre-Baking Rule**: Do NOT pre-wire 10+ boolean parameter switches into code before probing. Define clean, minimal extension hooks only for directions selected after Phase 5.
4. **Counter-Prior Requirement (TS-RSI Dual-Prior Break)**: Generate at least **1 explicit counter-prior hypothesis** that flips 2+ conventional defaults simultaneously (e.g., changing both feature normalization and horizon/scale, or replacing frozen post-hoc filtering with native-resolution open-vocab proposals).

## Phase 5: Contrastive `Propose–Probe–Compose` (Harness²) & Sign-Off

1. **Cheap Contrastive Probes (Concurrent on Independent Axes)**: For top candidate hypotheses across orthogonal axes (including `Axis Ω`), run lightweight probes (seconds to a few minutes; trigger counts, intermediate distribution shift, small-slice ablation, or standalone sub-engine PoC — no full training or holdout needed). Unless `--serial`/`--no-swarm` or a shared GPU/DB constraint applies, run 2+ read-only independent probes concurrently (`invoke_subagent` / Swarm Mode C) rather than wasting serial turns.
   - Immediately mark 0-trigger, premise-falsified, or dominated ideas as `falsified_dead_ends` in `discovery-state.json` with measured evidence.
2. **Compose & Rank**: Synthesize surviving non-conflicting mechanisms into 2–4 concrete **Research Tracks** (`Quick RSI Track` vs `Staged Heavy Track` per `references/staged-research-protocol.md`), each specifying:
   - Target bottleneck & expected headroom
   - Exact `Scope`, `Metric`, `Guard-Metric` (locking user pain points explicitly!), and `Holdout` isolation
   - Dumb structural baseline to beat, concrete falsification threshold, and **`min_practical_effect` (MPES)** (minimum net gain required to justify added data/maintenance complexity)
   - **Pre-Debate / Pre-Implementation MPES Stop Gate**: if the best surviving candidate fails pre-registered `min_practical_effect` (or exhibits extreme baseline collinearity e.g. `> 0.98` for a sub-MPES delta), tag it `BELOW_MPES` in `discovery-report.md` and `handoff.json`, set default recommendation to `STOP_BELOW_MPES` (archive learnings rather than advancing to `reason` or shadow implementation), and require explicit user opt-in before proceeding.
   - **Probe-to-Prod Gap Checklist (`probe_to_prod_gaps`)**: list every production/live constraint omitted or approximated by lightweight probes (e.g., integer lots/fees, cross-sleeve overlap, closed-loop re-triggering, real GPU latency/VRAM, OOD split coverage) and map how `Verify` / `Confirm` / `Guard-Metric` in RSI will enforce it.
   - **Metric Self-Consistency Check**: cross-check each Track's proposed `Metric` and `Guard-Metric` against Phase 1 `verified_facts`; if Phase 1 proved systematic bias in a benchmark/proxy (e.g., loose pre-annotation GT boxes or `PROXY_LIVE_DECOUPLED`), forbid making that biased metric the sole primary `Metric` without pairing a corrected metric or live/real-engine verification gate.
3. **Mandatory Disk Persistence**: Write `<run_dir>/discovery-report.md` (with measured attribution tables, `oracle_audit`, `shell_break_candidates`, `verified_facts`, `probe_to_prod_gaps`, and an explicit `## Unresolved` section isolating any conflicting sources or missing primary data without guessing bridges) and `<run_dir>/handoff.json`:
   - `version`: `"2.1.0"`, `source`: `"discover"`, `status`: `"COMPLETE"`, `charter_path`: `"<run_dir>/research-charter.md"` (if compiled or inherited), `shell_break_candidates`: `[...]` (when `SCOPE_EXHAUSTED` or greenfield tracks exist),
   - `findings`: surviving research tracks with `track_type` (`"quick_rsi" | "staged_research"`), `axis`, `oracle_headroom`, `dumb_baseline`, `min_practical_effect`, `probe_to_prod_gaps` (non-empty list of `{gap, impact, guard_plan}` or `["none"]` if full-fidelity), and `experiment_seed: { measurable, goal, scope, metric, direction, guard_metric, verify, confirm, holdout, recommended_route }`,
   - `recommended_executor`: `"rsi"` or `"staged-research"`, plus `user_approved_launch` (initially `false`, set `true` once the user selects a launch track below).
4. Optional epistemic audit: when findings make strong causal attribution claims, validate `<run_dir>/discovery-report.md` against the 9-point/10-point Critic (`attribution_evidence_verified`, `structural_baseline_checked`) before locking heavy compute.
5. **Pre-Exit Artifact Gate & Sign-Off**: Before presenting `request_user_input` (or `--chain` auto-advance), verify on disk that `<run_dir>/discovery-state.json`, `<run_dir>/discovery-report.md`, and `<run_dir>/handoff.json` all exist and are non-empty. If the top surviving candidate is tagged `BELOW_MPES`, default the sign-off options to `STOP_BELOW_MPES` (archive learnings without launching `reason`/implementation) and require explicit user opt-in before launching downstream stages. Then present a concise discovery summary + ranked tracks via `request_user_input` (keep 2–4 concise option labels, details in description) so the user selects which track(s) to launch (`--chain <targets>` auto-advances when explicitly requested). When the user picks a track, update `handoff.json` with `user_approved_launch: true` and `selected_track`.
6. **Human-Gated Memory Closeout (`LEARNINGS.md` + `playbook.md`)**: At closeout, propose at most `<= 2` concise `autoresearch/LEARNINGS.md` entries (including falsified `[DEAD_END]`s) and at most `<= 2` `autoresearch/playbook.md` entries (`PROBE` / `BASELINE` / `SEARCH` / `TRAP`). Confirm via `request_user_input` (unless `--persist-memory` was passed), then persist approved entries with `node <skill_dir>/scripts/learnings.mjs append autoresearch/LEARNINGS.md --type <VALIDATED|DEAD_END|DECISION|CORRECTION> --source <run_dir> --summary "<text>" [--scope "<glob>"] --resolve-origin` and `node <skill_dir>/scripts/learnings.mjs playbook autoresearch/playbook.md --category <PROBE|BASELINE|SEARCH|TRAP> --source <run_dir> --summary "<text>" [--scope "<glob>"] [--pin] [--prune] --resolve-origin`.
