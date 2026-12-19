---
name: autoresearch:reason
description: "Adversarial debate with blind judges until convergence"
argument-hint: "[Task: <question>] [Domain: <type>] [--mode convergent|creative|debate] [--lightweight] [--judges N] [Iterations: N] [--evals] [--no-swarm] [--swarm]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY.

## Parse Arguments

Extract from $ARGUMENTS:
- `Task:` — question, proposal, design, argument, or claim to refine
- `Domain:` or `--domain` — software, product, business, security, research, content
- `Mode:` or `--mode` — convergent (default), creative, debate
- `--lightweight` — single-pass high-ROI review (`Author-A → Code-Verifying Adversarial Critic → Targeted Revision`, skipping Mode B Swarm and multi-round blind-judge voting). **Auto-enabled** when chained from `improve` with `experiment_seed.measurable == false` (non-measurable product/UX/PRD directions) unless `--judges` or `Iterations:` is explicitly passed.
- `--judges N` or `Judges:` — blind judge count (3 default, 5 thorough, 7 deep)
- `--convergence N` or `Convergence:` — stop when incumbent holds `N` consecutive rounds (default `2` for evaluation/research/decision tasks unless overridden; `3` for open-ended design refinement)
- `Iterations:` or `--iterations` — default `4` for evaluation/research/decision tasks unless overridden; `8` for open-ended design refinement; `"unlimited"` for unbounded.
- `--min-score-delta N` — minimum 0–100 mean score delta over incumbent required to unseat incumbent (default `3`)
- `--judge-personas` — custom judge persona overrides
- `--no-synthesis` — skip synthesis, pure debate only
- `--temperature` — generation temperature hint
- `--evals`, `--evals-interval N`, `--chain`, `--<subcommand>` — see `SKILL.md`
- `--no-swarm` / `--serial` | `--swarm` — opt out / explicit alias for Mode B `#debate` + `#blind` (`references/swarm-protocol.md`)

Remaining text not matching flags = task description.

## Upstream Handoff Ingestion

If chained from `improve` / `probe` / Orchestrator or a recent `autoresearch/*/handoff.json` is referenced:
- Read `handoff.json` (plus linked `prd-*.md`, `findings[]`, `charter_path` distilled `[DEAD_END]`/guardrail lines, bounded `grounded_constraints[]` `<= 10` single-line verified `file:line`/metric facts, `core_differentiators[]` if present, and `experiment_seed`) to pre-fill `Task:` and `Domain:` instead of asking the user to re-enter them.
- **MPES ROI Gate**: if upstream `handoff.json` marks the candidate `BELOW_MPES` (or net delta `< min_practical_effect`, or extreme baseline collinearity with sub-MPES gain), surface an explicit ROI warning and confirm with the user via `AskUserQuestion` before spending debate rounds.

## Setup (if Task or Domain missing)

AskUserQuestion (single batch):
  Q1 (Task): "What should be reasoned about?" — open text
  Q2 (Domain): "What domain?" — software architecture, product strategy, business decision, security, research, content
  Q3 (Mode): "Refinement mode?" — convergent (stop when winner repeats), creative (never auto-stop), debate (no synthesis)
  Q4 (Judges): "How many blind judges?" — 3 (default), 5 (thorough), 7 (deep)
If all provided → skip. When calling `AskUserQuestion`, keep 2–4 concise option labels and put longer details in descriptions.

## Setup Phase

1. Load `references/reason-judge-protocol.md` for judge and convergence specs
2. Parse domain → select domain-specific judge criteria (`eval` / `research` / `decision` tasks — including `source: "improve"` direction selection even under `Domain: product` — default to `Iterations: 4`, `Convergence: 2`, `--judges 3` unless explicitly overridden)
3. Create output directory: `autoresearch/reason-{YYMMDD}-{HHMM}/`
4. **Scope Anchor & Side-Findings Isolation (`task-brief.md`)**: Write a 1-sentence `Scope Anchor` and explicit `Out-of-Scope` boundary in `<run_dir>/task-brief.md` before Round 1. Any out-of-scope internal bugs or codebase refactoring ideas discovered while verifying claims MUST be logged to a frozen `Side Findings` appendix in `summary.md` and NEVER promoted into Critic `[BLOCKING]` objections or Author-B/Synthesizer expansion.
5. TSV header: `round\ttimestamp\tcandidate_label\tjudge_verdict\tconvergence_count\tdescription`
6. Initialize: incumbent = null, convergence_count = 0, incumbent_changes = 0

