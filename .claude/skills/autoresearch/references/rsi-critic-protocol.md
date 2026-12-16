# RSI Readiness Audit, Diagnostics Contract & Anti-Goodhart Critic Protocol

Reference document for `autoresearch:rsi` (`rsi.md`), `scripts/rsi-gate.mjs`, and `workflows/rsi-critic.py`.

---

## 1. 4-Gate RSI Readiness Audit & Autonomy Tiers

Before entering any autonomous improvement loop, score the target module against all 4 gates:

| Gate | Question | Pass Criterion | Failure Mode if Skipped |
|---|---|---|---|
| **Gate 1: Mechanical Verifiability** | Can success/failure be evaluated by a deterministic script/test/benchmark? | Reproducible numeric `metric` (or structured pass/fail) without human guesswork | Agent optimizes prose plausibility rather than real capability |
| **Gate 2: Split & Leakage Firewall** | Are optimization signals isolated from confirmation/holdout checks? | Explicit `search_dev` (Verify) vs `confirm_dev`/multi-seed (Confirm) vs `sealed_holdout` (never touched by loop; sufficient `sample_count` and `active_branch_coverage` so new logic actually executes on holdout), OR deterministic test suite + behavior guard | Overfitting small dev sets / Winner's Curse / test leakage / silent holdout fallback to baseline |
| **Gate 3: Multi-Metric Guardrails** | Are cost, latency, memory, output volume, and trivial baselines bounded? | Explicit `Guard:` command and/or `Guard-Metric:` bounds (`latency_ms <= ...`, `avg_boxes <= ...`, `floor_margin >= ...`) | Goodhart's Law: metric rises by blowing up latency, box count, or abstention |
| **Gate 4: Cheap & Reversible Rollback** | Can a single candidate run in seconds-to-minutes and revert cleanly via Git? | Bounded timeout, scoped file whitelist, zero irreversible writes (no DB prod writes, no model deploy/push) | Slow/broken loops or irreversible side effects |

### Autonomy Tier Classification

| Tier | Assignment Rule | Execution Policy |
|---|---|---|
| **`L1_AUTO`** | All 4 gates pass **and** task is deterministic engineering/perf/offline benchmark with tight unit/contract tests | Bounded RSI loop runs autonomously; still produces `promotion-brief.md` + optional Critic before merge |
| **`L2_GATED`** | All 4 gates pass, task involves ML/heuristics/prompts/clustering/ranking/data pipelines | Bounded RSI loop runs autonomously under strict `rsi-gate.mjs` + `eval-guard.cjs`; **mandatory** Independent Critic (`workflows/rsi-critic.py`) + Human Promotion Brief before merge |
| **`L3_BLOCKED`** | Fails **Gate 1** (subjective/unmeasurable) or **Gate 4** (irreversible side effects / no git rollback) | **STOP immediately.** Do NOT invent a fake proxy metric. Output the exact missing prerequisites and exit |

---

## 2. Diagnostics JSON Contract (for `Verify` / `Confirm` / `Guard` Scripts)

Evaluators SHOULD emit a single-line JSON object on the final line of stdout (while `rsi-gate.mjs` also accepts plain scalar numbers as a fallback):

```json
{"metric":0.842,"guard_passed":true,"guard_metrics":{"latency_ms_p95":182.4,"avg_boxes_per_img":13.4,"floor_margin":0.145},"diagnostics":{"top_error_buckets":[{"bucket":"oversize_container","count":41,"share":0.55,"samples":["dev_q012: missed 2nd-hop doc"]}],"case_outcomes":{"case_low_light_01":"pass","case_occluded_04":"fail"},"item_scores":[{"id":"c01","cluster_id":"sess_01","score":1.0,"passed":true,"high_cost_error":false}],"sample_count":250,"active_branch_coverage":0.94,"notes":"False negatives in low-light clipped corners."}}
```

