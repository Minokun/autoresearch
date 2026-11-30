# Algorithm & Research Experiment Protocol

Load this reference when iterating on algorithms, ML models, ranking/retrieval pipelines, prompt engineering, heuristics, or stochastic benchmarks.

## 1. Split Isolation & Anti-Leakage

- **Three-way split**: separate **train** (if applicable), **dev/search** (used in the per-iteration `Verify:` loop), and **holdout** (touched only during confirmation or the orchestrator's independent `verify` hop).
- Never tune thresholds, weights, or prompts directly on holdout samples, and never allow the optimization loop to edit holdout datasets or evaluation harnesses (`eval-guard` protects these paths during active runs).
- Reject any candidate that achieves gains by skipping hard samples, relaxing tolerance, caching test inputs, or hardcoding dataset-specific patterns.

## 2. Multi-Seed Reproducibility

Single-seed gains on noisy or stochastic tasks are frequently false positives.

- **Fast search + multi-seed confirm**:
  - During exploratory iterations, use a fixed deterministic seed (e.g. `seed=42`) in `Verify:` so diffs are comparable.
  - Configure `Confirm:` (e.g. `>= 3` fixed seeds `42, 123, 2026`) and `Min-Delta:` to prevent the **Winner's Curse** (promoting a lucky noise spike into the incumbent and invalidating subsequent comparisons). Candidates that pass `Verify:` but fail `Confirm:` are logged as `discard-noise` without committing.
- **Significance rule**: if `|mean_delta| < 1.5 × std`, treat the gain as inconclusive (run more seeds or mark `discard-noise` rather than claiming improvement).

## 3. Equal-Budget Fairness

When comparing algorithm variants, ensure improvements do not come from silently spending more compute:
- Record wall-clock runtime, token usage, API calls, or memory alongside the primary metric (`Guard-Metric:` and TSV `guard-metric` column, e.g. `p99_ms <= 200`).
- State the compute budget cap upfront (e.g. max iterations, max tokens, timeout per sample) and verify candidates stay within budget.

## 4. Structured Experiment Ledger & Cross-Run Comparison

For each iteration in the TSV description (or companion `experiments.md`), capture:
`[Hypothesis] <what & why> | [Knob] <exact param/code change> | [Cost] <latency/mem/tokens> | [Failure/Note] <error modes observed>`

To compare two algorithm runs (`A` vs `B`) deterministically with `1.5σ` significance check, run:
`node scripts/eval-tsv.mjs compare <baseline-results.tsv> <candidate-results.tsv> --format text` (relative to the installed skill directory).

## 5. Parallel Exploration & Confirmation in Antigravity

- **Fork-and-Flush rounds**: prefer `run_workflow(ScriptPath="<skill_dir>/workflows/fork-and-flush.py", Args=...)` (with `workspace_mode: "share"`, `shared_resource: false` unless tests share a DB/port), or `invoke_subagent` with `Workspace: "share"` / `"branch"`, plus `node scripts/fork-select.mjs` for deterministic planning & winner selection.
- **Multi-seed confirmation (`Confirm:`)**: run `run_workflow(ScriptPath="<skill_dir>/workflows/multi-seed-confirm.py", Args=...)` or evaluate seeds and pipe to `node scripts/fork-select.mjs confirm-seeds <seeds.json> --incumbent <val> --direction <dir> [--min-delta D]` to enforce the `1.5σ` significance gate.
