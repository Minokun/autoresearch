---
name: autoresearch:improve
description: "Research ICP challenges, discover improvements, generate PRDs"
argument-hint: "[Goal: <text>] [--icp <text>] [--discover] [--no-discover] [--seeds <categories>] [--depth shallow|standard|deep] [Iterations: N] [--evals] [--chain <targets>|--plan] [--no-swarm]"
disable-model-invocation: true
---

EXECUTE IMMEDIATELY.

## Parse Arguments

Extract from $ARGUMENTS:
- `Goal:` — product area to improve (or remaining text after stripping known flags below; if nothing remains after stripping flags, treat Goal as missing)
- `--icp` or `ICP:` — ideal customer profile description
- `--discover` — force inline codebase scan even when context exists
- `--no-discover` — skip auto-discover, warn instead
- `--seeds <categories>` — override default research category seeds
- `--depth` — shallow (5 iterations), standard (15), deep (30)
- `--features` — comma-separated feature names to pre-select for PRD generation
- `Iterations:` or `--iterations` — default 15. "unlimited" for unbounded.
- `--evals`, `--evals-interval N`
- `--chain <targets>` / `--plan` — optional downstream chain target (e.g., `--chain plan` or `--plan` to pass selected `experiment_seed` configs directly into `plan`)
- `--no-swarm` / `--serial` — opt out of Swarm Mode and run the sequential research, Pre-mortem, and PRD phases below
- `--swarm` — explicit backward-compatible alias for Mode C + Mode B Swarm (`references/swarm-protocol.md`; already **ON by default** on Swarm-capable hosts)

If the request is in Chinese or targets a Chinese product workflow, load `references/product-optimization-zh.md` for Wiki/codebase grounding, Chinese output rules, RICE matrix, hypothesis cards, and Chinese PRD templates.

If upstream `handoff.json` is referenced by `--chain` or exists as the most recent `autoresearch/*/handoff.json` (fallback: `./handoff.json` in CWD) → read it. Map source findings to default seed categories:
- probe → ICP challenges, UX & experience
- predict → Competitor gaps, Revenue & growth
- debug/security → Competitor gaps, ICP challenges
- Override with `--seeds`.

## Setup (if Goal or ICP missing)

request_user_input (single batch):
  Q1 (Goal): "What product area to improve?" — open text
  Q2 (ICP): "Who is your ideal customer?" — open text describing target buyer/user
  Q3 (Pain points): "Top 3 pain points your customers face?" — open text
  Q4 (Competitors): "Key competitors?" — open text, or "skip"
  Q5 (Depth): "How deep?" — shallow (5 iterations, quick scan), standard (15, recommended), deep (30+, exhaustive)
If all provided inline → skip.

## Phase 1: Product Context

Resolve product context (priority chain):
1. Learn summary (`autoresearch/learn-*/summary.md`, most recent) → read it
2. README.md (≥500 chars, non-boilerplate) → extract product description
3. `package.json` / `pyproject.toml` / `Cargo.toml` description (≥10 chars) → use it
4. If ALL above absent AND NOT `--no-discover` → auto-discover: scan 10 key files (manifest, routes, models, config), cap 1500 tokens
5. If `--discover` → force scan regardless of above
6. If nothing found → warn: "No product context. Run `$autoresearch learn --mode summarize` for better results."

## Phase 2: Research Loop

> **Swarm Mode (Mode C + Mode B Default-ON; opt-out `--no-swarm` / `--serial`):** By default on Swarm-capable hosts (Antigravity `swarm`, Claude Code Agent Teams, DSH `dsh-agent-team`), unless `--no-swarm`/`--serial` or `--dry-run` is passed (`--swarm` accepted as explicit alias; `--dry-run` prints planned topology without spawning), check the **Auto-Scale Guard** first: if `--depth shallow` or the target scope is 1–2 small files, print `[swarm] auto-serial: <reason>` and run Phases 2–4 sequentially below. Otherwise follow **Mode C + Mode B** in `references/swarm-protocol.md`:
> - **Stage 1 (Mode C Parallel Research):** initialize `swarm-ctl.mjs init --mode pipeline --critique-cap 1` and dispatch parallel read-only scouts across the 5 research categories (ICP challenges, Competitor gaps, Market trends, UX & experience, Revenue & growth), grounding via `WebSearch` + codebase/Wiki/Memory.
> - **Stage 2 (Mode B Pre-mortem):** spawn a hostile `pre-mortem` critic challenging every `Must-have` candidate's strongest failure modes & cheapest falsification checks before user selection (`request_user_input`).
> - **Stage 3 (Mode C Parallel PRDs):** generate each selected `prd-{feature-slug}.md` in parallel across disjoint output paths (`--write-scopes` per PRD file, preserving `Verification Bridge` + `experiment_seed`).
> If `--no-swarm`/`--serial` is passed or the host lacks native swarm/team tools, fall back silently to the sequential Phases 2–4 flow below.

