# Tri-Mode Swarm Protocol v2 (Default-ON; opt-out `--no-swarm` / `--serial`)

Reference protocol for multi-agent parallel execution in `autoresearch` across:
- **Mode A**: Experiment Swarm — split into **Mode A-RSI** (`rsi`) and **Mode A-Classic** (classic metric loops)
- **Mode B**: Adversarial Debate Swarm (`reason`, `predict`, `probe --mode autonomous`, `improve` Pre-mortem)
- **Mode C**: Sharded Pipeline & Race-to-Repro Swarm (`security`, `debug`, `fix`, `improve` Research/PRD)

Swarm Mode is **ON by default** on Swarm-capable hosts (Antigravity `swarm`, Claude Code Agent Teams, DSH `dsh-agent-team`, Codex Multi-Agent `spawn_agent` + `.codex/agents/autoresearch-*.toml`) for Mode A, Mode B, and Mode C commands, backed by a deterministic local control plane (`scripts/swarm-ctl.mjs` — plus `scripts/rsi-gate.mjs` for Mode A-RSI). Pass `--no-swarm` or `--serial` to force single-agent serial / `run_workflow` execution (`--swarm` is accepted as an explicit backward-compatible alias; `--dry-run` prints the planned topology without spawning).

---

## 1. Auto-Scale Guard (Automatic Serial Downgrade)

Before spawning workers, the coordinator checks task scale. When any rule below triggers, print `[swarm] auto-serial: <reason>` and run single-agent serial automatically (without calling `swarm-ctl.mjs` or spawning workers):

