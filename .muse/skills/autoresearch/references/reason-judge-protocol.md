# Reason Judge Protocol

## Adversarial Refinement Loop

```
Round N:
  1. Author-A generates candidate (or incumbent from previous round)
  2. Critic attacks candidate — MUST find weaknesses (forced adversarial)
  3. Author-B reads task + candidate-A + critique → produces candidate-B
  4. Synthesizer reads A + B → produces hybrid candidate-AB
  5. Judge panel receives 3 candidates with randomized labels → picks winner
  6. Winner becomes incumbent for round N+1
```

## Agent Isolation & Provenance Rules

- Each agent (Author-A, Critic, Author-B, Synthesizer, Judges) runs COLD START — never simulate all 5 roles in one shared conversation when subagent or workflow delegation is available (`run_workflow` `workflows/reason-round.py` in Antigravity / `Agent` in Claude Code)
- **Zero-Polling & Zero-Fabrication Invariant**: When dispatching async subagents, yield the turn with zero further tool calls until all replies arrive. NEVER self-write an unreturned subagent's candidate/critique or pre-fill judge votes before arrival.
- No shared session state between agents — prevents sycophancy
- Agents receive ONLY: task description + relevant candidate(s) + critique
- Use `node scripts/blind-judge.mjs prepare --cand Candidate-A=... --out-mapping <mapping.json> --out-packet <packet.md>` to generate randomized labels (`Label-X`, `Label-Y`, `Label-Z`), `prepared_at`, and `packet_sha256` in one command; collect per-judge vote files (`r{N}-judge-{j}.json`) and tally with `node scripts/blind-judge.mjs tally <mapping.json> --votes-dir <run_dir> --round N --expected-judges K --require-provenance [--append-tsv <reason-results.tsv> --convergence-count C]` so missing judges, backdated/future timestamps, or packet mismatches fail closed
- **Provenance Tiers & Fallback Logging**: workflow-executed rounds stamp `"provenance_tier": "workflow_verified"` and `"judge_source": "antigravity-run-workflow"` with nullable runtime `"conversation_id"` (`null` when runtime does not expose one) plus `"conversation_id_source": "runtime" | "unavailable"` — never synthesize placeholder IDs like `workflow-judge-N`. On explicit `run_workflow` fallback, log `[reason] fallback: <err>`, record `"provenance_tier": "degraded_manual"` in `r{N}-provenance.json`, and require `"judge_source": "manual-subagent-fallback"` plus a real non-empty `"conversation_id"` per judge vote (`--require-provenance` rejects empty/missing `conversation_id` on `manual-subagent-fallback` and rejects any `/^workflow-judge-\d+$/i`).
- **Lightweight Track (`--lightweight`, default for non-measurable `improve` PRDs)**: Run 1 cold-start pass (`Author-A → Code-Verifying Adversarial Critic → Targeted Revision addressing [BLOCKING] issues`) without multi-round 3-judge voting or Mode B Swarm unless explicitly overridden.
- Judges MUST compare and rank — "all are good" is not a valid verdict

## Scope Anchor & Side-Findings Isolation

- Before Round 1, define a 1-sentence `Scope Anchor` and explicit `Out-of-Scope` boundary in `task-brief.md`.
- Discoveries outside `Scope Anchor` (e.g., unrelated repo bugs/refactors found while checking claims during an external-library evaluation) MUST be quarantined in a frozen `Side Findings` appendix in `summary.md` and NEVER injected as `[BLOCKING]` debate objections or scope expansion across rounds.
- Evaluation/research/decision tasks default to `Iterations: 4`, `Convergence: 2` (unless explicitly overridden); open-ended architecture/design refinement keeps `Iterations: 8`, `Convergence: 3`.

## Critic Protocol

