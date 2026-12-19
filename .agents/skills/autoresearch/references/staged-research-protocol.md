# Staged Research Protocol (Heavy Track: Remote GPU, Data Construction & Architecture Replacement)

Load this reference when `discover` or `Pivot` selects a breakthrough track that cannot fit inside a single 300s local code-edit commit loop (e.g., constructing pole-disjoint datasets, running remote GPU training/ablations, or swapping core model architectures).

This keeps heavy multi-stage experiments inside the **same Autoresearch control plane, SIM memory, and leakage firewall** instead of dropping out to ad-hoc manual runs.

---

## 1. Stage Pre-Registration (`stage-ledger.json` — TS-RSI Standard)

Before launching ANY stage (`Gate 0` / `Gate 1` / `Gate 2`), register it in `<run_dir>/stage-ledger.json` (lock hypothesis and criteria *before* seeing results):

```json
{
  "stage_id": "G0_data_and_probe",
  "hypothesis": "Pole-disjoint 1280 tile dataset + YOLOE-L open-vocab raises Oracle@0.75 >= 0.45 without oversize collapse",
  "axis": "representation_model",
  "dumb_baseline": { "name": "frozen_sam_e4", "metric": 0.2805 },
  "pass_criteria": "oracle_r75 >= 0.45 AND zero_pole_overlap == true",
  "kill_criteria": "oracle_r75 < 0.35 -> abort architecture and pivot",
  "dataset_split_hashes": { "train_manifest_sha": "...", "search_dev_sha": "..." },
  "compute_budget": "1x RTX 4090, <= 45 min",
  "status": "PRE_REGISTERED"
}
```

**Hard Rule:** Never edit `pass_criteria` or `kill_criteria` post-hoc after inspecting stage outputs. `<run_dir>/stage-ledger.json` is protected by `eval-guard` (`eval-guard.cjs` / `eval-guard-core.js`) and **MUST be mutated exclusively via `rsi-gate.mjs stage`** (accepts either `--run-dir <run_dir>` or `--manifest <run_dir>/rsi-manifest.json`; works even before `rsi-manifest.json` exists):

```bash
# Pre-register a stage before running (fails closed if stage_id already exists)
node <skill_dir>/scripts/rsi-gate.mjs stage register \
  --run-dir <run_dir> --stage-id <G0_data_and_probe> \
  --hypothesis "<stage hypothesis>" --axis "<axis>" \
  --pass-criteria "<expr>" --kill-criteria "<expr>" \
  [--min-effect "<expr_or_min_net_delta>"] \
  [--dumb-baseline "<name_or_json>"] [--dataset-hashes "<json_or_csv>"] [--budget "<compute_budget>"]

# Record stage outcome (enforces G0 -> G1 -> G2 order, MPES, and holdout-ledger budget when --holdout-id is supplied)
node <skill_dir>/scripts/rsi-gate.mjs stage complete \
  --run-dir <run_dir> --stage-id <G0_data_and_probe> \
  --outcome <PASS|KILL_STAGE> --evidence "<measured slice metrics>" [--observed-effect <num>] [--metrics-json '<json>'] [--holdout-id <id> [--ack-degraded-holdout] [--holdout-metric <num>]] [--force-order]

# Inspect registered stages and gate states
node <skill_dir>/scripts/rsi-gate.mjs stage status --run-dir <run_dir> [--format json|md]
```

**Minimum Practical Effect Size (MPES) Gate:** Before advancing a `G1*` stage into costly `G2*` full training/stress grids, require the net gain (`--observed-effect`) to clear pre-registered `min_practical_effect` (`--min-effect`) — covering added data acquisition, maintenance, and live operational complexity. Tiny gains (`+0.1–0.2pp` with new data pipelines) MUST `KILL_STAGE` early rather than burning G2 budget.

---

### Stage G0 Pre-Flight & Replay Hygiene
- Before `G1`/`G2` spend, verify 1-step fixed-point feasibility, max-input-length memory bounds, and single-vs-multi-worker numerical parity.
- Forbid differential LLM replay caching when `Confirm:` is unset; when enabled, key strictly by `sha256(scope_hash, model_id, decoding_params, tool_schemas_hash, prompt_bytes)` with mandatory uncached live `Confirm`.

## 2. Standard 3-Stage Heavy Gate Flow