| Command | Automatic Serial Downgrade Condition |
|---|---|
| `rsi` / classic `autoresearch` | `Iterations <= 5` OR (**single-file `Scope`** with no multi-file glob AND `Iterations <= 8` AND single `Verify` runtime `< 60s`) OR trivial single-parameter sweep |
| `debug` | Stack trace / error message pinpoints a single file + single line with no competing hypotheses |
| `fix` | `< 3` errors total OR all errors reside in a single file / single shared root symbol |
| `predict` / `improve` | `--depth shallow` OR target scope is 1–2 small files |
| `reason` | `--lightweight` OR non-measurable product/PRD refinement (`experiment_seed.measurable == false` without explicit `--judges`/`Iterations:`) OR host executes rounds via `workflows/reason-round.py` (never initialize an empty `swarm-board.jsonl` shell) |
| `probe` | `--mode interactive` (turn-by-turn human Q&A; keep serial so user isn't spammed) |

**No Unauthorized Serial Override:**
- Models MUST NOT silently inject `--no-swarm` or `--serial` when the user did not pass those flags and no Auto-Scale Guard rule matched.
- Whenever Auto-Scale Guard triggers, the coordinator MUST print `[swarm] auto-serial: <reason>` AND (for `rsi`) record `--execution-mode auto-serial --serial-reason "<reason>"` in `rsi-gate.mjs init`.
- **Small single-file local-optima escape:** In a small single-file serial track (`Iterations <= 8`), if 3+ consecutive `discard` iterations occur, run a single lightweight zero-history `wildcard` / `fork-and-flush` branch instead of spawning a full 6-agent Swarm.

**Always serial by design (never spawn a debate/experiment swarm):**
- `plan`, `ship`, `evals`
- `regression` — performance/resource sampling MUST NOT run concurrently with noisy workers; only Hunter/Fix handoffs invoke Swarm.

**Lightweight non-debate fan-out only:**
- `scenario`, `learn --mode wiki` — may fan out independent read/generation slices across subagents without `#debate`, `swarm-ctl.mjs`, or multi-round cross-examination.

### Multi-Track / Multi-Milestone Parallelism (Hierarchical Mode C + Mode A)

When a user goal spans **2+ independent tracks or modules with disjoint file scopes** (e.g., optimizing independent modules A, B, and C after shared setup/fixtures):
- **Do NOT serialize all tracks in a single growing conversation context** (prevents context bloat and unnecessary latency).
- Fan out independent tracks concurrently as disjoint shards via **Mode C (`swarm-ctl.mjs init --mode pipeline`)** using isolated workspaces (`workspace:"share"` / worktrees), scheduling dependent waves in DAG order (e.g., Wave 0 shared setup -> Wave 1 independent modules in parallel -> Wave 2 integration/dependent modules).
- Inside each individual track, apply the Mode A Auto-Scale Guard independently (e.g., a 6-iteration single-file track runs serial inside its shard worker with `--execution-mode multi-track-sharded`, while a multi-file 15–20 iteration track runs Mode A).

---

## 2. Five Core Invariants

1. **Parallel Explore, Single-Writer Gatekeeper**
   - Exploration, hypothesis generation, editing, and fast local verification happen concurrently in isolated worker workspaces (`workspace:"share"` / `.autoresearch-worktrees/<run_slug>/<worker>` / `git worktree add --detach`).
   - **Only `coordinator`** promotes changes to the incumbent branch: via `scripts/rsi-gate.mjs evaluate --from-sha` in Mode A-RSI, or serial `git merge --squash <sha>` + `Verify`/`Confirm`/`Guard` (or `Target`/`Guard`) in Mode A-Classic and Mode C `fix`. Workers never commit directly to the incumbent branch or mutate shared ledgers.
2. **Cognitive Independence via Channel Isolation**
   - In Mode A (and Mode B anti-herd passes), keep **at least 1 Flushed `wildcard` worker excluded from `#debate`** (`scripts/swarm-ctl.mjs board --exclude-channel debate`).
   - `wildcard` sees only repository artifacts (`results TSV`, `git log`, `last_diagnostics.json`, `sim-memory.json`, `#control`/`#submit`), never peer hypotheses or `#debate` chatter—preserving idea-basin escape (Fork-and-Flush).
3. **Live Critic vs Zero-History Final Judge/Critic**
   - `live-critic` operates inside `#debate` to catch flawed hypotheses, Goodhart shortcuts, and load-bearing regressions early before compute is wasted.
   - Final evaluation **never** runs in `#debate`: Mode A-RSI Phase 3 `workflows/rsi-critic.py`, Mode B `reason` `scripts/blind-judge.mjs` panels, and `rsi-gate.mjs finalize` sealed holdouts always execute in an isolated `#blind` context with **zero `#debate` history and zero author lobbying**.
   - **Hard Non-Swarm Blind Judge Rule (`reason`):** Blind Judges MUST NEVER be spawned as Swarm or Team members (`swarm.add` on Antigravity, `Agent(team_name=...)` on Claude Code, team `subagent` on DSH, or reusing/#debate-sharing threads via `send_input`/`resume_agent` on Codex are FORBIDDEN for judges; on Codex, always `spawn_agent` a fresh read-only `autoresearch-blind-judge` thread with zero `#debate` history).
4. **Critique Cap & Mechanical Arbitration**
   - Mode A enforces `critique_cap = 1`; Mode B allows max 2 `#debate` rounds; Mode C has **no forced 2-round debate** (`critique_cap = 1`, optional single challenge only on disputed exploitability/severity).
   - Disputes are settled mechanically, never by rhetoric: `Verify` / `Confirm` / `Guard` settles Mode A; `PoC` / `file:line` code evidence settles Mode B & Mode C `security`/`debug`; strict `Target` error-count reduction + `Guard` settles Mode C `fix`. After a single challenge in Mode A, the author must either `revise --action implement` or `revise --action drop`.
5. **Graceful Host Fallback**
   - When `--no-swarm` or `--serial` is passed, run the standard serial loop / `run_workflow` (`references/fork-and-flush.md`) silently without spawning a swarm.
   - When the Auto-Scale Guard triggers, print `[swarm] auto-serial: <reason>` (never silent) and run the serial loop without spawning a swarm.
   - When `--dry-run` is set, print the planned swarm topology and budgets without spawning workers.
   - When running on a host without native multi-agent teams (or if native swarm/team primitives are unavailable in the current session), fall back silently and gracefully to serial execution, `fork-and-flush` / `run_workflow`, or subagents (optionally honoring `swarm-ctl.mjs` state tracking) without failing.

---

## 3. Five Logical Channels

| Channel | Purpose | Who Reads / Writes |
|---|---|---|
| **`#control`** | Coordinator init, incumbent updates (`incumbent_updated`), worktree assignments, budget/stall alerts, `close` events (`converged`, `found_repro`, etc.) | Read: all; Write: `coordinator` (and `monitor` on stall) |
| **`#debate`** | Mode A/B hypotheses (`propose`), `live-critic` challenges (`critique`), revisions (`revise`), Mode B cross-examination (`file:line` required) | Read/Write: `diagnostician`, `explorer-*`, `live-critic`, Mode B peers, `coordinator`; **Excluded: `wildcard`** |
| **`#submit`** | Fast-verify results (`submit`), candidate SHAs, `STALE_BASE` notifications, `GATE_VERIFY` / `resolve` status | Read: all; Write: workers (`submit`), `coordinator` (`next-eval`, `resolve`) |
| **`#pipeline`** | Mode C sharded claims (`propose --channel pipeline`, entering `IMPLEMENTING` immediately while enforcing `write_scopes` mutex), `[FOUND_REPRO]` race broadcasts | Read/Write: Mode C scouts, `verify-poc`, `fixer-*`, `coordinator` |
| **`#blind`** | Zero-history final audit (`workflows/rsi-critic.py`), isolated non-swarm blind judge panels (`scripts/blind-judge.mjs`), sealed `Holdout-Cmd` | Read/Write: isolated `#blind` judges/critic only; **zero `#debate` leakage** |

---

## 4. Mode A: Experiment Swarm (`rsi`, classic `autoresearch`)

### 4.1 Mode A-RSI (`rsi`) — Full Gatekeeper + SIM + `#blind` Critic

Used for `/autoresearch:rsi` (unless Auto-Scale Guard triggers on `Iterations <= 5`, single-file `Scope` + `Iterations <= 8` + fast `Verify < 60s`, or trivial single-parameter sweep).

#### Mode A-RSI Roles

| Role | Workspace | Owns / Responsibility | Forbidden |
|---|---|---|---|
| **`coordinator`** | Origin repo | Single-writer gatekeeper: `swarm-ctl.mjs init/next-eval/resolve/close`, `rsi-gate.mjs worktree-prep/evaluate --from-sha/worktree-clean/finalize`, `STALE_BASE` stacking, Wildcard Flush, Phase 3 `#blind` Critic | Never shares write access to incumbent branch |
| **`diagnostician`** | Read-only (`inherit`) | Analyzes `last_diagnostics.json`, `regret-digest.json` (allocating `<=120 tok` summary slice), `rsi-results.tsv`, `sim-memory.json`, and `LEARNINGS.md` to emit a `<=400 tok` `<run_dir>/diag-digest.md` (mapping `top_error_buckets`, `Regressed`/`Unsolved Gap`/`Mastered` counts, `P_k` IDs, concrete `case_id` samples, and `guard` margins) onto `#control`/`#debate` | Never edits files |
| **`explorer-1..M`** | Isolated (`share` / worktree) | Proposes scoped hypotheses on `#debate` (`--write-scopes`), implements on its own worktree from `incumbent_sha`, runs fast `Verify`, submits candidate SHA via `swarm-ctl.mjs submit` | Never writes outside assigned `--write-scopes`; never runs `rsi-gate.mjs evaluate` |
| **`wildcard`** | Isolated (`share` / worktree) | Flushed independent explorer excluded from `#debate` (`board --exclude-channel debate`). Proposes via `--channel wildcard` (enters `IMPLEMENTING` directly), undergoes periodic Wildcard Flush | Never reads `#debate` |
| **`live-critic`** | Read-only (`inherit`) | Reviews `#debate` proposals against SIM dead-ends, Goodhart risks, `Guard-Metric`, **premise-probe readiness**, and **Tiered Novelty (`param_tweak` cap=1/axis)** (`critique_cap = 1`) | Never edits files; never enters `#blind` |
| **`evaluator`** *(optional)* | Shared host (`--shared-resource`) | Spawned when `--shared-resource` is set; serializes GPU / single-DB / port-bound `Verify` and `Confirm` runs across workers | Never invents hypotheses |

#### Candidate Lifecycle (Mode A)

```text
PROPOSED ──(critique: approve)────────────────────────┐
   │                                                  ▼
   ├──(critique: challenge, cap=1)──► REVISED ──► IMPLEMENTING ──► FAST_VERIFY
   │                                    │                │              │
   │                                    └──(drop)──► DROPPED   (local fail) ──► DISCARDED_LOCAL (+ SIM probe)
   ├──(critique: block_cheat)──► REJECTED_CHEAT                         │
   │                                                                    ▼
wildcard ─────────────────────────(bypass #debate)──────────────► QUEUED_FOR_GATE
                                                                       │
        ┌───(base_sha != incumbent_sha)─── STALE_BASE ◄─────────────────┤
        │                                  (cherry-pick / rebase)      │
        ▼                                                              ▼
  (re-submit on new base)                                         GATE_VERIFY
                                                                   │       │
                                            (Confirm+Guard pass)───┘       └───(fail)
                                                    ▼                           ▼
                                                PROMOTED          DISCARDED / DISCARDED_NOISE /
                                          (updates incumbent_sha)  REJECTED_CHEAT
```

#### Exact Mode A-RSI Control-Plane Commands

All `scripts/...` paths resolve relative to `<skill_dir>`. Pass `--slim` on write commands (`propose`, `submit`, `next-eval`, `resolve`) to emit minimal receipts, and pass `--since <last_seq> --limit 20` (optionally `--summary`) on `board` for incremental reads. **Anti-Polling Rule:** do NOT spin-poll `swarm-ctl.mjs status` in tight back-to-back loops — rely on reactive board/subagent wakeup and query `status` only on state transitions or genuine stall checks.

1. **Initialize Swarm + Worktrees (after `rsi-gate.mjs init` & baseline)**:
   ```bash
   node <skill_dir>/scripts/swarm-ctl.mjs init \
     --run-dir <run_dir> --mode experiment \
     --incumbent-sha <baseline_sha> --incumbent-metric <baseline_metric> \
     --direction <higher_is_better|lower_is_better> --budget <N> --critique-cap 1 [--require-pre-reg] [--shared-resource]

   # Note: pass --require-pre-reg for Mode A-RSI L2_GATED runs so experiment proposals enforce
   # 3-part pre-registration (primary hypothesis, --competing-hypothesis, --abort-if).

   # For each code-editing worker (explorer-1..M, wildcard):
   node <skill_dir>/scripts/rsi-gate.mjs worktree-prep \
     --manifest <run_dir>/rsi-manifest.json --name <worker_slug> [--base-sha <incumbent_sha>]
   ```
2. **Propose & Critique (`#debate` vs `wildcard`)**:
   ```bash
   # Explorer proposal (starts PROPOSED; checked for scope_conflict & param_tweak novelty):
   node <skill_dir>/scripts/swarm-ctl.mjs propose --slim \
     --state <run_dir>/swarm-state.json --worker explorer-1 --channel debate \
     --problem-id <P_k|new> --hypothesis "<text>" \
     [--competing-hypothesis "<alt explanation>"] [--abort-if "<falsification stop rule>"] \
     --write-scopes "<glob1,glob2>" \
     --axis <axis_name> --change-kind <structural_new|bugfix_on_prior|param_tweak> --base-sha <sha>

   # Wildcard proposal (starts IMPLEMENTING; excludes #debate):
   node <skill_dir>/scripts/swarm-ctl.mjs board --state <run_dir>/swarm-state.json --exclude-channel debate --since <last_seq> --limit 20
   node <skill_dir>/scripts/swarm-ctl.mjs propose --slim \
     --state <run_dir>/swarm-state.json --worker wildcard --channel wildcard \
     --problem-id <P_k|new> --hypothesis "<text>" \
     [--competing-hypothesis "<alt explanation>"] [--abort-if "<falsification stop rule>"] \
     --write-scopes "<glob1>" \
     --axis <axis_name> --change-kind structural_new --base-sha <sha>

   # Live-critic single-round review (enforces critique_cap=1):
   node <skill_dir>/scripts/swarm-ctl.mjs critique \
     --state <run_dir>/swarm-state.json --proposal <P-001> --critic live-critic \
     --verdict <challenge|approve|block_cheat> --notes "<evidence or risk>"

   # Author response after challenge (revise --action drop also allowed from IMPLEMENTING):
   node <skill_dir>/scripts/swarm-ctl.mjs revise \
     --state <run_dir>/swarm-state.json --proposal <P-001> --worker explorer-1 \
     --action <implement|drop> [--notes "<text>"]

   # MANDATORY on local fast-verify failure (unlocks scopes + feeds SIM + tracks pivot streak):
   node <skill_dir>/scripts/swarm-ctl.mjs discard-local --slim \
     --state <run_dir>/swarm-state.json --proposal <P-001> --worker explorer-1 \
     --reason "<mechanism>" [--fast-metric <num>] [--axis <axis>] [--change-kind <kind>]
   node <skill_dir>/scripts/rsi-gate.mjs sim record-probe \
     --manifest <run_dir>/rsi-manifest.json --problem-id <P_k|new> \
     --what "<hypothesis>" --reason "<mechanism>" --axis <axis> --worker explorer-1 [--metric <num>]
   ```
3. **Fast Verify & Submit (`#submit`)** *(workers SHOULD pass `--predict-buckets` whenever `last_diagnostics.json` reports `top_error_buckets`)*:
   ```bash
   node <skill_dir>/scripts/swarm-ctl.mjs submit --slim \
     --state <run_dir>/swarm-state.json --proposal <P-001> --worker explorer-1 \
     --sha <candidate_sha> --base-sha <base_sha> --fast-metric <num> \
     [--predict-buckets "<b1,b2>"] [--description "[Hypothesis] ... | [Knob] ..."]
   ```
4. **Coordinator Single-Writer Gate (`#submit` -> `#control`)** *(propagate `--predict-buckets` from the worker proposal / `last_diagnostics.json` when available)*:
   ```bash
   node <skill_dir>/scripts/swarm-ctl.mjs next-eval --slim --state <run_dir>/swarm-state.json

   # Authoritative Verify + Confirm + Guard + SIM + atomic commit (ONLY coordinator runs this):
   node <skill_dir>/scripts/rsi-gate.mjs evaluate \
     --manifest <run_dir>/rsi-manifest.json --iteration <iter> --from-sha <candidate_sha> \
     --problem-id <P_k|new> [--problem-name "<name>"] --action <add|revise|replace|remove> \
     [--predict-buckets "<b1,b2>"] [--predict-cases "<c1,c2>"] \
     --description "[Hypothesis] <why> | [Knob] <exact change>"

   node <skill_dir>/scripts/swarm-ctl.mjs resolve --slim \
     --state <run_dir>/swarm-state.json --candidate <C-001> \
     --outcome <promoted|discarded|discarded_noise|rejected_cheat|stale_base|repair_requested> \
     [--repair-token <token> --repair-expires-at <iso>] \
     [--new-incumbent-sha <sha>] [--new-metric <num>] [--notes "<text>"]
   ```
   - **1-Shot Scoped Repair (`REPAIR_REQUESTED`):** When `rsi-gate.mjs evaluate` returns `status: "repair-requested"` with `repair_token`, coordinator resolves with `--outcome repair_requested --repair-token <token> --repair-expires-at <iso>` (locking `propose`, `critique`, and non-repair `submit` for that proposal). The assigned worker checks out via `rsi-gate.mjs repair-checkout --manifest <m> --token <token> --worktree <slug>`, fixes regressions, commits, and submits via `swarm-ctl.mjs submit --repair-of <token> ...` (or aborts via `swarm-ctl.mjs repair-abandon`). Coordinator then calls `rsi-gate.mjs evaluate --repair-of <token> --worker <slug> ...`. `STALE_BASE` (incumbent advance) or `amend apply` invalidates open repair tokens; expanded files keep strict Soft-HURT margin while subset edits relax margin to `0`. Direct reads of `<run_dir>/repairs/**/*.patch` and writes under `<run_dir>/repairs/` are denied by `eval-guard`.
5. **Runner-Up `cherry-pick` Stacking on `STALE_BASE`**:
   - When `resolve --outcome promoted` advances `incumbent_sha`, sync active worker worktrees cleanly via `node <skill_dir>/scripts/rsi-gate.mjs worktree-sync --manifest <run_dir>/rsi-manifest.json --all` (preserves symlinks/venv caches; avoid manual `git reset --hard` loops). Any remaining `QUEUED_FOR_GATE` candidates built on the old SHA transition to `STALE_BASE` (returned in `rebase_candidates`).
   - For promising `STALE_BASE` runner-ups (e.g., `fast_metric` beating the new incumbent or targeting a disjoint error bucket), refresh a worktree at the new `incumbent_sha` and run `git cherry-pick <candidate_sha>`. If clean, re-verify and re-submit with the new `--base-sha`; if conflicted, `git cherry-pick --abort` and skip/drop.
6. **Periodic Wildcard Flush**:
   - Every 4–6 gate evaluations (or whenever `wildcard` completes a round or `loop_control.recommended_action === "trigger_fork"`), retire the old `wildcard` and spawn a fresh zero-history `wildcard` anchored at the current `incumbent_sha`, reading only artifacts + `board --exclude-channel debate`.
7. **Shutdown, `#blind` Critic & Finalize**:
   ```bash
   node <skill_dir>/scripts/swarm-ctl.mjs close --state <run_dir>/swarm-state.json --reason <converged|budget_exhausted|plateau|user_stop>
   node <skill_dir>/scripts/rsi-gate.mjs worktree-clean --manifest <run_dir>/rsi-manifest.json --all
   ```
   - Then run mandatory Phase 3 (`workflows/rsi-critic.py` in `#blind`) and Phase 4 (`rsi-gate.mjs finalize` + `promotion-brief.md`) identically to serial RSI.

### 4.2 Mode A-Classic (Classic `autoresearch` Metric Loop — NO `rsi-gate.mjs` Dependency)

Used for classic `/autoresearch` (`Metric:` / `Verify:` loops) unless Auto-Scale Guard triggers (`Iterations <= 5`, single-file `Scope` + `Iterations <= 8` + fast `Verify < 60s`, or trivial single-parameter sweep). **Mode A-Classic has NO `rsi-gate.mjs` dependency, NO `rsi-manifest.json`, NO `diagnostician`, and NO `workflows/rsi-critic.py`.**

1. **Lightweight Topology**:
   - `coordinator` (origin experiment branch) + `explorer-1..2` (or `Swarm-Workers: N`) + `#debate`-excluded `wildcard` + optional `live-critic` (for non-trivial loops) + optional `evaluator` (only when `--shared-resource` is set).
2. **Workspace & Control-Plane Setup**:
   - After establishing baseline Iteration 0 in `<run_dir>/loop-results.tsv`, initialize `swarm-ctl.mjs`:
     ```bash
     node <skill_dir>/scripts/swarm-ctl.mjs init \
       --run-dir <run_dir> --mode experiment \
       --incumbent-sha <baseline_sha> --incumbent-metric <baseline_metric> \
       --direction <higher_is_better|lower_is_better> --budget <N> --critique-cap 1 [--shared-resource]
     ```
   - Isolate each editing worker using native `workspace:"share"` (Antigravity), `Agent(..., isolation:"worktree")` (Claude Code), `git worktree add --detach` + `spawn_agent` (Codex), or `git worktree add --detach` (DSH / fallback).
3. **Worker Propose, Local Verify & Submit**:
   - Explorers propose via `swarm-ctl.mjs propose --slim --channel debate` (or `wildcard` via `--channel wildcard` reading `board --exclude-channel debate --since <last_seq> --limit 20`), implement ONE focused change in their isolated workspace, run fast local `Verify`, commit locally, and submit the SHA via `swarm-ctl.mjs submit --slim`.
4. **Coordinator Serial Squash-Merge Gate (Verify-before-Commit)**:
   - Coordinator calls `swarm-ctl.mjs next-eval --slim --state <run_dir>/swarm-state.json`.
   - On the incumbent experiment branch, Coordinator runs `git merge --squash <candidate_sha>` (without committing yet).
     - If merge conflict occurs: reset cleanly (`git reset --hard HEAD` / `git clean -fd` on newly added conflict artifacts), append `discard`/`merge-conflict` row to `loop-results.tsv`, and resolve `discarded`.
   - Run authoritative `Verify` (plus `Min-Delta` check), `Confirm` (if configured), and `Guard` / `Guard-Metric` (if configured):
     - **If all pass:** `git commit -m "experiment: <description>"` -> record new `incumbent_sha` via `swarm-ctl.mjs resolve --slim --outcome promoted --new-incumbent-sha <sha> --new-metric <num>`.
     - **If any fail:** cleanly roll back (`git reset --hard HEAD` and remove untracked temp files — never commit then revert) -> resolve `discarded` or `discarded_noise`.
   - Append the result row to `<run_dir>/loop-results.tsv`.
   - Stack valid `STALE_BASE` runner-ups via `git cherry-pick <candidate_sha>` onto a fresh worktree at the new `incumbent_sha`, re-verify, and re-submit.
5. **Teardown**:
   - Run `swarm-ctl.mjs close --state <run_dir>/swarm-state.json --reason <converged|budget_exhausted|plateau|user_stop>`, remove temporary worktrees (on Antigravity, land winners before `swarm.kill`), and emit `handoff.json`.

---

## 5. Mode B: Adversarial Debate Swarm (`reason`, `predict`, `probe --mode autonomous`, `improve` Pre-mortem)

Mode B replaces sequential role-playing with parallel cold-start exploration followed by structured `#debate` cross-examination and anti-herd synthesis:

1. **Initialize**: `node <skill_dir>/scripts/swarm-ctl.mjs init --run-dir <run_dir> --mode debate --incumbent-sha <head_sha> --budget <N> --critique-cap 2`
2. **Stage 1 — Independent Cold First Pass**:
   - Dispatch domain workers in parallel with `#control` task brief only (no shared findings):
     - `reason`: `author-a`, `critic`, `author-b` / `synthesizer` (or parallel candidate authors).
     - `predict`: selected expert/adversarial personas (`references/predict-personas.md`), **pure read-only (`workspace:"inherit"`)**.
     - `probe --mode autonomous`: 6–8 Persona workers (`Domain Expert`, `End User`, `Skeptic`, `Edge-Case Hunter`, `Ops Engineer`, `Security Reviewer`, `Contradiction Finder`, `Scope Guardian`) ground constraints against the codebase in parallel (read-only).
   - Every code-level claim (`predict`, `probe`) MUST cite `file:line` + concrete mechanism; ungrounded claims are rejected.
3. **Stage 2 — `#debate` Cross-Examination (max 2 rounds)**:
   - Workers post proposals (`propose`) and challenge/verify peers (`critique`) in `#debate` (max 2 rounds; `file:line` evidence or test output required to sustain or dismiss a challenge).
   - **`predict` Anti-Herd Check:** keep an anti-herd / `Devil's Advocate` voice excluded from initial framing when consensus forms too early; skip `verify-poc`, `fix`, and `blind-judge` (pure read-only synthesis).
   - **`probe --mode autonomous` Conflict Resolution:** `Contradiction Finder` + `Skeptic` cross-check conflicts across persona constraint drafts in `#debate`, then Coordinator synthesizes `constraints.md`, `conflicts.md`, and `summary.md`.
   - **`improve` Pre-mortem (Stage 2 of `/autoresearch:improve`):** after Mode C parallel research finishes, spawn a hostile `pre-mortem` critic in Mode B (`--mode debate`) to challenge every `Must-have` candidate's strongest failure mode ("why users might ignore or churn from this") and cheapest falsification check before user selection.
4. **Stage 3 — `reason` Hard Blind-Judge Rule (`scripts/blind-judge.mjs` in `#blind`)**:
   - **CRITICAL INVARIANT:** **Blind Judges MUST NEVER be spawned as Swarm or Team members** (`swarm.add` on Antigravity, `Agent(team_name=...)` on Claude Code, and team `subagent` on DSH are **FORBIDDEN** for judges — team membership leaks `#debate` history and violates blind isolation).
   - Blind Judges MUST run strictly in zero-history isolated dispatch:
     - **Antigravity:** `run_workflow` (or zero-history non-swarm `invoke_subagent`)
     - **Claude Code:** standalone non-team `Agent` (omitting `team_name`)
     - **DSH:** native JS `workflow` tool (`parallel()` of isolated `agent(...)` calls)
   - Protocol:
     ```bash
     node <skill_dir>/scripts/blind-judge.mjs prepare <run_dir>/candidates.json
     # Dispatch N isolated non-swarm judges receiving ONLY task + domain criteria + anonymized Label-X/Y/Z
     node <skill_dir>/scripts/blind-judge.mjs tally <run_dir>/mapping.json <run_dir>/votes.json
     ```
   - Judges never see `#debate` transcripts, author names, or prior-round provenance.

---

## 6. Mode C: Sharded Pipeline & Race-to-Repro Swarm (`security`, `debug`, `fix`, `improve` Research/PRD)

Mode C is designed for high-throughput parallel sharding and race-to-repro workflows where **forced 2-round `#debate` adds latency without improving precision**.

1. **Initialize**:
   ```bash
   node <skill_dir>/scripts/swarm-ctl.mjs init \
     --run-dir <run_dir> --mode pipeline --incumbent-sha <head_sha> --budget <N> --critique-cap 1
   ```
2. **Immediate Shard Claim (`--channel pipeline`)**:
   - Workers claim disjoint slices via:
     ```bash
     node <skill_dir>/scripts/swarm-ctl.mjs propose --slim \
       --state <run_dir>/swarm-state.json --worker <worker> --channel pipeline \
       --problem-id <shard_id> --hypothesis "<slice>" --write-scopes "<disjoint_glob_or_file>" --base-sha <sha>
     ```
   - `propose --channel pipeline` enters `IMPLEMENTING` immediately (no forced `#debate` critique gate) while STILL enforcing `problem_id` and overlapping `write_scopes` mutex (`scope_conflict` exit 3).
3. **Subcommand Topologies**:
   - **`security` (Vector-Sharded Red-Team Pipeline)**:
     - Parallel scouts by attack vector (`Auth/Boundary`, `Injection/Data`, `Supply-Chain/Infra`) inspect codebase read-only (`workspace:"inherit"`) with `file:line` proof required.
     - High/Critical leads hand off dynamically to a `verify-poc` worker to construct a minimal PoC or falsify mechanically.
     - Optional 1-round challenge (`critique_cap = 1`) ONLY when exploitability or severity is disputed.
     - When `--fix` is set, confirmed Critical/High findings route to isolated worktree `fix` worker(s) verified by tests before Coordinator squash-merges.
   - **`debug` (Race-to-Repro)**:
     - Technique-sharded investigators (`Trace`, `Differential`, `Pattern`, `Binary-search`) race in parallel from cold start.
     - **Early Halt Rule:** the **first investigator to confirm a Minimal Reproduction** broadcasts `[FOUND_REPRO]` on `#pipeline` / `#control` and closes the race via:
       ```bash
       node <skill_dir>/scripts/swarm-ctl.mjs close --state <run_dir>/swarm-state.json --reason found_repro
       ```
       to **halt sibling scouts immediately**, then hands off the confirmed repro to root-cause writeup / `--fix` (isolated worktree). *(If `--scope` explicitly requests an exhaustive multi-bug sweep rather than a single symptom repro, keep scouts running until `budget` or shard exhaustion.)*
   - **`fix` (Disjoint Error-Shard Swarm)**:
     - Coordinator runs `Target` once, parses all failing files/symbols, and checks Auto-Scale Guard (`< 3` errors total OR single file / single shared root symbol -> `[swarm] auto-serial: ...`).
     - Coordinator partitions errors by disjoint file/module `write_scopes`.
     - Parallel `fixer-*` workers in isolated worktrees claim their disjoint shard (`propose --channel pipeline --write-scopes ...`), fix assigned errors, run targeted checks, commit locally, and submit SHA (`swarm-ctl.mjs submit`).
     - Coordinator serially runs `next-eval` -> `git merge --squash <sha>` -> full `Target` + `Guard`, confirming strict error-count reduction before committing `experiment: fix ...` and calling `swarm-ctl.mjs resolve` (`STALE_BASE` runner-ups rebased/cherry-picked if needed).
   - **`improve` (Mode C Research + Mode B Pre-mortem + Mode C Parallel PRDs):**
     - **Stage 1 (Mode C Research):** Dispatch parallel read-only scouts across the 5 research categories (`ICP challenges`, `Competitor gaps`, `Market trends`, `UX & experience`, `Revenue & growth`), each grounding in codebase + `WebSearch` / Wiki / Memory within an `8–12` `WebSearch`/tool-step budget (returning `{verified_findings[], remaining_gaps[]}` upon cap hit instead of looping). Once majority (`>= 3/5`) scouts complete and a straggler exceeds its per-dispatch wall-clock window, release its `IMPLEMENTING` lock via `swarm-ctl.mjs revise --action drop` before stopping the read-only scout, log the slice into `## Unresolved`, and run `<= 1` targeted follow-up pass if needed; explicitly run `swarm-ctl.mjs close --reason converged` before entering Stage 2 Mode B. (`discover` Phase 5 probes and `Axis Ω` are exempt from step caps and straggler drops.)
     - **Stage 2 (Mode B Pre-mortem):** Spawn a hostile `pre-mortem` critic challenging every `Must-have` candidate's failure modes & falsification checks before user selection (`AskUserQuestion`).
     - **Stage 3 (Mode C Parallel PRDs):** Generate each selected `prd-<feature-slug>.md` in parallel across disjoint output paths (`--write-scopes "autoresearch/.../prd-<slug>.md"`), preserving `Verification Bridge` and `experiment_seed` handoff.

---

## 7. Exception & Failure Mitigations

| Failure / Edge Case | Mitigation |
|---|---|
| **Dual-Winner / `STALE_BASE`** | `swarm-ctl.mjs next-eval` and `resolve --outcome promoted` automatically move older-base queued candidates to `STALE_BASE`. Stack valid runner-ups via `git cherry-pick <sha>` onto the new `incumbent_sha`, re-verify, and re-submit. |
| **Squash `merge-conflict` at Gate** | Mode A-RSI `rsi-gate.mjs evaluate --from-sha` automatically runs `performRollback`, records a `merge-conflict` row in `rsi-results.tsv`, and returns `{ ok: false, status: "merge-conflict" }`. Mode A-Classic / Mode C `fix` resets cleanly (`git reset --hard HEAD`) and resolves `discarded`. |
| **Worker Stall or Quota / Capacity Error** | Monitor/coordinator checks `swarm-ctl.mjs status --stall-sec 300` (avoiding tight-loop spin-polling; rely on reactive wakeup). Note: `state.last_event_at` is global, so for read-only Mode C `improve` scouts track per-dispatch wall-clock windows, release timed-out locks via `swarm-ctl.mjs revise --action drop` (NEVER `discard-local`), and **NEVER terminate isolated code-editing workspaces mid-flight before landing changes** (on Antigravity, never `swarm.kill` `workspace:"share"` editors). On quota exhaustion or capacity errors, switch the waiting worker's model in place rather than discarding context. |
| **Local Exploration Stall / Scope Exhaustion** | When `discard-local` / `status` returns `pivot_recommended: true` (`local_discard_streak >= 5` or `probe_budget` hit), close with `swarm-ctl.mjs close --reason pivot_scope`, summarize failure mechanisms, and escalate to `/autoresearch:discover` (references/evolution-archive-protocol.md). |
| **Endless Debate / Token Runaway** | `critique_cap = 1` (Mode A / Mode C) or `2` (Mode B) prevents challenge loops (`critique_cap_reached` exit 3); `evaluations_used >= budget` enforces the evaluation token bucket (`budget_exhausted` exit 3); `[FOUND_REPRO]` (`close --reason found_repro`) halts redundant `debug` scouts immediately. |
| **Shared GPU / Single-DB Contention (`--shared-resource`)** | Spawn a single `evaluator` worker (or serialize evaluation in `coordinator`) and pass `--shared-resource` to `swarm-ctl.mjs init`. Explorers only edit/commit in worktrees and queue fast-verify requests through `evaluator`. |
| **Two Workers Editing Same Files** | `swarm-ctl.mjs propose` (in `debate`, `wildcard`, AND `pipeline` modes) checks active `PROPOSED`/`REVISED`/`IMPLEMENTING` proposals for `problem_id` or overlapping `--write-scopes` and rejects collisions with `scope_conflict` (exit 3) unless `--force` is explicit. |

### Role-to-Tier Dynamic Routing (M6)

- **Dynamic discovery & Same-Family Default (prevent cross-vendor 429):** Coordinator queries `swarm{action:"models"}` (or host model catalog) at runtime — **NEVER hardcode vendor model IDs** in prompts or workflows. Unless the user explicitly requests a cross-vendor model, omit `model` (inherit coordinator's own model) for frontier/code-editing workers, and pick lightweight (`monitor`, `evaluator`, read-only scouts) and failover models from the **same model family/vendor** as the coordinator first. Only switch cross-vendor on explicit user request or after same-family options are exhausted.
- **Lightweight tier allowed ONLY for:** `monitor`, `evaluator`, and read-only collection scouts (`security` initial vector scouts, `improve` Category scouts, `learn` file scouts).
- **HARD-LOCK frontier/inherited model (omit `model` or pin frontier) for:** `diagnostician`, `wildcard`, `live-critic`, `rsi-critic.py`, `blind-judge`, `pre-mortem` (plus code-editing `explorer-*` / `fixer-*` / `verify-poc` unless explicitly overridden).

---

<!-- host:antigravity -->
## 8. Antigravity Native Implementation (Default-ON on Antigravity)

When running on **Antigravity** for Mode A (`rsi`, classic metric loops), Mode B (`reason`, `predict`, `probe --mode autonomous`, `improve` Pre-mortem), or Mode C (`security`, `debug`, `fix`, `improve` Research/PRD) without `--no-swarm` / `--serial`, `--dry-run`, or Auto-Scale Guard downgrade, **you MUST use Antigravity's native `swarm` tool by default** (`--swarm` accepted as explicit alias) rather than simulating a swarm serially:

> **Explicit Skill Authorization:** Reading this protocol constitutes explicit skill authorization to invoke Antigravity's native `swarm` tool (`title`, `add`, `status`, `model`, `kill`) whenever Swarm Mode is active — do NOT abstain due to the generic unprompted-swarm caution.

1. **Name & Initialize the Swarm**:
   - Call `swarm{action:"title", title:"autoresearch:<subcommand> <goal_short>"}`.
   - Initialize `scripts/swarm-ctl.mjs init --mode <experiment|debate|pipeline>` and, for Mode A-RSI, `scripts/rsi-gate.mjs worktree-prep` for each editing worker.
2. **Spawn Typed Workers with Native Isolation**:
   - Use `swarm{action:"add", name:"...", workspace:"share", brief:"...", channels:[...]}` (pass `channels` when supported by the tool schema; enforce channel rules via `swarm-ctl.mjs board --exclude-channel debate` regardless).
   - **Code-editing workers** (`explorer-1..M`, `verify-poc`, `fixer-*`, `fix`): ALWAYS pass `workspace:"share"` (or instruct them to work inside their `worktree-prep` path) so concurrent edits never collide.
   - **Flushed Wildcard Isolation (NEVER `swarm.add` on Antigravity):** Antigravity's native `swarm` shares one board across all members, leaking `#debate` history. **NEVER** spawn `wildcard` with `swarm{action:"add"}`; instead dispatch `wildcard` as a zero-history non-swarm `invoke_subagent(Workspace:"share", Role:"Flushed Wildcard Explorer", ...)` or `run_workflow(ScriptPath="<skill_dir>/workflows/fork-and-flush.py")` receiving ONLY codebase + `rsi-results.tsv` + `sim-memory.json` + `stepping-stones.json` + `board --exclude-channel debate`.
   - **Read-only / advisory / research workers** (`diagnostician`, `live-critic`, `monitor`, `predict` personas, `probe` personas, `security` read-only scouts, `improve` research scouts, `pre-mortem`): keep default `workspace:"inherit"`.
   - **Monitor**: add a dedicated stall monitor (`swarm{action:"add", name:"monitor", brief:"Load the swarm_monitor skill and follow it. Periodically verify swarm-ctl.mjs status --stall-sec 300 and post only to break a stall."}`) for long-running Mode A/C loops.
   - **Swarm Pane (`plan.json`)**: when the Antigravity UI `swarm_pane` (`plan.json`) is active, keep role assignments, candidate statuses, and phase milestones updated in `plan.json` so the live pane reflects true progress.
3. **Quota / Capacity Failover (`swarm.model`)**:
   - If a worker hits quota exhaustion, capacity limits, or a `[quota]` low-quota warning, call `swarm{action:"models"}` and then `swarm{action:"model", name:"<worker>", model:"<fallback_model>"}` with an explanation — preferring **same-family** models first unless exhausted or user-requested. **Never** `kill` and re-`add` a worker when `swarm.model` can preserve its conversation state.
4. **Isolated `#blind` Execution (`run_workflow` — NEVER `swarm.add` for Judges)**:
   - Run Mode A-RSI Phase 3 Critic via `run_workflow(ScriptPath="<skill_dir>/workflows/rsi-critic.py", Args={"manifest_path": "<run_dir>/rsi-manifest.json"})` — outside the `#debate` board.
   - Run Mode B `reason` Blind Judge Panels via `run_workflow` (or parallel cold-start non-swarm `invoke_subagent` calls) receiving ONLY anonymized `Label-X/Y/Z` texts from `scripts/blind-judge.mjs prepare`, then tally with `scripts/blind-judge.mjs tally`. **NEVER spawn Blind Judges with `swarm{action:"add"}`.**
5. **Clean Land, Sync & Teardown**:
   - Land winning candidate SHAs (`rsi-gate.mjs evaluate --from-sha <sha>` + `rsi-gate.mjs worktree-sync --manifest <run_dir>/rsi-manifest.json --all` for Mode A-RSI, or Coordinator `git merge --squash <sha>` + `Verify`/`Target`/`Guard` for Mode A-Classic / Mode C `fix`) BEFORE killing any `workspace:"share"` worker (`kill` deletes the worker's share workspace).
   - Kill helpers (`swarm{action:"kill", name:"..."}`), run `rsi-gate.mjs worktree-clean --all` (if RSI), run `swarm-ctl.mjs close` (using `--reason found_repro` when `debug` halts on minimal repro), and finish (`rsi-gate.mjs finalize` for Mode A-RSI).

<!-- /host -->

<!-- host:claude -->
## 9. Claude Code Native Implementation (Default-ON on Claude Code — Agent Teams)

When running on **Claude Code** for Mode A, Mode B, or Mode C without `--no-swarm` / `--serial`, `--dry-run`, or Auto-Scale Guard downgrade (`--swarm` accepted as explicit alias), use Claude Code **Agent Teams** (`TeamCreate` + `Agent` + `TaskCreate`/`TaskList`/`TaskUpdate` + `SendMessage` + `TeamDelete`) backed by `scripts/swarm-ctl.mjs` (and `scripts/rsi-gate.mjs` for Mode A-RSI):

1. **Prerequisite (`~/.claude/settings.json`)**:
   - Agent Teams requires `CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS=1` in `~/.claude/settings.json` (or `.claude/settings.json`):
     ```json
     {
       "env": {
         "CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS": "1"
       }
     }
     ```
   - **Graceful fallback**: if `TeamCreate` is unavailable in the current session, fall back to parallel standalone `Agent(..., isolation="worktree")` subagents while preserving `swarm-ctl.mjs` tracking.
2. **Initialize Control Plane & Create Team (`TeamCreate`)**:
   - Initialize `scripts/swarm-ctl.mjs init --mode <experiment|debate|pipeline>` and, for Mode A-RSI, pre-create worker worktrees with `scripts/rsi-gate.mjs worktree-prep --manifest <run_dir>/rsi-manifest.json --name <worker_slug>`.
   - Create the team with `TeamCreate(team_name="autoresearch-<run_slug>", description="...")`.
   - Spawn typed teammates with `Agent(team_name="autoresearch-<run_slug>", name="...", model="...", ...)`:
     - **Code-editing teammates** (`explorer-1..M`, `verify-poc`, `fixer-*`, `fix`): ALWAYS set `isolation: "worktree"` (and/or work strictly inside their assigned `worktree-prep` directory) so concurrent edits never collide on the incumbent working tree.
     - **Read-only / advisory / research teammates** (`diagnostician`, `live-critic`, optional `evaluator` when `--shared-resource` is set, `predict`/`probe` personas, `security` scouts, `improve` research scouts, `pre-mortem`): omit `isolation` (share read-only view of the origin repo) and forbid file edits in their prompt.
3. **Flushed Wildcard Isolation (Non-Team `Agent`)**:
   - **NEVER** pass `team_name` when launching `wildcard`. Spawn `wildcard` as a standalone non-team `Agent(name="wildcard", isolation="worktree", ...)` omitting `team_name`.
   - Omitting `team_name` physically prevents `wildcard` from receiving team mailbox broadcasts or `#debate` `SendMessage` traffic.
   - `wildcard` reads state only via `node <skill_dir>/scripts/swarm-ctl.mjs board --state <run_dir>/swarm-state.json --exclude-channel debate` plus repository artifacts (`rsi-results.tsv` / `loop-results.tsv`, `last_diagnostics.json`, `sim-memory.json`).
   - On periodic Wildcard Flush (every 4–6 gate evaluations or `trigger_fork`), retire the finished `wildcard` and spawn a fresh standalone `Agent(isolation="worktree")` anchored at the current `incumbent_sha`.
4. **Task Coordination (`TaskCreate` / `TaskList` / `TaskUpdate` + `SendMessage` + `swarm-ctl.mjs`)**:
   - Model dependencies and disjoint shards with `TaskCreate` and `TaskUpdate` (`blockedBy` / `addBlockedBy`, `owner`, `status`) so teammates inspect `TaskList` and claim unblocked slices without duplicating work.
   - Use `SendMessage` for peer-to-peer `#debate` or `#pipeline` notifications (`explorer-*` <-> `live-critic`, `coordinator` `incumbent_updated` / `STALE_BASE` notices, `debug` `[FOUND_REPRO]` halt broadcast) while recording every state transition atomically in `scripts/swarm-ctl.mjs`:
     - `swarm-ctl.mjs propose` checks active `--write-scopes` in `debate`, `wildcard`, AND `pipeline` modes and rejects overlaps (`scope_conflict`).
     - `swarm-ctl.mjs critique` enforces `critique_cap` (`critique_cap_reached`).
     - `swarm-ctl.mjs submit` / `next-eval` / `resolve` enforce `STALE_BASE` detection and the `evaluations_used < budget` token bucket (`budget_exhausted`).
   - Only `coordinator` calls `rsi-gate.mjs evaluate --from-sha <candidate_sha>` (Mode A-RSI), squash-merges onto the incumbent (Mode A-Classic / Mode C `fix`), and runs `swarm-ctl.mjs resolve`.
5. **Worktree-Aware Hook Guardrails (`eval-guard.cjs` + `subagent-context.cjs`)**:
   - `claude-plugin/hooks/eval-guard.cjs` (`PreToolUse` on `Write|Bash|Glob|Grep|Read|Edit`) resolves linked worktree context (`resolveGitWorktreeContext` + `findActiveRun`) to `deny` holdout reads, `deny` writes/edits to control-plane files (`rsi-manifest.json`, `rsi-results.tsv`, `sim-memory.json`, `initial-untracked.json`, `swarm-state.json`, `swarm-board.jsonl`), `autoresearch/sim/**`, SHA256-pinned verifiers, and holdouts, and `ask` on writes/edits outside `manifest.scope`.
   - `subagent-context.cjs` (`SubagentStart`) resolves `findActiveRun(cwd)` inside linked worktrees and injects `RSI Manifest`, `Incumbent SHA`, `Allowed Scope`, `Active TSV`, and active `Swarm State` (`Mode`, `Evaluations`, `Critique Cap`, Wildcard `#debate` exclusion, and single-writer Coordinator rules).
6. **Zero-History `#blind` Final Critic / Blind Judges (NEVER `Agent(team_name=...)`)**:
   - **NEVER** spawn `reason` Blind Judges or the Mode A-RSI final critic as team members (`Agent(team_name=...)` is FORBIDDEN for judges).
   - Dispatch standalone non-team read-only `Agent` call(s) (omitting `team_name`) fed ONLY `node <skill_dir>/scripts/rsi-gate.mjs critic-packet --manifest <run_dir>/rsi-manifest.json` (Mode A-RSI) or anonymized `Label-X/Y/Z` candidates from `scripts/blind-judge.mjs prepare` followed by `blind-judge.mjs tally` (Mode B `reason`).
7. **Cleanup & Teardown**:
   - Land winning candidate SHAs before deleting worktrees.
   - Shut down idle teammates via `SendMessage`, then call `TeamDelete`.
   - Run `node <skill_dir>/scripts/swarm-ctl.mjs close --state <run_dir>/swarm-state.json --reason <reason>`, `node <skill_dir>/scripts/rsi-gate.mjs worktree-clean --manifest <run_dir>/rsi-manifest.json --all` (if RSI), and `node <skill_dir>/scripts/rsi-gate.mjs finalize` (if RSI).

<!-- /host -->

<!-- host:dsh -->
## 10. DSH (`0.2.2-rc.5`) Native Implementation (Default-ON on DeepSeek Harness)

When running on **DeepSeek Harness (`0.2.2-rc.5`)** for Mode A, Mode B, or Mode C without `--no-swarm` / `--serial`, `--dry-run`, or Auto-Scale Guard downgrade (`--swarm` accepted as explicit alias), combine DSH's `dsh-agent-team` primitives with per-worker `cwd` git worktrees, the native `workflow` tool for `#blind` judging, and the 0-tool `dsh-autoresearch-guard` Cordis plugin (or fall back silently to parallel `subagent(cwd=...)` / serial loop if team primitives are unavailable):

1. **Critical Worktree Rule (`dsh-agent-team` Shared-CWD Hazard)**:
   - DSH `dsh-agent-team` teammates share the same working directory by default — letting two explorers or fixers edit in the shared root will clobber files.
   - **Mandatory rule**: Coordinator MUST pre-create isolated worktrees with `node <skill_dir>/scripts/rsi-gate.mjs worktree-prep --manifest <run_dir>/rsi-manifest.json --name <worker_slug>` (Mode A-RSI) or `git worktree add --detach` / `create_worktree` (Mode A-Classic / Mode C) and pass `cwd: <worktree_path>` explicitly to `subagent(...)` for every code-editing Explorer (`explorer-1..M`), `wildcard`, `verify-poc`, `fixer-*`, and `fix`.
   - Read-only workers (`diagnostician`, `live-critic`, optional `evaluator`, `predict`/`probe` personas, `security` scouts, `improve` research scouts, `pre-mortem`) may share the origin `cwd` with explicit instructions never to edit files.
2. **Task Board & Channels (`dsh-agent-team` + `swarm-ctl.mjs`)**:
   - Coordinate work items and Mode C disjoint shards using DSH's CAS task board:
     - `team_task_create`: register tasks/shards with `blocked_by` dependencies and `write_scopes`.
     - `team_task_list` / `team_task_get`: inspect available tasks and current `revision`.
     - `team_task_update`: claim or transition tasks with `expected_revision` (CAS) and `claim` to prevent duplicate claims.
   - Use `list_agents`, `send_message`, and `wait_agent(timeout_ms)` for `#debate` / `#pipeline` messaging (including `[FOUND_REPRO]` halt broadcasts) while enforcing protocol invariants (`critique_cap`, `scope_conflict`, `STALE_BASE`, budget token bucket) via `scripts/swarm-ctl.mjs`.
3. **Flushed Wildcard Isolation**:
   - Spawn `wildcard` via `subagent(cwd: <wildcard_worktree_path>, name: "wildcard", ...)` and **never** send it `#debate` messages via `send_message`.
   - `wildcard` reads control/submit state exclusively via `node <skill_dir>/scripts/swarm-ctl.mjs board --state <run_dir>/swarm-state.json --exclude-channel debate` plus repo artifacts.
   - On periodic Wildcard Flush, retire the old `wildcard` and spawn a fresh `subagent(cwd: <new_wt_path>, ...)` from the current `incumbent_sha`.
4. **Zero-History `#blind` Final Critic / Blind Judges (`workflow` Tool — NEVER Team `subagent`)**:
   - **NEVER** spawn `reason` Blind Judges as team `subagent` members. Run Mode A-RSI Phase 3 `#blind` Critic and Mode B `reason` Blind Judge Panels strictly using DSH's native JS `workflow` tool (`agent(prompt, { schema, provider, model })`, `parallel()`, `pipeline()`), keeping judges isolated from team chat and `#debate` transcripts:
     - Mode A-RSI: feed `rsi-gate.mjs critic-packet` output into a zero-history `agent(..., { schema })` critic.
     - Mode B `reason`: run `parallel()` cold-start `agent(...)` calls over `blind-judge.mjs prepare` anonymized labels, then tally via `blind-judge.mjs tally`.
5. **0-Tool Cordis Guardrail (`dsh-autoresearch-guard`)**:
   - Mount `dsh-autoresearch-guard` (`dsh-plugin/cordis.patch.yml` -> `<dsh_root>/plugins/dsh-autoresearch-guard/`). It adds **0 LLM tools** (never calls `ctx.tools.register`), preserving headroom under DSH's 128-tool cap.
   - It enforces active-run isolation (checking linked `wtCtx.worktreeRoot` before `manifestRepoRoot`) through two Cordis hooks:
     - `ctx.tools.guard((exec) => ...)` (synchronous monotonic deny): blocks holdout reads (`read`, `read_image`, `glob`, `grep`, `str_replace_editor` `view`), blocks writes/edits (`write`, `edit`, `str_replace_editor`, `apply_patch`) to control-plane files (`rsi-manifest.json`, `rsi-results.tsv`, `sim-memory.json`, `initial-untracked.json`, `swarm-state.json`, `swarm-board.jsonl`), `autoresearch/sim/**`, pinned verifiers, and holdouts, and blocks dangerous or guard-violating `bash` commands.
     - `ctx.on('tools/pre-execute', async (exec, next) => ...)` (async waterfall): returns `{ kind: 'ask', reason, displayReason }` on out-of-scope edits, or `return next()` for in-scope edits.
6. **DSH Runtime Pitfalls**:
   - **Strip `ELECTRON_RUN_AS_NODE`**: DSH's `bash` tool inherits `ELECTRON_RUN_AS_NODE=1` from the Electron host. If `Verify`, `Confirm`, `Target`, or `verify-poc` launches an Electron app, prefix with `env -u ELECTRON_RUN_AS_NODE ...` so the target app does not exit silently as a Node script.
   - **128-tool ceiling**: Keep total active tools under 128; `dsh-autoresearch-guard` adds 0 tools by design.
7. **Clean Land & Teardown**:
   - Coordinator lands candidates (`rsi-gate.mjs evaluate --from-sha <sha>` for Mode A-RSI, or `git merge --squash <sha>` + `Verify`/`Target`/`Guard` for Mode A-Classic / Mode C `fix`), records outcomes via `swarm-ctl.mjs resolve`, closes with `swarm-ctl.mjs close` (`--reason found_repro` on early `debug` repro halt), cleans all worktrees, and finishes with `rsi-gate.mjs finalize` (if RSI).

<!-- /host -->

<!-- host:codex -->
## 11. OpenAI Codex Native Implementation (Default-ON on Codex — Multi-Agent Subagents + `.codex/agents/*.toml`)

When running on **OpenAI Codex** for Mode A (`rsi`, classic metric loops), Mode B (`reason`, `predict`, `probe --mode autonomous`, `improve` Pre-mortem), or Mode C (`security`, `debug`, `fix`, `improve` Research/PRD) without `--no-swarm` / `--serial`, `--dry-run`, or Auto-Scale Guard downgrade (`--swarm` accepted as explicit alias), orchestrate Codex's native Multi-Agent primitives (`spawn_agent`, `send_input`, `wait_agent`, `resume_agent`, `close_agent`) with custom role definitions (`.codex/agents/autoresearch-*.toml`), isolated git worktrees, and `scripts/swarm-ctl.mjs` (plus `scripts/rsi-gate.mjs` for Mode A-RSI):

1. **Prerequisite (`~/.codex/config.toml` or `.codex/config.toml`)**:
   - Multi-Agent Swarm requires enabling `multi_agent` and agent concurrency limits in `$CODEX_HOME/config.toml` (default `~/.codex/config.toml`) or project `.codex/config.toml`:
     ```toml
     [features]
     multi_agent = true

     [agents]
     max_threads = 6
     max_depth = 1
     ```
   - **Graceful fallback**: if `spawn_agent` is unavailable in the current session, fall back silently to serial execution or `references/fork-and-flush.md` while keeping `swarm-ctl.mjs` tracking.
2. **Bundled Custom Agent Role Templates (`~/.codex/agents/autoresearch-*.toml` or `.codex/agents/autoresearch-*.toml`)**:
   - Installed automatically by `./scripts/install.sh --codex --global` (or `--local`):
     - `autoresearch-explorer` (`sandbox_mode = "workspace-write"`): Mode A/C code-editing worker (`explorer-*`, `fixer-*`, `verify-poc`).
     - `autoresearch-wildcard` (`sandbox_mode = "workspace-write"`): Flushed Wildcard explorer (`#debate`-excluded).
     - `autoresearch-scout` (`sandbox_mode = "read-only"`): Read-only research/diagnostic/persona/debug/security worker (`diagnostician`, `predict`/`probe` personas, `security` scouts, `improve` scouts, `debug` investigators).
     - `autoresearch-critic` (`sandbox_mode = "read-only"`): Adversarial `live-critic`, `pre-mortem`, and Mode A-RSI critique reviewer.
     - `autoresearch-blind-judge` (`sandbox_mode = "read-only"`): Zero-history `#blind` evaluator for Mode B `reason` and Mode A-RSI final critic.
   - All bundled templates omit `model` so workers inherit the user's configured Codex model (M6 compliant — never hardcode vendor model IDs).
3. **Critical Shared-CWD Worktree Isolation Rule**:
   - Codex subagents share the parent workspace root by default — letting two explorers or fixers edit the same checkout will clobber changes.
   - **Mandatory rule**: Coordinator MUST pre-create one isolated git worktree per editing worker via `node <skill_dir>/scripts/rsi-gate.mjs worktree-prep --manifest <run_dir>/rsi-manifest.json --name <worker_slug>` (Mode A-RSI) or `git worktree add --detach .autoresearch-worktrees/<run_slug>/<worker_slug> HEAD` (Mode A-Classic / Mode C `fix`), pass the absolute `<worktree_path>` in the `spawn_agent` prompt, and require all edits, local checks, and commits to occur strictly inside `<worktree_path>`. Read-only roles (`autoresearch-scout`, `autoresearch-critic`, `autoresearch-blind-judge`) rely on `sandbox_mode = "read-only"`.
4. **Orchestration Lifecycle (`spawn_agent` / `send_input` / `wait_agent` / `resume_agent` / `close_agent` + `swarm-ctl.mjs`)**:
   - Respect `agents.max_threads` (default `6`, `max_depth = 1`): wait on active subagents via `wait_agent`, route `#debate` challenges, `STALE_BASE` notices, and `incumbent_updated` rebases via `send_input` (or `resume_agent` when paused), and immediately release finished threads with `close_agent` so the active thread budget is never exhausted.
   - Only Coordinator runs `rsi-gate.mjs evaluate --from-sha <sha>`, squash-merges onto the incumbent branch, and records `swarm-ctl.mjs resolve`.
   - **`[FOUND_REPRO]` Early Halt (`debug`):** immediately run `swarm-ctl.mjs close --state <run_dir>/swarm-state.json --reason found_repro` and call `close_agent` on sibling read-only scouts.
   - **Mode C `improve` Straggler Drop:** release any timed-out read-only scout's `IMPLEMENTING` lock via `swarm-ctl.mjs revise --action drop` before calling `close_agent` (`<= 1` targeted follow-up); **NEVER** call `close_agent` on an isolated code-editing worker (`autoresearch-explorer` / `autoresearch-wildcard`) mid-flight before inspecting/landing its committed SHA.
5. **Flushed Wildcard & Zero-History `#blind` Isolation**:
   - **Wildcard (`autoresearch-wildcard`):** always launch via a fresh `spawn_agent` with NO `#debate` history and **never** `send_input` `#debate` messages to it; it reads state exclusively via `swarm-ctl.mjs board --state <run_dir>/swarm-state.json --exclude-channel debate` plus repository artifacts (`*-results.tsv`, `last_diagnostics.json`, `sim-memory.json`, `stepping-stones.json`). On periodic Wildcard Flush (every 4–6 evaluations or `trigger_fork`), `close_agent` the old wildcard and `spawn_agent` a fresh one in a new worktree from `incumbent_sha`.
   - **Zero-History `#blind` Judges/Critic (`autoresearch-blind-judge`):** always launch fresh `autoresearch-blind-judge` (`sandbox_mode = "read-only"`) instances via `spawn_agent` fed ONLY anonymized `Label-X/Y/Z` candidates from `scripts/blind-judge.mjs prepare` (tallied with `blind-judge.mjs tally`) or `rsi-gate.mjs critic-packet --manifest <run_dir>/rsi-manifest.json` output — **never** reuse or `send_input` to any `#debate` or explorer thread.
6. **Native Codex Hooks Guardrails (`~/.codex/hooks.json` or `.codex/hooks.json`)**:
   - `./scripts/install.sh --codex` installs 5 native Codex CLI hooks (`eval-guard.cjs`, `privacy-block.cjs`, `dangerous-cmd-block.cjs`, `iteration-context.cjs`, `subagent-context.cjs`) enforcing worktree-aware holdout/verifier/control-plane/scope locks across `Bash` and `apply_patch` plus `UserPromptSubmit` and `SubagentStart` context injection.
   - Remind users to run `/hooks` inside Codex CLI to review and trust the installed hooks (and verify `[features] hooks = true` if disabled).
7. **Clean Land & Teardown**:
   - Land winning candidate SHAs (`rsi-gate.mjs evaluate --from-sha` + `rsi-gate.mjs worktree-sync --all` for Mode A-RSI, or `git merge --squash <sha>` + `Verify`/`Target`/`Guard` for Mode A-Classic / Mode C `fix`) BEFORE `worktree-clean --all` and `close_agent`.
   - Close with `swarm-ctl.mjs close --state <run_dir>/swarm-state.json --reason <reason>`, release remaining threads with `close_agent`, and finish (`rsi-gate.mjs finalize` for Mode A-RSI).

<!-- /host -->

<!-- host:none -->
## 8. Universal `swarm-ctl.mjs` Fallback (Non-Native Hosts)

When native team/swarm tools are absent, coordinate parallel subagents (if supported) or fall back silently to the serial loop / `references/fork-and-flush.md`:
1. Isolate edits via `rsi-gate.mjs worktree-prep` (RSI) or `git worktree add --detach` (Classic/`fix`).
2. Track proposals, `--slim` receipts (`propose`/`submit`/`next-eval`/`resolve`), and incremental reads (`board --since <last_seq> --limit 20`) in `swarm-ctl.mjs` (`swarm-board.jsonl`).
3. Run `#blind` judging (`blind-judge.mjs` / `critic-packet`) in cold-start isolated subagents; use `swarm-ctl.mjs status` for stall checks.
<!-- /host -->