Create output directory: `autoresearch/improve-{YYMMDD}-{HHMM}/`
Write `improve-results.tsv` with header:
`# metric_direction: higher_is_better`
`iteration\ttimestamp\tcategory\tresearch_question\tstatus\tsource\tinsight_problem\tinsight_mechanism\tconfidence\tclassification`

**5 research categories:**
1. ICP challenges — pain points, jobs-to-be-done, unmet needs
2. Competitor gaps — weaknesses, missing features, technical differentiators
3. Market trends — timing signals, emerging patterns, regulatory shifts
4. UX & experience — interaction models, onboarding, retention mechanics
5. Revenue & growth — pricing, acquisition, monetization, upsell/expansion

**Iteration protocol:**
- Reserve first 5 iterations: one per category (forced breadth)
- Remaining iterations: target categories with richest signal
- Per iteration: form research question → WebSearch (plus local product/Wiki/Memory/feedback grounding when available) → synthesize → normalize to canonical insight schema → classify (new/extension/duplicate) → tag confidence (HIGH: 3+ sources, MEDIUM: 2, LOW: 1) → cross-check against codebase → log
- **Saturation:** net-new insights < 2 for 3 consecutive non-reserved iterations → SATURATED, exit loop
- Hard ceiling (Iterations flag) as infinite-loop guard

**Insight schema:** `{problem: 10-word canonical form, affected_persona: ICP segment, proposed_mechanism: how to address, expected_outcome: what success looks like}`
**Classification:** New = novel {problem, persona} pair. Extension = same pair, different mechanism. Duplicate = same pair + mechanism → skip.

### Eval Checkpoint
If --evals: check if current_iteration % interval == 0 → run checkpoint.
Print: `--- Eval Checkpoint (iterations {X}-{Y}) ---\nInsights: {total} (+{new}) | Categories: {covered}/5 | Saturation: {window}/3\n{recommendation}\n---`

## Phase 3: Feature Ranking + Pre-mortem + Selection

1. **ICP binary gate** — filter insights not serving the stated ICP
2. **3-tier bucketing** — Must-have / Nice-to-have / Moonshot
3. **Pre-mortem & Falsification** — for every `Must-have` item (and top candidates), explicitly record: (a) strongest failure mode ("why users might ignore or churn from this"), and (b) cheapest falsification check / experiment before committing full engineering effort
4. **Pairwise ranking** within Must-have tier only (cap 7-10 items; compute RICE table when following `references/product-optimization-zh.md`)
5. **2-sentence rationale** per item citing research/codebase evidence
6. **Confidence indicator** per item (HIGH / MEDIUM / LOW)

Write `improvement-plan.md` with full tiered ranking.

request_user_input (multi-select): present tiered list, user selects which features become PRDs.
If `--features` provided → pre-select matching items, still show for confirmation.

## Phase 4: PRD Generation

Per selected feature, write `prd-{feature-slug}.md`:
- Top disclaimer: "Auto-generated from research findings. DECISION NEEDED items and LOW-confidence sections require your judgment."
- Problem statement (from research evidence chain)
- User stories (from ICP + persona data)
- Requirements (functional + non-functional, MoSCoW from tier)
- Acceptance criteria
- Technical approach (from codebase context, framed as "suggested starting points")
- Risks + confidence (evidence tiers: primary = codebase, secondary = web research)
- Success metrics
- `DECISION NEEDED` markers for unresolvable tradeoffs
- `Open Questions` section
- `## Verification Bridge`:
  - If the feature has a real measurable objective: emit a ready-to-run `autoresearch` seed block (`Goal`, `Scope`, `Metric`, `Direction`, `Guard`, candidate `Verify` idea).
  - If the feature is purely subjective/UI-only with no honest mechanical metric: set `measurable: false` and `recommended_route: probe -> build-feature` (never fabricate a fake `Verify:` command).

Write `research-findings.md` — all insights with citations + confidence.
Write `summary.md` — overview, research stats, category coverage, saturation status.

## Summary

Print: total iterations, insights discovered (new/extension), categories covered, saturation status, PRDs generated, output directory path.

## Eval Summary (--evals flag)

If --evals: write `evals-summary.md` to output directory with full analysis.

## Handoff

Write `handoff.json`: version "2.1.0", source "improve", timestamp, status (COMPLETE|SATURATED|USER_INTERRUPT|BOUNDED|ERROR), results_tsv path, findings = improvements with `tier`, `confidence`, `prd_path`, and `experiment_seed: { measurable, goal, scope, metric, direction, guard_metric, recommended_route }`, config{goal, icp, depth, categories_explored, insights_total, prds_generated}.
If `--chain <targets>` (or `--plan`) is set → invoke the next target via the `autoresearch` skill's Subcommand routing, passing this `handoff.json` path. Otherwise finish cleanly without automatic downstream invocation.
