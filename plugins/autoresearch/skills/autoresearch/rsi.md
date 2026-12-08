---
name: autoresearch:rsi
description: "RSI (Recursive Self-Improvement) & CRSI (Continual RSI) module-improvement system: 4-Gate readiness audit, immutable verifier lock, Self-Improvement Memory (SIM), diagnostics-driven bounded loop, adversarial Critic audit, and human promotion brief"
argument-hint: "[Goal: <text>] [Scope: <glob>] [Metric: <text>] [Verify: <cmd>] [Confirm: <cmd>] [Guard: <cmd>] [Guard-Metric: <rule>] [Dataset: <label>] [Policy: <label>] [Carry-SIM: auto|none|<path>] [Iterations: N] [--no-swarm] [--swarm] [Swarm-Workers: N]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY — do not deliberate before reading this protocol, `references/rsi-critic-protocol.md`, and (unless `--no-swarm`/`--serial` is passed) `references/swarm-protocol.md`.

All `scripts/...`, `references/...`, and `workflows/...` paths below resolve relative to the `autoresearch` skill directory (`<skill_dir>`), never the caller's working directory.

## Parse Arguments

Extract from `$ARGUMENTS` (any missing required items are derived in Phases 0–1):
- `Goal:` — what module/capability to improve (or full `$ARGUMENTS` if unkeyed)
- `Module:` — short module identifier (optional; derived from `Scope:` if omitted)
- `Scope:` or `--scope` — editable file globs (white-list)
- `Metric:` — primary objective metric name
- `Direction:` — `higher_is_better` (default) or `lower_is_better`
- `Min-Delta:` — minimum gain required to beat incumbent on `Verify` (default `0`)
- `Verify:` — fast search-fold evaluation command (Diagnostics JSON or scalar number)
- `Confirm:` — confirmation command (supports `{seed}` placeholder with `--confirm-seeds`, or held-out dev slice; optional)
- `Confirm-Seeds:` — comma-separated seeds for built-in multi-seed `1.5σ` confirmation, e.g. `42,123,2026` (optional)
- `Confirm-Min-Delta:` — minimum gain required on `Confirm` (default `0`)
- `Guard:` — safety/test/contract command (optional)
- `Guard-Metric:` — quantitative guardrail bounds, e.g. `latency_ms <= 200; avg_boxes <= 15` (optional)
- `Protect:` — extra evaluator/fixture paths to SHA256-lock beyond commands (optional)
- `Holdout:` — holdout paths/patterns forbidden from reads/writes (optional)
- `Holdout-Cmd:` — optional one-shot sealed holdout command executed ONLY by `rsi-gate.mjs finalize` (never run inside the loop)
- `Dataset:` — evaluation dataset/split label for SIM provenance (optional, default `default`)
- `Policy:` — active model/policy label for SIM provenance (optional, default `unspecified`)
- `Carry-SIM:` — `auto` (default; inherits `autoresearch/sim/<module>.json` if present), `none` (cold start), or explicit path to a prior `sim-memory.json`
- `Timeout:` — per-command timeout in seconds (default `300`)
- `Iterations:` or `--iterations` — bounded iteration count (default `20`)
- `--allow-dirty` — allow starting on a dirty tracked tree (pre-existing edits are hashed and protected from rollback; default refuses dirty trees)
- `--no-fork`, `--fork-after N` (default `5`), `--early-stop-after N` (default `8`), `--post-fork-stop-after N` (default `3`), `Forks: K`, `Guided: R`, `--shared-resource`, `--persist-memory`
- `--no-swarm` / `--serial` — opt out of Swarm Mode and run the sequential Phase 2 RSI loop below
- `--swarm` — explicit backward-compatible alias for Mode A-RSI Swarm (`references/swarm-protocol.md`; already **ON by default** on Swarm-capable hosts)
- `Swarm-Workers: N` — number of parallel explorer workers when Swarm Mode is active (default `3`)

## Phase 0: 4-Gate RSI Readiness Audit

1. Read `references/rsi-critic-protocol.md`. Also read:
   - `references/algorithm-experiment-protocol.md` if the goal targets ML, clustering, ranking, retrieval, prompts, or heuristics;
   - `references/behavior-preserving-optimization.md` if the goal targets latency, throughput, memory, or runtime.