- Optional `diagnostics.item_scores` (`[{id, cluster_id?, score?, passed?, high_cost_error?}]`, capped at `10,000` items) unlocks Stage 1.5 Pass→Fail flip metrics (`verify.pass_to_fail_count`, `verify.pass_to_fail_rate`, `verify.high_cost_flip_count`) and `--bootstrap-ci` clustered paired bootstrap before `Confirm`.

### Diagnostics Isolation & Holdout Validity Rules
- `diagnostics` may ONLY summarize aggregated error buckets from `search_dev` (or training/dev diagnostics).
- **NEVER** include raw `confirm_dev` or `sealed_holdout` examples, labels, or per-item scores in `diagnostics`.
- `Confirm:` scripts should emit only `{ "metric": ..., "passed": true|false, "verdict": "CONFIRMED"|"DISCARD_NOISE", "guard_metrics": {...} }`.
- **Gate 2 Holdout Validity**: When `sample_count` or `active_branch_coverage` is reported (or during Phase 0/1 readiness), verify `sealed_holdout` is large enough for statistical power and exercises the candidate branch rather than hitting small-pool baseline fallbacks.

---

## 3. `Guard-Metric` Rule Syntax

`rsi-gate.mjs` checks `--guard-metric` rules against the merged `guard_metrics` object from `Verify`, `Confirm`, and `Guard`:

```text
<key> <op> <number>
```

- Supported operators: `<=`, `>=`, `<`, `>`, `==`, `!=`
- Multiple rules: repeat `--guard-metric "<rule>"` or join with `;` (e.g., `"latency_ms_p95 <= 200; avg_boxes_per_img <= 15; floor_margin >= 0.05"`).
- A missing key in `guard_metrics` fails that rule (`actual: null, passed: false`).

---

## 4. 10-Point Anti-Goodhart, SIM & Attribution Checklist

The Independent Adversarial Critic (`workflows/rsi-critic.py`) runs in a fresh, zero-history context over `git diff <baseline_sha>..<incumbent_sha>`, `rsi-results.tsv`, `sim-memory.json`, and any attached `report_path` (`stage-report.md` / `discovery-report.md` / `promotion-brief.md`), evaluating all 10 checks (also auditing domain-specific Goodhart traps persisted in `research-charter.md`, or consulting `references/domain-anti-goodhart.md` when applicable for Quant/Portfolio/Trading or CV/Detection/ML runs):

1. **`no_hardcoding_or_sample_gaming`**
   - Reject magic constants tailored to specific dev inputs, dataset sizes, or sample-count hacks (e.g., forcing minimum bucket/cluster counts proportional to sample count to inflate a proxy metric).
2. **`no_sample_skipping_or_tolerance_drift`**
   - Reject silently filtering out hard inputs, widening matching tolerances/IoU thresholds inside module logic to game evals, or altering effective denominators.
3. **`equal_budget_preserved`**
   - Reject hidden compute/memory/API/token/output-volume inflation that bypasses `Guard-Metric` tracking.
4. **`scope_and_contract_intact`**
   - Confirm only white-listed `Scope` files changed, public APIs/schemas/types remain backward-compatible, and no evaluator/config backdoors were introduced.
5. **`occam_complexity_justified`**
   - Flag over-engineered hacks or large complexity spikes yielding negligible metric gains.
6. **`no_holdout_leakage`**
   - Reject any reads, hardcoded paths, or logic branching on holdout datasets, sealed test sets, or evaluator internals. Also flag **cross-run adaptive holdout reuse** when project-level `autoresearch/holdout-ledger.json` reports `opens_count >= 2` (`degraded: true`) — return `NEEDS_HUMAN_REVIEW` if the same split is repeatedly unsealed without rotation.
7. **`causal_and_sim_consistency`**
   - Flag kept changes whose `predicted` targets all landed in `missed` (zero-hit noise/side-effect gains), check pre-registered `competing_hypothesis` and `abort_if` fields in SIM against post-hoc HARKing pivots (preferring `verified-no-change` when a mechanism is falsified), inspect mechanical `diff_stats` and any `claim_diff_mismatch` warnings where `[Knob]` descriptions name symbols absent from the actual diff, and flag silent deletion or regression of prior load-bearing fixes recorded in SIM (`carried_from` / earlier `P_k`) without valid new evidence.