## Round Loop

<!-- host:antigravity -->
> **Host Execution Gate (Antigravity):** Whenever `run_workflow` is available, execute each `reason` round via `run_workflow(ScriptPath="<skill_dir>/workflows/reason-round.py", Args={"run_dir": "<run_dir>", "skill_dir": "<skill_dir>", "round": N, "mode": "lightweight"|"full"|"judges_only", "domain": "<domain>", "judges": K, "prev_convergence_count": C})`. Manual `invoke_subagent` loops are forbidden unless `run_workflow` fails or is unavailable. On explicit fallback, log `[reason] fallback: <err>`, record `"provenance_tier": "degraded_manual"` in `r{N}-provenance.json`, and require `"judge_source": "manual-subagent-fallback"` plus a real non-empty `"conversation_id"` per judge vote (never synthesize placeholder IDs such as `workflow-judge-N`).
<!-- /host -->

### Phase 1: Generate-A
- If round 1: Author-A generates first candidate from task description
- If round N>1: incumbent is Author-A's candidate
- Cold-start: Author-A sees ONLY the shared `Task:` context (including any `grounded_constraints[]` & distilled `charter_path` guardrails) + domain context
- **Candidate Density Discipline**: keep every candidate decision-dense and concise (exact `file:line`, invariants, risk trade-offs, guardrails; avoid repeating background prose already in `task-brief.md` or upstream files; target `<= 250` lines per candidate so blind-judge packets stay sharp without losing rigor)

### Phase 2: Critic
- Critic receives ONLY shared `Task:` context (`grounded_constraints[]` & `charter_path` guardrails) + `task-brief.md` (`Scope Anchor` + `Out-of-Scope`) + candidate-A (cold-start, no shared session; never inject speculative `pre_mortem_axes` asymmetrically into Critic)
<!-- host:antigravity -->
  - Execute via `workflows/reason-round.py` (`run_workflow`); only if `run_workflow` fails or is unavailable, launch a fresh `invoke_subagent` as a logged fallback (`[reason] fallback: <err>`, `"provenance_tier": "degraded_manual"`) passing ONLY shared `Task:` + Scope Anchor + candidate-A.
<!-- /host -->
<!-- host:claude,codex,dsh,none -->
  - On platforms supporting isolated subagents (e.g., `Agent`), launch a fresh cold-start subagent passing ONLY shared `Task:` + Scope Anchor + candidate-A.
<!-- /host -->
- Tag every weakness explicitly as `[BLOCKING]` or `[MINOR]`. Genuine blocker classes remain eligible every round: correctness/concurrency/data-loss/auth/security flaws, broken test/API contracts, factual `file:line` contradictions, anti-leakage/Goodhart/split-integrity flaws, `Scope Anchor` omissions, and **Defensive Value Erosion** (under `Domain: product` / `core_differentiators[]`, where a verified real capability is buried/omitted instead of stated via honest dual-track framing). `[MINOR]` covers editorial polish, naming/doc nits, formatting, phrasing, or speculative micro-optimizations.
- Out-of-scope issues MUST be routed to the frozen `Side Findings` note — never count them as `[BLOCKING]`
- Round 1 MUST find at least 3 concrete weaknesses; Round ≥2 MUST report `0 [BLOCKING]` honestly if only `[MINOR]` polish nits remain (and suggest what a superior candidate would do differently when `[BLOCKING]` items exist). For Round ≥3, **forbid** promoting pure polish/naming/doc nits or speculative micro-optimizations to `[BLOCKING]`, and require concrete falsifiable failure evidence (`file:line` + failure/repro trace for `software`/`security`; metric/math/split counterexample for `research`; constraint/capability/data citation for `product`/`business`/`content`) — otherwise demote to `[MINOR]` (`minor_issues`). Keep `min_score_delta = 3` and `--require-provenance` unchanged.
- **Pre-Judge Short-Circuit (Round ≥2)**: if Critic finds `0 [BLOCKING]` weaknesses, skip Phases 3–5 (do not run Author-B, Synthesizer, or Blind Judges), keep the current incumbent (`Candidate-A`), increment `convergence_count++`, log `winner (no-blocking)`, and if `convergence_count >= target`, stop with `CONVERGED_NO_BLOCKING`
- Role is purely adversarial — never compliment