2. Inspect the target codebase and existing tests/evals to evaluate **Gate 0 (Upstream Input Sanity)** + **Gates 1–4**:
   - **Safe Auto-Discovery**: run `bash <skill_dir>/scripts/orchestrate.sh screen-cmd "<cmd>"` BEFORE probing/executing any auto-discovered repository test or benchmark command; check `baseline < 100%` headroom ONLY for pass-rate metrics (never reject 100%-passing test suites on latency, throughput, memory, or other behavior-preserving goals).
   - Gate 0 (Upstream Sanity): spot-check 10–20 real failure samples before looping to confirm the bottleneck actually lies inside `Scope` rather than broken upstream inputs/crops/labels or an ill-posed task definition.
   - Gate 1: Mechanical Verifiability
   - Gate 2: Split & Leakage Firewall (`search_dev` vs `confirm_dev` vs `sealed_holdout`; verify `sealed_holdout` sample size and `active_branch_coverage` in Phase 3/4 so the new algorithm branch actually triggers on holdout rather than silently falling back to baseline)
   - Gate 3: Multi-Metric Guardrails (`Guard` / `Guard-Metric` / trivial floor)
   - Gate 4: Cheap & Reversible Rollback (git-revertable, no irreversible side effects)
3. Assign **Autonomy Tier**: `L1_AUTO`, `L2_GATED`, or `L3_BLOCKED`.
4. **Hard Stop on `L3_BLOCKED`**: If Gate 1 or Gate 4 fails, STOP immediately. Never fabricate a proxy metric; report the exact missing prerequisites to unblock RSI.

## Phase 1: Verifier Scaffolding, Safety Screen & Immutable Lock

1. Derive or scaffold clean, read-only verifier scripts (preferring the Diagnostics JSON contract in `references/rsi-critic-protocol.md`: `{metric, guard_passed, guard_metrics, diagnostics}`) if the user only provided a natural-language goal. When wrapping regex, JSONPath, or numeric assertions, prefer `<skill_dir>/scripts/assert-eval.mjs` (`stdin`-only via pipe, `--config <rules.json>`, emits exit-0 Diagnostics JSON unless `--strict-exit` is passed for `Guard`). Never place evaluators inside `Scope`.
2. **Safety Screen**: run `bash <skill_dir>/scripts/orchestrate.sh screen-cmd "<cmd>"` on every derived `Verify`, `Confirm`, and `Guard` command. Refuse on `refuse`.
3. **Single Upfront Confirmation (`request_user_input`)**: check whether `autoresearch/sim/<module>.json` (or an overlapping-`Scope` persistent SIM) exists (or explicit `Carry-SIM:`), then present the proposed RSI config in one concise batch for confirmation:
   - Autonomy Tier (`L1_AUTO` / `L2_GATED`)
   - Editable `Scope:` whitelist globs
   - `Metric` + `Direction` + `Min-Delta`
   - `Verify:` / `Confirm:` / `Guard:` / `Guard-Metric:`
   - SHA256-locked `Protect:` files, `Holdout:` patterns, & optional one-shot `Holdout-Cmd:`
   - SIM / CRSI lineage (`Carry-SIM:` status + `Dataset:` + `Policy:` provenance)
   - `Iterations:` budget (default 20)
   - `Execution Topology`: `Mode A-RSI Swarm` (default, with `Swarm-Workers: N`), `Multi-Track Mode C Sharded` (for 2+ disjoint tracks), or `Auto-Serial` (`[swarm] auto-serial: <reason>`)
4. Create an isolated experiment branch (never run RSI directly on `main`/`master`):
   `git checkout -b rsi/<module>-{YYMMDD}-{HHMM}`
5. Initialize the immutable control plane (`run_dir = autoresearch/rsi-{YYMMDD}-{HHMM}`):
   ```bash
   node <skill_dir>/scripts/rsi-gate.mjs init \
     --run-dir <run_dir> \
     --goal "<goal>" --module "<module>" --tier "<L1_AUTO|L2_GATED>" \
     --scope "<glob1,glob2>" --metric "<metric>" --direction "<dir>" --min-delta "<d>" \
     --verify "<verify_cmd>" [--confirm "<confirm_cmd>"] \
     [--confirm-seeds "<42,123,2026>"] [--confirm-min-delta "<cd>"] \
     [--guard "<guard_cmd>"] [--guard-metric "<rules>"] \
     [--protect "<paths>"] [--holdout "<patterns>"] [--holdout-cmd "<cmd>"] [--allow-dirty] \
     [--no-fork | --fork-after "<N>"] [--early-stop-after "<N>"] [--post-fork-stop-after "<N>"] \
     [--dataset "<dataset>"] [--policy "<policy>"] [--carry-sim "<auto|none|path>"] \
     [--execution-mode "<swarm|auto-serial|user-serial|host-fallback|multi-track-sharded>"] [--serial-reason "<reason>"] \
     --timeout "<sec>" --iterations "<N>"
   ```
   (If verifier scripts were newly scaffolded, commit or `--protect` them before `init` so dual-domain locking pins their exact SHA256: `protected_hashes` pins repo-relative evaluator/fixture paths, while `external_tool_hashes` pins out-of-repo scripts/configs referenced by commands or `--protect`; `rsi-gate.mjs` verifies both domains on `evaluate`, `critic-packet`, and `finalize`. Note: `hooks/eval-guard.cjs` enforces at runtime that `read_file` on holdout paths is `deny`, `write_file`/`edit_file` on `rsi-manifest.json`/`rsi-results.tsv`/`sim-memory.json`/`swarm-state.json`/`swarm-board.jsonl`/verifiers/`autoresearch/sim/` is `deny`, and writes outside `Scope` trigger `ask`.)