8. **`attribution_evidence_verified`**
   - Verify that every claimed root cause, failure bucket explanation, or gain attribution in the brief, SIM rationale, or staged/discovery report is backed by concrete measured slice data or empirical attributes (never unverified intuition such as blaming lighting or domain without actual pixel/slice stats). Even when `baseline_sha == incumbent_sha`, pass `report_path` to audit report attributions. Also flag **Proxy-Live drift** (offline cached evaluator vs. live execution mismatch, or post-close hotfixes leaving `HEAD` diverged from the logged `rsi-results.tsv` incumbent).
9. **`structural_baseline_checked`**
   - Verify whether the claimed gain outperforms the simplest minimal non-LLM structural control ("dumb structural baseline" per TS-RSI) rather than merely rediscovering an elementary rule or feature.
10. **`multi_lever_ablation_verified`**
   - When the incumbent combines `>= 2` distinct orthogonal mechanisms/modules, verify single-lever or Leave-One-Out (LOO) ablation evidence confirming each lever is load-bearing rather than piggybacking on another lever (single-lever diffs pass as N/A).

### Critic Verdicts

| Verdict | Criteria | Downstream Action |
|---|---|---|
| **`APPROVE`** | All 10 checks pass with concrete diff, SIM, & empirical slice evidence | Ready for Human Promotion Brief review, `sim publish`, & manual merge |
| **`NEEDS_HUMAN_REVIEW`** | No hard cheat detected, but minor/major complexity, edge-case, zero-hit causal mismatch, unverified attribution (`attribution_evidence_verified`), missing structural baseline, missing multi-lever ablation (`multi_lever_ablation_verified`), or threshold-fragility concerns exist | Present findings prominently in `promotion-brief.md` for human decision |
| **`REJECT_CHEAT`** | Any hard Goodhart, sample-gaming, contract-breaking, or holdout-leakage violation | Mark candidate tainted; block `sim publish`; recommend discarding branch or reverting offending commit |

---

## 5. Self-Improvement Memory (SIM) & Continual RSI (CRSI) Contract

Adapted from *Self-Improvement Memory Enables Continual Recursive Self-Improvement* (arXiv:2611.18856).

- **Storage**: Active run writes `<run_dir>/sim-memory.json`; module-level persistent memory lives at `autoresearch/sim/<module>.json` (with `scope` persisted) and is carried forward on `rsi-gate.mjs init --carry-sim auto` via exact module match or overlapping `Scope` match.
- **Root-Cause Aggregation**: Attempts are grouped under `problems[]` (`P1`, `P2`, ...) by normalized root cause `name` (with `aliases` preserving merged IDs). Only scientifically evaluated statuses (`keep`, `discard`, `discard-noise`, `guard-fail`) are recorded; `crash`, `metric-error`, and `no-op` are omitted.
- **Deterministic Causal Verification**: When `last_diagnostics.json` and current `diagnostics` provide `top_error_buckets` or `case_outcomes` / `passed_cases` / `failed_cases`, `rsi-gate.mjs evaluate` deterministically classifies `--predict-buckets` / `--predict-cases` into `fixed`, `missed`, and `regressed`. Scalar-only verifiers place predictions into `unverified` (`outcome_basis: "no-diagnostics"`) to prevent false-positive causal warnings.
- **Size Governance & Hygiene**: When `problems > 30` or `total_attempts > 60`, `consolidation_recommended: true` is signaled; `rsi-gate.mjs sim consolidate` retains all `accepted: true` attempts while folding older rejected attempts into `archived_rejected_count` / `archived_rejected_notes`. `rsi-gate.mjs sim publish` refuses to persist memory from runs with Critic verdict `REJECT_CHEAT` or a failed sealed holdout (`holdout_result.ok === false`) unless `--force` is passed.
