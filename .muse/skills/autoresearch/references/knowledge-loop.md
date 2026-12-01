# Cross-Session Knowledge Compounding Loop (知识复利闭环)

Use this protocol at the **start** and **end** of `autoresearch`, `improve`, `reason`, `debug`, and `learn` runs so validated breakthroughs and falsified dead-ends compound across sessions instead of getting buried in old TSV files.

> **Two-Tier Memory Hierarchy:**
> - **Project-wide takeaways (`autoresearch/LEARNINGS.md`)**: concise cross-cutting `[VALIDATED]` / `[DEAD_END]` / `[DECISION]` rules shared across all subcommands.
> - **Module-level Continual RSI memory (`autoresearch/sim/<module>.json`)**: structured **Self-Improvement Memory (SIM)** managed by `rsi-gate.mjs` for `autoresearch:rsi` runs, tracking root-cause problems, `predicted` vs `fixed`/`missed` evidence, file diffs, and `dataset`/`policy` provenance across runs.

## 1. Start-of-Run Recall (启动前检索避坑)

Before forming hypotheses or running Phase 1:
1. **Project ledger (`autoresearch/LEARNINGS.md`)**:
   Run `node <skill_dir>/scripts/learnings.mjs query autoresearch/LEARNINGS.md --query "<goal>" --limit 5`
   - Treat `[DEAD_END]` entries as explicit **Do-Not-Repeat** constraints unless the underlying code/architecture has materially changed.
   - Treat `[VALIDATED]` and `[DECISION]` entries as baseline priors.
2. **Wiki / Memory MCP (optional, when available in host)**:
   - Call `wiki_search` / `memory_search` (up to top 5 relevant items) for historical product decisions, user feedback, and experiment lessons.
   - Keep recalled context concise (`<= 800 tokens`) so it never crowds out active code/TSV evidence.

## 2. End-of-Run Distillation (收尾精选沉淀)

When a run completes (or reaches `CONVERGED` / `COMPLETE` / `SATURATED`):
1. Distill **at most 3 high-signal entries** (`<= 3` per run — never dump raw per-iteration noise):
   - `[VALIDATED]` — confirmed improvement (with metric delta & root cause)
   - `[DEAD_END]` — thoroughly falsified approach/hypothesis (why it failed so future runs skip it)
   - `[DECISION]` — key product/architecture choice or `DECISION NEEDED` resolution
2. **Human Confirmation Gate**:
   - Present the proposed 1–3 entries to the user and ask for confirmation via `request_user_input` before writing — **unless** `--persist-memory` was explicitly passed.
3. **Persist**:
   - Write approved entries via:
     `node <skill_dir>/scripts/learnings.mjs append autoresearch/LEARNINGS.md --type <VALIDATED|DEAD_END|DECISION> --source <run-dir> --summary "<concise lesson>"`
   - If `consolidation_recommended: true` (`> 100` entries), advise merging or archiving stale entries.
   - In Antigravity, if the user asks to sync to long-term memory/wiki, also save approved high-value entries via `wiki_remember` / `memory_save`.
