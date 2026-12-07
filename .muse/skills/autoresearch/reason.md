---
name: autoresearch:reason
description: "Adversarial debate with blind judges until convergence"
argument-hint: "[Task: <question>] [Domain: <type>] [--mode convergent|creative|debate] [--judges N] [Iterations: N] [--evals] [--no-swarm] [--swarm]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY.

## Parse Arguments

Extract from $ARGUMENTS:
- `Task:` — question, proposal, design, argument, or claim to refine
- `Domain:` or `--domain` — software, product, business, security, research, content
- `Mode:` or `--mode` — convergent (default), creative, debate
- `--judges N` or `Judges:` — blind judge count (3 default, 5 thorough, 7 deep)
- `--convergence N` or `Convergence:` — stop when incumbent wins N consecutive rounds (default 3)
- `Iterations:` or `--iterations` — default 8. "unlimited" for unbounded.
- `--judge-personas` — custom judge persona overrides
- `--no-synthesis` — skip synthesis, pure debate only
- `--temperature` — generation temperature hint
- `--evals`, `--evals-interval N`, `--chain`, `--<subcommand>`
- `--no-swarm` / `--serial` — opt out of Swarm Mode and run the sequential round loop below
- `--swarm` — explicit backward-compatible alias for Mode B Swarm parallel exploration and `#debate` cross-examination (`references/swarm-protocol.md`; already **ON by default** on Swarm-capable hosts) while keeping blind judges isolated in `#blind`

Remaining text not matching flags = task description.

## Setup (if Task or Domain missing)

request_user_input (single batch):
  Q1 (Task): "What should be reasoned about?" — open text
  Q2 (Domain): "What domain?" — software architecture, product strategy, business decision, security, research, content
  Q3 (Mode): "Refinement mode?" — convergent (stop when winner repeats), creative (never auto-stop), debate (no synthesis)
  Q4 (Judges): "How many blind judges?" — 3 (default), 5 (thorough), 7 (deep)
If all provided → skip.

## Setup Phase

1. Load `references/reason-judge-protocol.md` for judge and convergence specs
2. Parse domain → select domain-specific judge criteria
3. Create output directory: `autoresearch/reason-{YYMMDD}-{HHMM}/`
4. TSV header: `round\ttimestamp\tcandidate_label\tjudge_verdict\tconvergence_count\tdescription`
5. Initialize: incumbent = null, convergence_count = 0

## Round Loop

### Phase 1: Generate-A
- If round 1: Author-A generates first candidate from task description
- If round N>1: incumbent is Author-A's candidate
- Cold-start: Author-A sees ONLY task description + domain context

### Phase 2: Critic
- Critic receives candidate-A (cold-start, no shared session; on platforms supporting subagents such as Antigravity `invoke_subagent` or Claude `Agent`, launch a fresh subagent passing ONLY task + candidate-A)
- MUST find at least 3 specific weaknesses
- MUST suggest what a superior candidate would do differently
- Role is purely adversarial — never compliment

### Phase 3: Generate-B
- Author-B receives: task + candidate-A + critique (cold-start)
- Produces candidate-B addressing critique while preserving A's strengths

### Phase 4: Synthesize (unless --no-synthesis or debate mode)
- Synthesizer receives: task + A + B (cold-start)
- Produces hybrid candidate-AB merging best of both

### Phase 5: Blind Judge Panel
- Run `node scripts/blind-judge.mjs prepare <candidates.json>` (relative to the installed autoresearch skill directory) to randomize labels (`Label-X`, `Label-Y`, `Label-Z`) and persist `mapping.json`
- Dispatch each judge in an isolated cold-start context (e.g., parallel `invoke_subagent` calls in Antigravity, passing ONLY task + domain criteria + anonymized `Label-X/Y/Z` texts — never share prior rounds or candidate origins)
- Each judge evaluates independently and produces `{"judge": N, "winner": "Label-?", "ranking": [...]}` + one-paragraph justification
- Run `node scripts/blind-judge.mjs tally <mapping.json> <votes.json>` to de-anonymize votes, compute majority vote + `agreement_rate`, and apply tie-break (`Candidate-AB` wins ties cleanly regardless of which randomized label it received)

> **Swarm Mode (Mode B Default-ON; opt-out `--no-swarm` / `--serial`):** By default on Swarm-capable hosts (Antigravity `swarm`, Claude Code Agent Teams, DSH `dsh-agent-team`), unless `--no-swarm`/`--serial` or `--dry-run` is passed (`--swarm` accepted as explicit alias; `--dry-run` prints planned topology without spawning), follow Mode B in `references/swarm-protocol.md` (`swarm-ctl.mjs init --mode debate`): run Author-A/Critic/Author-B/Synthesizer across `#control` and `#debate` (max 2 rounds), then ALWAYS run Phase 5 Blind Judge Panel in isolated `#blind` (`scripts/blind-judge.mjs` with zero `#debate` history or author lobbying). **Hard Non-Swarm Blind Judge Rule:** Blind Judges MUST NEVER be spawned as Swarm or Team members (`swarm.add` on Antigravity, `Agent(team_name=...)` on Claude Code, and team `subagent` on DSH are FORBIDDEN for judges) — dispatch judges strictly via `run_workflow` (Antigravity), standalone non-team `Agent` (Claude Code), or the `workflow` tool (DSH). If `--no-swarm`/`--serial` is passed or the host lacks native swarm/team tools, fall back silently to the sequential Phases 1–5 protocol above.

### Phase 6: Convergence Check
- If winner == incumbent → convergence_count++
- If winner != incumbent → convergence_count = 1, winner becomes incumbent
- **Convergent mode**: convergence_count >= N → CONVERGED, stop
- **Creative mode**: never auto-stop
- **Debate mode**: same as convergent, no synthesis

### Phase 7: Oscillation Guard
If incumbent changed 5+ times in last 8 rounds → recommend early stop (not converging).

### Phase 8: Log
Append to TSV: round, timestamp, winning candidate label, judge verdict, convergence_count, description

### Eval Checkpoint
If --evals: check if current_round % interval == 0 → run checkpoint.

### Bounded Check
If bounded: current_round >= max_iterations → exit loop.

## Output

- `reason-results.tsv` — per-round results
- `lineage.md` — full history of candidates + critiques + judge reasoning
- `summary.md` — final winner, convergence trajectory, key insights

## Summary

Print: total rounds, convergence status, final winner summary, judge agreement rate.
Follow `references/knowledge-loop.md` to check prior `[DECISION]`/`[DEAD_END]` records before Round 1 and optionally persist up to 3 distilled architecture/product decisions on convergence.

## Eval Checkpoint (--evals flag)

If --evals present:
- Compute interval: floor(max_iterations / 3), min 1. Fixed 10 if unbounded.
- Print: `--- Eval Checkpoint (rounds {X}-{Y}) ---\nIncumbent: {label} | Convergence: {count}/{target} | Oscillations: {n}\n{recommendation}\n---`
- If oscillation detected 3+ checkpoints → recommend early stop.
- At loop end → full evals summary to evals-summary.md.

## Chain Handoff

After completion, write handoff.json: version "2.1.0", source "reason", timestamp, status (COMPLETE|CONVERGED|USER_INTERRUPT|BOUNDED|ERROR), results_tsv path, findings = [{id, type: "recommendation", summary: winner description}], config{task, domain, mode}.
Invoke next target in --chain order via the `autoresearch` skill's Subcommand routing. Propagate --evals flag.