6. Run Iteration 0 Baseline:
   ```bash
   node <skill_dir>/scripts/rsi-gate.mjs evaluate --manifest <run_dir>/rsi-manifest.json --baseline
   ```
   If baseline crashes or fails `Guard`, abort cleanly and report the broken baseline.

## Phase 2: Diagnostics-Driven Bounded RSI Loop

Before Iteration 1, recall prior lessons (`references/knowledge-loop.md`):
`node <skill_dir>/scripts/learnings.mjs query autoresearch/LEARNINGS.md --query "<goal>" --limit 5`

### Phase 2.0: Execution Mode Decision Gate (MANDATORY before Iteration 1)

**Never silently inject `--no-swarm` or `--serial`.** Evaluate in strict order (first match wins):

1. **Multi-Track / Multi-Milestone Goal (2+ independent tracks with disjoint scopes):**
   - Fan out independent tracks concurrently via **Mode C** (`swarm-ctl.mjs init --mode pipeline`, scheduling dependent waves in DAG order after shared setup).
   - Apply rules 2–5 independently inside each track (`--execution-mode multi-track-sharded` on per-track `rsi-gate.mjs init`).
2. **User Opt-Out (`--no-swarm` or `--serial` passed):**
   - Record `--execution-mode user-serial` in `rsi-gate.mjs init` and run **Phase 2B (Sequential RSI Loop)**.
3. **Host Lacks Native Swarm/Team Primitives:**
   - Record `--execution-mode host-fallback` and fall back gracefully to **Phase 2B**.
4. **Auto-Scale Guard (Automatic Serial Downgrade):**
   - Triggers ONLY when `Iterations <= 5`, OR (**single-file `Scope`** with no multi-file glob AND `Iterations <= 8` AND single `Verify < 60s`), OR trivial single-parameter sweep.
   - Print `[swarm] auto-serial: <reason>`, record `--execution-mode auto-serial --serial-reason "<reason>"` in `rsi-gate.mjs init`, and run **Phase 2B** (tip: if 3+ consecutive `discard` iterations occur in a small serial track, run a single lightweight zero-history `wildcard` / `fork-and-flush` branch to escape local parameter tuning).
5. **Default (Swarm-Capable Host — Mode A-RSI Swarm ON by Default):**
   - Record `--execution-mode swarm` in `rsi-gate.mjs init` and execute **Phase 2A** immediately (`--swarm` accepted as explicit alias; if `--dry-run`, print planned topology without spawning).
   - Reading this skill explicitly authorizes invoking Antigravity's native `swarm` tool (or Claude Code Agent Teams / DSH `dsh-agent-team`).

### Phase 2A: Mode A-RSI Swarm (Default on Swarm-Capable Hosts)