### Phase 3: Generate-B
- Author-B receives: shared `Task:` context + `Scope Anchor` + candidate-A + critique (cold-start)
- Produces candidate-B addressing `[BLOCKING]` critique within scope while preserving A's strengths (`<= 250` lines)

### Phase 4: Synthesize (unless --no-synthesis or debate mode)
- Synthesizer receives: shared `Task:` context + `Scope Anchor` + A + B (cold-start)
- Produces hybrid candidate-AB merging best of both within `Scope Anchor` (`<= 250` lines)

### Phase 5: Blind Judge Panel (Provenance-Enforced)
- Run `node scripts/blind-judge.mjs prepare <candidates.json> [--out-mapping <mapping.json> --out-packet <packet.md>]` (or `--cand Candidate-A=<path>` flags directly) to randomize labels (`Label-X`, `Label-Y`, `Label-Z`) and stamp `prepared_at` + `packet_sha256` into `mapping.json`
- Dispatch each judge in an isolated zero-history cold-start context passing ONLY shared `Task:` context + `Scope Anchor` + domain criteria + anonymized `Label-X/Y/Z` texts (never share prior rounds, candidate origins, or which label is incumbent).
- Each judge evaluates independently and writes its own verdict `r{N}-judge-{j}.json` with `{"judge": N, "winner": "Label-?", "ranking": [...], "scores": {"Label-?": <0-100>, ...}, "margin_class": "decisive" | "marginal", "recorded_at": "<ISO-UTC>", "packet_sha256": "<from mapping>", "conversation_id": "<agent id>"}` + one-paragraph justification
- Run `node scripts/blind-judge.mjs tally <mapping.json> --votes-dir <run_dir> --round <N> --expected-judges <K> --require-provenance [--append-tsv <run_dir>/reason-results.tsv --convergence-count <C>]` (and in Round ≥2 MUST pass `--incumbent Candidate-A --min-score-delta 3`) to verify judge provenance/count, de-anonymize votes, enforce materiality gating, and append TSV cleanly.

<!-- host:antigravity -->
> **Antigravity Workflow Enforcement (`workflows/reason-round.py`):** On Antigravity, execute `reason` rounds via `run_workflow(ScriptPath="<skill_dir>/workflows/reason-round.py", Args={"run_dir": "<run_dir>", "skill_dir": "<skill_dir>", "round": N, "mode": "lightweight"|"full"|"judges_only", "domain": "<domain>", "judges": K, "prev_convergence_count": C})` (use `mode: "judges_only"` if candidates were already produced by Swarm `#debate`). `run_workflow` awaits every cold-start agent synchronously, stamps machine-generated `recorded_at`/`packet_sha256`/`conversation_id`, and runs `blind-judge.mjs tally --require-provenance` directly — eliminating async spin loops and parent transcription.
<!-- /host -->

> **Hard Anti-Fabrication & Async Wait Rule (All Hosts):** Whenever spawning async subagents (`invoke_subagent` / `Agent`), **emit ZERO follow-up tool calls (not even status updates) in that turn** — end the turn and wait for reactive wakeup until EVERY dispatched subagent returns. NEVER self-author a subagent's assigned candidate/critique file, NEVER pre-fill `votes.json` before a judge replies, and NEVER alter a judge's scores or `margin_class`.
> **Swarm Mode (Mode B; `references/swarm-protocol.md`):** Skip Mode B Swarm automatically (print `[swarm] auto-serial: <reason>` — NEVER initialize an empty `swarm-board.jsonl` shell) whenever `--lightweight`, `experiment_seed.measurable == false` product/PRD refinement, or a synchronous host workflow handles the round. Otherwise, unless `--no-swarm`/`--serial`/`--dry-run` or unavailable, initialize `swarm-ctl.mjs init --mode debate` (read-only `workspace:"inherit"`, max 2 `#debate` rounds).
> **Hard Non-Swarm `#blind` Rule:** Blind Judges (`scripts/blind-judge.mjs`) MUST NEVER be spawned as Swarm or Team members (`swarm.add` / `Agent(team_name=...)` / team `subagent` FORBIDDEN) — dispatch judges strictly in isolated zero-history `#blind` (`run_workflow` / standalone non-team `Agent` / `workflow`).

