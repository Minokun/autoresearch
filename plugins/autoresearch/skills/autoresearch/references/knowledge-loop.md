# Cross-Session Knowledge Compounding Loop (知识复利闭环)

Use this protocol at the **start** and **end** of `autoresearch`, `improve`, `reason`, `debug`, and `learn` runs so validated breakthroughs, corrections, and falsified dead-ends compound across sessions instead of getting buried in old TSV files.

> **Two-Tier Memory Hierarchy:**
> - **Project-wide takeaways (`autoresearch/LEARNINGS.md`)**: concise cross-cutting `[VALIDATED]` / `[DEAD_END]` / `[DECISION]` / `[CORRECTION]` rules with monotonic `[L-xxx]` IDs and optional `[scope:<glob>]` tags shared across all subcommands.
> - **Module-level Continual RSI memory (`autoresearch/sim/<module>.json`)**: structured **Self-Improvement Memory (SIM)** managed by `rsi-gate.mjs` for `autoresearch:rsi` runs, tracking root-cause problems, `predicted` vs `fixed`/`missed` evidence, file diffs, and `dataset`/`policy` provenance across runs.

## 1. Start-of-Run Recall (启动前检索避坑)

Before forming hypotheses or running Phase 1:
1. **Project ledger (`autoresearch/LEARNINGS.md`)**:
   Run `node <skill_dir>/scripts/learnings.mjs query autoresearch/LEARNINGS.md --query "<goal>" [--scope "<glob>"] [--max-tokens 800] [--limit 5]`
   - **Zero writes on read**: `query` is strictly read-only and automatically excludes `[superseded_by:L-xxx]` entries.
   - **Token budget (`<= 800` / `<= 320`)**: CJK-aware estimation (`1.5` tokens/CJK char, `0.25` tokens/other char) caps total recall at `<= 800 tokens` (`--max-tokens`), hard-pinning a `<= 320 tokens` (`40%`) sub-budget for `[CORRECTION]` and `[DEAD_END]` entries matching the active `--scope` (exact/specific scope prioritized over `*`, then most recent) before filling remaining budget via BM25 + scope match + recency.
   - Treat `[CORRECTION]` and `[DEAD_END]` entries as explicit **Do-Not-Repeat** constraints unless the underlying code/architecture has materially changed.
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
   - `[CORRECTION]` — user correction or post-mortem invariant that overrides a prior assumption
2. **Human Confirmation Gate**:
   - Present the proposed 1–3 entries to the user and ask for confirmation via `request_user_input` before writing — **unless** `--persist-memory` was explicitly passed.
3. **Persist (Coordinator Closeout & Locking)**:
   - Write approved entries via:
     `node <skill_dir>/scripts/learnings.mjs append autoresearch/LEARNINGS.md --type <VALIDATED|DEAD_END|DECISION|CORRECTION> [--scope "<glob>"] --source <run-dir> --summary "<concise lesson>" [--resolve-origin]`
   - **Linked-worktree Coordinator closeout (`--resolve-origin`)**: Pass `--resolve-origin` only during Coordinator closeout so writes targeting `<worktree>$autoresearch/LEARNINGS.md` redirect cleanly to `<originRepoRoot>$autoresearch/LEARNINGS.md` (arbitrary/external paths are never hijacked). Concurrent writes serialize via an `os.tmpdir()` exclusive lock without polluting `autoresearch/`.
   - Deduplication keys on `(type, scope || '*', normalized_summary)`, so identical lessons under distinct `[scope:<glob>]` tags are preserved independently.
   - In Antigravity, if the user asks to sync to long-term memory/wiki, also save approved high-value entries via `wiki_remember` / `memory_save`.

## 3. Deterministic Memory Metabolism (记忆代谢与归档)

Keep `autoresearch/LEARNINGS.md` lean without ever silently dropping active rules:
- **Supersede obsolete rules**:
  `node <skill_dir>/scripts/learnings.mjs supersede autoresearch/LEARNINGS.md --id <L-xxx> --by <L-yyy> [--resolve-origin]`
  Appends `[superseded_by:<L-yyy>]` to `<L-xxx>` while preserving original text so `query` filters it out immediately.
- **Human-gated consolidation (`consolidate`)**:
  - When `consolidation_recommended: true` (`> 100` entries), run a read-only preview first:
    `node <skill_dir>/scripts/learnings.mjs consolidate autoresearch/LEARNINGS.md [--resolve-origin]`
  - **Only after explicit human confirmation**, apply deterministic folding and archival:
    `node <skill_dir>/scripts/learnings.mjs consolidate autoresearch/LEARNINGS.md --apply [--resolve-origin]`
  - Folds exact/normalized `(type, scope, summary)` duplicates (keeping newest, preserving order), archives `[superseded_by:...]` entries to `autoresearch/LEARNINGS-archive.md`, and advances `<!-- next_id: N -->` so archived IDs are never reused.