| Stage | Purpose | Cheap Falsification & Guardrails | Next Action |
|---|---|---|---|
| **Stage G0: Data Integrity & Smoke Probe** | Build/audit clean splits (zero entity/pole/time leakage), run minimal sanity probe on a tiny sample | Verify zero train/dev/holdout overlap hashes, confirm target branch fires (`active_branch_coverage > 0`), check dumb baseline | Pass → unlock G1; Fail → `KILL_STAGE` & fix data/assumptions first |
| **Stage G1: Fast Subset Training / Ablation** | Train/evaluate on representative fast slice (or remote GPU node) against pre-registered `pass_criteria` | Enforce `Guard-Metric` on speed, output count, and user pain-point metrics (e.g. `oversize_rate`, `confirm_recall_50`) | Pass → unlock G2; Fail → record failure mechanism via `sim record-probe`, do NOT burn full GPU budget |
| **Stage G2: Full Training, Multi-Slice Eval & Report Audit** | Full training + multi-slice eval across all dev domains (never touching sealed holdout until Critic passes) | Measure per-domain/per-attribute slices empirically (brightness, scale, regime, OOD lines); write `<run_dir>/stage-report.md` | Mandatory Blind Critic Audit before Holdout or Promotion |

---

## 3. Control-Plane & SIM Integration (Zero Lost History)

1. **Sync Remote/Stage Outcomes into SIM**: After every completed stage (pass OR kill), record the concrete mechanism, hypothesis, metric, and failure/success slice evidence into `sim-memory.json` and `probe-ledger.tsv` via:
   ```bash
   node <skill_dir>/scripts/rsi-gate.mjs sim record-probe \
     --manifest <run_dir>/rsi-manifest.json \
     --problem-id <P_k|new> --what "<stage hypothesis>" --reason "<measured outcome & mechanism>" \
     --axis "<axis>" --change-kind structural_new --metric <val> --evidence "<slice metrics>"
   ```
2. **Mandatory Blind Report Audit (Even Without Local Git Diff)**:
   When a heavy stage runs remotely or changes data/weights rather than local `Scope` files (`baseline_sha == incumbent_sha`), still run `workflows/rsi-critic.py` with `report_path` pointing to `<run_dir>/stage-report.md`:
   - Enforces **Check 8 (`attribution_evidence_verified`)**: every claimed degradation cause (e.g. "low-light vs domain OOD") must match measured slice numbers (`luminance median`, per-line counts), blocking intuition-based misdiagnosis.
   - Enforces **Check 9 (`structural_baseline_checked`)**: verifies improvement exceeds the minimal non-LLM structural control.
3. **One-Shot Sealed Holdout & Project-Level Budget**:
   - Before touching a sealed holdout, check `<repo>$autoresearch/holdout-ledger.json` via `node <skill_dir>/scripts/rsi-gate.mjs holdout check --holdout-id <id>`. Both `rsi-gate.mjs finalize` and `rsi-gate.mjs stage complete --holdout-id <id>` fail closed (`holdout-budget-exhausted`) when `opens_count >= 1` unless `--ack-degraded-holdout` (with explicit user approval) is passed; NEVER label any re-opened holdout `"single_shot_sealed": true` — either acknowledge `degraded: true` (`DEGRADED_REUSED`) or rotate to a fresh untouched split.
   - Execute the sealed holdout and record it atomically (`rsi-gate.mjs stage complete --stage-id G2_... --holdout-id <id> [--ack-degraded-holdout]` or `rsi-gate.mjs finalize --holdout-cmd ...`) ONLY AFTER G2 passes AND the Blind Critic returns `APPROVE` (or user explicitly overrides `NEEDS_HUMAN_REVIEW`).
4. **Handoff Between Tracks**: When a Staged Research run establishes a new model/pipeline baseline, emit `handoff.json` pointing downstream to a Quick RSI run (`autoresearch:rsi`) for fine-grained policy/post-processing evolution with `--carry-sim`.

---

## 4. Branch, Session-Boundary & Closeout Hygiene

1. **Zero Production Stacking on Unpromoted Branches**: NEVER stack production, serving, or UI edits on top of an unpromoted `research/*` or `rsi/*` branch. When a run is non-promoted (`KILL_STAGE` or below promotion gate), cherry-pick only explicitly promoted sub-components onto `main` and return checkout to `main` cleanly.
2. **Mandatory Closeout Even on Non-Promotion**: Run Human-Gated Memory Closeout (`LEARNINGS.md` + `playbook.md` via `scripts/learnings.mjs`) at the end of every completed or killed staged track so negative mechanisms are never lost, then run `bash <skill_dir>/scripts/orchestrate.sh closeout-check . --run-dir <run_dir>` and report any non-empty `warnings[]` (unmerged research branch, dirty worktree, degraded holdouts, or unrecorded learnings).
3. **Session Boundary Hygiene**: Emit `handoff.json` and start a fresh session at major phase transitions (e.g., transitioning from multi-stage research to full-scale production rollout or UI delivery) to avoid long-session context compaction and protocol drift.