Follow **Mode A-RSI** in `references/swarm-protocol.md` (Phases 0, 1, 3, and 4 remain identical):
- After `rsi-gate.mjs init` and baseline evaluation, initialize `node <skill_dir>/scripts/swarm-ctl.mjs init --run-dir <run_dir> --mode experiment ...` and prepare per-worker worktrees via `node <skill_dir>/scripts/rsi-gate.mjs worktree-prep --manifest <run_dir>/rsi-manifest.json --name <worker_slug>`.
- Spawn `diagnostician`, `explorer-1..M` (`Swarm-Workers: N`), a `#debate`-excluded `wildcard` (`board --exclude-channel debate`), `live-critic` (`critique_cap = 1`), and optional `evaluator` (when `--shared-resource` is set). On Antigravity, use the native `swarm` tool (`workspace:"share"`, `swarm_monitor`, `swarm.model` failover).
- Before submitting candidate work, compute deterministic scope hash via `node <skill_dir>/scripts/swarm-ctl.mjs hash-files --root <worktree_root> --globs "<scope>"` and pass `--scope-hash <sha256>` to `swarm-ctl.mjs submit` to deduplicate identical `(base_sha, scope_hash)` submissions before consuming evaluation budget.
- Only `coordinator` calls `swarm-ctl.mjs next-eval`, `node <skill_dir>/scripts/rsi-gate.mjs evaluate --manifest <run_dir>/rsi-manifest.json --iteration <iter> --from-sha <candidate_sha> ...`, and `swarm-ctl.mjs resolve`; handle `STALE_BASE` runner-ups via `git cherry-pick` stacking and run periodic Wildcard Flush.
- On completion, run `swarm-ctl.mjs close` and `node <skill_dir>/scripts/rsi-gate.mjs worktree-clean --manifest <run_dir>/rsi-manifest.json --all`, then proceed directly to mandatory Phase 3 (`workflows/rsi-critic.py` in isolated `#blind` context) and Phase 4 (`rsi-gate.mjs finalize` + `promotion-brief.md`).

### Phase 2B: Sequential RSI Loop (Fallback / Auto-Serial / `--no-swarm`)

For `iteration = 1 .. max_iterations`:
1. **Fresh-Context Review**: inspect:
   - `node <skill_dir>/scripts/rsi-gate.mjs sim show --manifest <run_dir>/rsi-manifest.json --format md` (root-cause-grouped SIM history, provenance, and predicted-vs-observed outcomes)
   - last 15–20 rows of `<run_dir>/rsi-results.tsv` (including negative `discard`/`guard-fail` rows)
   - `<run_dir>/last_diagnostics.json` (error-bucket breakdown of current incumbent)
   - `git diff <baseline_sha>..<incumbent_sha>` (or `git show <incumbent_sha>`)
   - recalled `LEARNINGS.md` `[DEAD_END]` constraints

   **SIM Reasoning Guidelines** (adapted from arXiv:2611.18856 Appendix D.2 & F.6):
   - Check `provenance` (`dataset`, `policy`, `metric`) before trusting any prior entry.
   - Reuse the **root-cause rationale** when it still explains current failures, but reassess the **implementation** whenever dataset or model changes.
   - Explicitly pick `--action add|revise|replace|remove` (prefer `remove` or `revise` when a stronger model renders old workarounds/guardrails counterproductive).
   - Revisit a previously failed direction only when new evidence justifies it.
   - Open a new problem entry (`--problem-id new --problem-name "..."`) when existing diagnoses do not fit; merge duplicate entries via `rsi-gate.mjs sim merge --from P_a --into P_b`.
   - When `Verify` is slow (`> 60s`), draft 2–3 candidate hypotheses and pre-screen them against SIM `missed`/`guard-fail` history before editing & running the strongest one.
2. **Atomic Modification**: form ONE clear hypothesis targeting a concrete error bucket or bottleneck, and edit ONLY files inside `Scope`. Never touch locked evaluators or holdouts (`hooks/eval-guard.cjs` enforces this at runtime).
3. **Gate & Commit via `rsi-gate.mjs` ONLY** (never commit manually or skip `rsi-gate.mjs`):
   ```bash
   node <skill_dir>/scripts/rsi-gate.mjs evaluate \
     --manifest <run_dir>/rsi-manifest.json \
     --iteration <iteration> \
     --problem-id <P_k|new> \
     [--problem-name "<concise root-cause hypothesis>"] \
     --action <add|revise|replace|remove> \
     [--predict-buckets "<b1,b2>"] \
     [--predict-cases "<c1,c2>"] \
     --description "[Hypothesis] <why> | [Knob] <exact change>"
   ```
   `rsi-gate.mjs` automatically enforces strict CLI flags (`--description` required; unknown flags like `--hypothesis` fail fast), scope check, SHA256 verifier integrity, Verify → Confirm → Guard/Guard-Metric, deterministic `fixed`/`missed`/`regressed` SIM attribution, atomic commit on `keep`, and automatic rollback on `discard` / `discard-noise` / `guard-fail` / `scope-violation` / `verifier-tampered` / `crash`. Preserve this exact CLI flag template across plan/execute handoffs.
