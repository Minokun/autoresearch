---
name: autoresearch:evals
description: "Analyze iteration results: trends, plateaus, regressions, recommendations"
argument-hint: "[path/to/results.tsv] [--audit-runs [root_dir]] [--since <24h|7d|YYYY-MM-DD>] [--type <csv>] [--format text|json|md]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY.

## Parse Arguments

Extract from $ARGUMENTS:
- Positional path to a specific TSV file (or two paths when `--compare` is used)
- `--format` — output format: text (default console), json, md (markdown file)
- `--compare <baseline-tsv>` — compare the target TSV against `<baseline-tsv>` using `node scripts/eval-tsv.mjs compare <baseline-tsv> <candidate-tsv> --format <text|json|md>`
- `--audit-runs [root_dir]` — audit all runs under `root_dir` (default `autoresearch`) for multi-run triage
- `--since <24h|7d|YYYY-MM-DD>` / `--type <csv>` — optional time and run-type filters for `--audit-runs`

## Input Discovery

### Fast-Path: `--audit-runs` (Multi-Run Morning Triage)

If `--audit-runs` is present in `$ARGUMENTS`:
- Run `node <skill_dir>/scripts/eval-tsv.mjs audit-runs [root_dir] [--since ...] [--type ...] --format md` (passing `--format json` or `--format text` if requested; omit `root_dir` to default to `autoresearch`).
- Present the multi-run morning triage table directly (highlighting active runs, blockers/warnings, and next actions) without asking the user to pick a single TSV file.

### Single-Run / Pairwise TSV Discovery

1. If path provided → use that TSV directly
2. If no path → scan current directory + `autoresearch/*/` for `*-results.tsv` files
3. If multiple found → request_user_input: "Which results to analyze?" — list found files
4. If none found → request_user_input: "Provide path to results TSV"
5. Also scan project root for v2.0.03 legacy TSV files (backward compat)

## Parse TSV & Deterministic Analysis

Resolve `scripts/eval-tsv.mjs` relative to the installed autoresearch skill directory (never the caller's working directory):
- Single-run analysis: `node <skill_dir>/scripts/eval-tsv.mjs analyze <results.tsv> --format <text|json|md>`
- Cross-run comparison (`--compare`): `node <skill_dir>/scripts/eval-tsv.mjs compare <baseline.tsv> <candidate.tsv> --format <text|json|md>`

Use the deterministic script output for all counts, keep rate, mean ± stddev, best/final metrics, plateau detection, and `1.5σ` comparison verdicts (`BETTER` / `WORSE` / `TIE_OR_NOISE`), then enrich with qualitative pattern analysis from TSV descriptions and `git log`:

1. Read line 1: extract `# metric_direction: higher_is_better|lower_is_better` comment
   - If missing → infer from column names (metric/error_count → guess, or ask user)
2. Read line 2: header row → detect available columns
3. Read remaining lines: data rows
4. Handle missing `timestamp` column gracefully (v2.0.03 compat)

## Column Detection & Analysis

Activate analysis based on columns present in header:

| Column | Analysis |
|---|---|
| `metric` | Trend direction, plateau detection (3+ flat iterations), diminishing returns, biggest single-iteration jumps |
| `delta` | Per-iteration efficiency, cumulative improvement, effort-to-gain ratio |
| `status` | Keep/discard rate, crash frequency, success streaks, failure clusters, longest winning streak |
| `guard` + `guard-metric` | Guard failure rate, metric-improved-but-guard-failed analysis |
| `severity` | Severity distribution (critical/high/medium/low/info), critical discovery rate per iteration |
| `hypothesis` + `status` | Confirmation rate, investigation efficiency, most productive techniques |
| `commit` | File hotspot analysis (cross-ref with `git diff` for kept commits), change size correlation |
| `technique` | Technique effectiveness ranking |
| `dimension` | Dimension coverage completeness (X/12) |
| `candidate_label` + `judge_verdict` | Convergence speed, oscillation count |
| `error_type` | Error category distribution, fix rate per category |
| `classification` | New vs extension vs duplicate ratio, saturation curve |
| `convergence_count` | Convergence trajectory |

Unknown columns: report presence but skip analysis. Forward-compatible with future subcommands.

## Report Structure

```
## Evals Summary — {subcommand} ({N} iterations)

### Key Metrics
- Total iterations: N | Kept: X | Reverted: Y | Revert rate: Z%
- Starting metric: A | Final metric: B | Improvement: C%

### Trend Analysis
- Metric progression: [description of trajectory]
- Plateau detected at iteration N (metric stable for M iterations)
- Biggest win: iteration X (+delta, description)
- Biggest loss: iteration Y (-delta, description)
- Diminishing returns: [after iteration N, average delta dropped below threshold]

### Patterns
- What types of changes succeeded: [extracted from descriptions of kept iterations]
- What types of changes failed: [extracted from descriptions of discarded iterations]
- File hotspots: [files changed most in kept iterations, if commit data available]
- Technique effectiveness: [ranked by confirmation rate, if technique column present]

### Recommendation
- [continue / stop / change strategy — based on trend, plateau, revert rate]
- [specific actionable suggestion based on pattern analysis]
```

## Output

- Console: structured report (30-50 lines)
- If `--format md` → write `evals-summary.md` in same directory as input TSV
- If `--format json` → write `evals-summary.json` with structured data

## Mid-Loop Checkpoint Protocol (for --evals flag in other commands)

This section documents the checkpoint protocol that looping commands embed:

- **Adaptive interval:** `floor(max_iterations / 3)`, minimum 1. Fixed 10 for unbounded. Override: `--evals-interval N`.
- **Checkpoint format (5 lines max):**
  ```
  --- Eval Checkpoint (iterations {X}-{Y}) ---
  Metric: {start} → {end} ({delta}) | Kept: {n}/{total} | Trend: {up/flat/down}
  {one-line recommendation}
  ---
  ```
- **Early stop recommendation:** if plateau detected for 3+ consecutive checkpoints
- **Final summary:** at loop end, produce full evals report to console + evals-summary.md

### Adaptive Interval Examples

| Subcommand | Default Iterations | Interval | Checkpoints At |
|---|---|---|---|
| reason | 8 | 2 | 2, 4, 6, 8 |
| learn | 10 | 3 | 3, 6, 9, final |
| debug/security | 15 | 5 | 5, 10, 15 |
| fix/scenario | 20 | 6 | 6, 12, 18, final |
| core | 25 | 8 | 8, 16, 24, final |
| unbounded | unlimited | 10 | every 10 |

## Backward Compatibility

- v2.0.03 TSV files: column names preserved, `timestamp` absence handled gracefully
- Fuzzy column matching: `metric_value` → `metric`, `error_count` → `metric`
- Files in project root (not `autoresearch/` subdirectory) → discovered during scan
- v2.0.03 status values all supported: baseline, keep, keep (reworked), discard, crash, no-op, hook-blocked, metric-error