### Phase 6: Convergence Check
- In Round 1: `winner` becomes `incumbent`, `convergence_count = 1`.
- In Round ≥2 (using `--incumbent Candidate-A` output from `tally`):
  - If `winner == "Candidate-A"` OR `material_upgrade == false` (tie with incumbent, score delta `< min_score_delta`, or majority `marginal` polish) → hold `incumbent` (`effective_incumbent == "Candidate-A"`), increment `convergence_count++` (annotate verdict `winner (marginal)` when unseating was blocked by the materiality gate)
  - Else (`material_upgrade == true` and `winner != "Candidate-A"`) → `winner` becomes new `incumbent`, `convergence_count = 1`, `incumbent_changes++`
- **Convergent mode**: `convergence_count >= N` → stop (`CONVERGED_MARGINAL` if last hold was marginal polish, `CONVERGED_NO_BLOCKING` if skipped via Critic short-circuit, otherwise `CONVERGED`)
- **Creative mode**: never auto-stop
- **Debate mode**: same as convergent, no synthesis

### Phase 7: Oscillation Guard
If incumbent changed 5+ times in last 8 rounds → recommend early stop (not converging).

### Phase 8: Log
Append to TSV: round, timestamp, winning candidate label, judge verdict, convergence_count, description

### Eval Checkpoint & Bounded Check
- If `--evals` and `current_round % interval == 0` → run `SKILL.md` Eval Checkpoint (`Incumbent: {label} | Convergence: {count}/{target} | Oscillations: {n}`).
- If bounded and `current_round >= max_iterations` → exit loop.

## Post-Debate Executable / Quantitative Rule Parity Gate

Whenever the winning candidate introduces, modifies, or tightens executable, quantitative, or algorithmic rules relative to an upstream verified baseline/candidate (e.g., adding a trim, filter, threshold, or fallback rule during debate):
- Tag every unbacktested rule addition/modification as `[UNVERIFIED_RULE_DELTA]` in `summary.md` and `handoff.json`.
- **Do NOT declare implementation complete** or present code/strategy changes as ready until an end-to-end parity backtest/benchmark verifies zero regression against the pre-`reason` baseline across scale, cost, and OOS slices.

## Output

- `reason-results.tsv` — per-round results
- `lineage.md` — full history of candidates + critiques + judge reasoning
- `summary.md` — final winner, convergence trajectory, key insights

## Summary

Print: total rounds, convergence status, final winner summary, judge agreement rate. If `--evals`, write `evals-summary.md`.
Follow `references/knowledge-loop.md` to check prior `[DECISION]`/`[DEAD_END]` records before Round 1 and propose at most `<= 2` distilled architecture/product decisions for `autoresearch/LEARNINGS.md` on convergence (confirm via `AskUserQuestion` unless `--persist-memory` was passed; persist approved entries with `node <skill_dir>/scripts/learnings.mjs append autoresearch/LEARNINGS.md --type <VALIDATED|DEAD_END|DECISION|CORRECTION> --source <run_dir> --summary "<text>" [--scope "<glob>"] --resolve-origin`). Inside a git repo when `<run_dir>` exists, run `bash <skill_dir>/scripts/orchestrate.sh closeout-check . --run-dir <run_dir>` and surface any non-empty `warnings[]` before concluding.

## Chain Handoff

After completion, write `handoff.json`: `version: "2.1.0"`, `source: "reason"`, `timestamp`, `status` (`COMPLETE|CONVERGED|CONVERGED_NO_BLOCKING|CONVERGED_MARGINAL|USER_INTERRUPT|BOUNDED|ERROR`), `results_tsv` path, `charter_path` (propagated if present), `findings: [{id, type: "recommendation", summary: winner description}]`, `selected_direction` (winning candidate title + scope summary), `rationale`, `key_tradeoffs`, `experiment_seed` (preserved & reconciled for `selected_direction` when upstream supplied it — keeping `measurable: false` and `recommended_route: "probe -> build-feature"` when non-measurable), `next_recommended_stage` (`"plan"` or `"rsi"` if `experiment_seed.measurable == true`; else `experiment_seed.recommended_route`, e.g. `"probe -> build-feature"`), and `config: {task, domain, mode}`.
Invoke next target in `--chain` order via the `autoresearch` skill's Subcommand routing. Propagate `--evals` flag.