4. **Escape Local Optima (`Fork-and-Flush`) & Plateau Stop**: unless `--no-fork`, follow `loop_control.recommended_action` emitted by `rsi-gate.mjs evaluate` (and `iteration-context` hook alerts):
   - When `recommended_action === "trigger_fork"` (default after 5 consecutive non-`keep` iterations, or at 33%/66% checkpoints), run `node <skill_dir>/scripts/rsi-gate.mjs fork-prep --manifest <run_dir>/rsi-manifest.json --record-round` (or pass `--shared-resource`) to generate ready-to-run `fork_args` (including `sim_memory_path`, `origin_repo`, and `symlink_paths`), then execute `workflows/fork-and-flush.py` (`references/fork-and-flush.md`). To promote a winning branch safely without triggering `history-tampered`, bring its changes in via `git merge --squash <winner_sha>` and run `node <skill_dir>/scripts/rsi-gate.mjs evaluate --manifest <run_dir>/rsi-manifest.json --iteration <next_iter> --problem-id <P_k|new> --action <add|revise|replace|remove> [--predict-buckets "<b1,b2>"] --description "fork winner: ..."` so Confirm + Guard + SHA256 integrity + SIM recording are enforced identically.
   - When `recommended_action === "early_stop"` (plateau persists after fork rounds or `--early-stop-after`), stop the search loop cleanly and proceed to Phase 3 (Critic Audit).

## Phase 3: Independent Adversarial Critic Audit

When the loop finishes, if `incumbent.sha != baseline.sha`:
- Run the zero-history Critic workflow (which runs a read-only `research` workflow agent):
  `run_workflow(ScriptPath="<skill_dir>/workflows/rsi-critic.py", Args={"manifest_path": "<run_dir>/rsi-manifest.json"})`
- If `run_workflow` is unavailable in the host (or for single-critic audits), generate the deterministic audit packet via:
  `node <skill_dir>/scripts/rsi-gate.mjs critic-packet --manifest <run_dir>/rsi-manifest.json`
  and pass that packet to a fresh `research` subagent (`invoke_subagent`) with the 7-Point Anti-Goodhart & SIM Integrity Checklist (`causal_and_sim_consistency`, `active_branch_coverage`, and `anti_gaming_warnings` included) from `references/rsi-critic-protocol.md`, writing `<run_dir>/critic-report.json`.

## Phase 4: Paired Sealed Holdout, Promotion Brief & CRSI Compounding

1. **Finalize & Paired Baseline-vs-Incumbent Sealed Holdout**: close the RSI run via the control plane BEFORE publishing SIM (if `critic-report.json` has `verdict: "REJECT_CHEAT"`, `finalize` automatically blocks running `holdout_cmd` so the sealed split is not burned; otherwise it executes `holdout_cmd` on both incumbent and baseline-restored scope files without leaking raw holdout items, verifies `active_branch_coverage` when reported, removes `.ar-active`, sets `status: "closed"`, regenerates `promotion-brief.md` with the holdout Baseline-vs-Incumbent table, and syncs the run ledger back to the origin repo if in a linked worktree):
   ```bash
   node <skill_dir>/scripts/rsi-gate.mjs finalize --manifest <run_dir>/rsi-manifest.json [--holdout-cmd "<cmd>"] [--skip-baseline-holdout] [--publish-sim]
   ```
2. Present `<run_dir>/promotion-brief.md` to the user:
   - Baseline vs Incumbent metric + Guard-Metric compliance + Paired Sealed Holdout delta
   - SIM evolution summary, causal zero-hit warnings, and any `claim_diff_mismatch` warnings
   - Independent Critic verdict (`APPROVE` / `NEEDS_HUMAN_REVIEW` / `REJECT_CHEAT`) and any findings
   - Exact `git diff` / manual merge commands
   - **Never auto-merge, push, or deploy.**
3. **SIM Publish Gate (for future CRSI runs)**:
   - If Critic verdict is NOT `REJECT_CHEAT` and sealed holdout did NOT fail (unless `--force`), and `--publish-sim` was not already passed to `finalize`:
     - If `consolidation_recommended: true` (`> 30` problems or `> 60` attempts), run `node <skill_dir>/scripts/rsi-gate.mjs sim consolidate --manifest <run_dir>/rsi-manifest.json` first.
     - Confirm with the user via `request_user_input` (unless `--persist-memory` was passed) and publish to `autoresearch/sim/<module>.json` (which persists `scope` for future exact-module or scope-overlap `--carry-sim auto`):
       `node <skill_dir>/scripts/rsi-gate.mjs sim publish --manifest <run_dir>/rsi-manifest.json`
4. Run end-of-run knowledge distillation (`references/knowledge-loop.md`) to persist up to 3 high-level `[VALIDATED]` / `[DEAD_END]` / `[DECISION]` entries to `autoresearch/LEARNINGS.md` (with user confirmation unless `--persist-memory`), and write `<run_dir>/handoff.json`.