The critic MUST:
1. Tag every weakness `[BLOCKING]` or `[MINOR]`. Genuine blocker classes remain eligible every round: correctness/concurrency/data-loss/auth/security flaws, broken test/API contracts, factual `file:line` contradictions, anti-leakage/Goodhart/split-integrity flaws, `Scope Anchor` omissions, and **Defensive Value Erosion** (under `Domain: product` / `core_differentiators[]`, where a verified core differentiator is buried/omitted merely to dodge overclaim risk instead of using honest dual-track framing). `[MINOR]` covers editorial phrasing, naming/doc nits, line-number nits, minor formatting, or speculative micro-optimizations.
2. Identify at least 3 concrete weaknesses in Round 1; in Round ≥2, report `0 [BLOCKING]` honestly when only `[MINOR]` polish remains. For Round ≥3, **forbid** promoting pure polish/naming/doc nits or speculative micro-optimizations to `[BLOCKING]`, and require concrete falsifiable failure evidence (`file:line` + failure/repro trace for `software`/`security`; metric/math/split counterexample for `research`; constraint/capability/data citation for `product`/`business`/`content`) — else demote to `minor_issues` (`[MINOR]`). Keep `min_score_delta = 3` and `--require-provenance` untouched.
3. Provide concrete evidence for each weakness and suggest what a superior candidate would do differently for `[BLOCKING]` items
4. Tag any unbacktested executable/quantitative/algorithmic rule addition or modification introduced during debate as `[UNVERIFIED_RULE_DELTA]` requiring mandatory post-debate parity verification
5. Rate candidate on domain-specific criteria (1-10 scale)
6. Never compliment the candidate — role is purely adversarial
7. **Pre-Judge Short-Circuit (Round ≥2)**: if Critic reports `0 [BLOCKING]` issues, skip Generate-B, Synthesize, and Blind Judges; keep `Candidate-A` (incumbent) and increment `convergence_count++` (`CONVERGED_NO_BLOCKING` at target).

## Judge Protocol

Each judge receives:
- Task description + `Scope Anchor` (identical for all judges)
- 3 candidates with randomized labels (Label-X, Label-Y, Label-Z; never reveal incumbent identity)
- Evaluation criteria relevant to the domain

Each judge MUST:
1. Evaluate each candidate independently on all criteria and score each label `0–100` (`scores: {"Label-?": <0-100>, ...}`)
2. Produce a ranking (1st, 2nd, 3rd) with reasoning
3. Select a winner, classify whether `#1` vs `#2` is substantive (`margin_class: "decisive"`) or minor polish (`"marginal"`), and write a one-paragraph justification
4. Label randomization prevents position bias

Verdict: majority vote. Tie → `Candidate-AB` wins ties by default; in Round ≥2 pass `--incumbent Candidate-A --min-score-delta 3` to `blind-judge.mjs tally` so marginal polish (`tie` with incumbent, `score_delta_vs_incumbent < 3`, or majority `marginal`) sets `material_upgrade: false` and holds the incumbent (`effective_incumbent: "Candidate-A"`).

## Convergence Detection

| Mode | Stop Condition |
|---|---|
| Convergent (default) | Same incumbent holds N consecutive rounds (`convergence_count >= N`, including `CONVERGED_NO_BLOCKING` & `CONVERGED_MARGINAL`; default N=2 for eval/decision, N=3 for open design) |
| Creative | Never auto-stops; runs until iteration limit |
| Debate | Same as convergent but no synthesis step |

## Oscillation Guard

If the incumbent changes more than 5 times in the last 8 rounds → recommend early stop. The candidates are not converging — further rounds waste context.

## Domain-Specific Judge Criteria

| Domain | Criteria |
|---|---|
| Software architecture | Scalability, maintainability, performance, security, simplicity |
| Product strategy | Market fit, feasibility, differentiation & differentiator preservation (honest dual-track framing without hiding real strengths), risk, timeline |
| Business decision | ROI, risk, alignment, resource requirements, reversibility |
| Security approach | Coverage, false positive rate, practicality, compliance |
| Research hypothesis | Testability, novelty, evidence support, explanatory power |
| Content/writing | Clarity, accuracy, engagement, completeness, actionability |

## Output Files

| File | Content |
|---|---|
| `reason-results.tsv` | Per-round: round, candidate_label, judge_verdict, convergence_count, description |
| `lineage.md` | Full history of all candidates + critiques + judge reasoning |
| `summary.md` | Final winner, convergence trajectory, key insights, and any `[UNVERIFIED_RULE_DELTA]` items requiring end-to-end parity backtest/benchmark before implementation sign-off |
| `handoff.json` | Chain handoff with winner as primary finding and `unverified_rule_deltas[]` when executable rules changed during debate |

## TSV Schema

```
round	timestamp	candidate_label	judge_verdict	convergence_count	description
1	2026-05-19T00:00:00Z	Candidate-AB	winner (0.667)	1	Hybrid: event sourcing for writes, read projections
2	2026-05-19T00:05:00Z	Candidate-A	winner (1.000)	2	Incumbent held (Candidate-A == R1 winner)
3	2026-05-19T00:10:00Z	Candidate-AB	winner (marginal)	3	CONVERGED_MARGINAL — incumbent held (+1.0 pt < min_score_delta 3)
```
