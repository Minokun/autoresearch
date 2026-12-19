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
- `--evals`, `--evals-interval N`, `--chain <targets>` / `--plan` — see `SKILL.md` (`--plan` passes `experiment_seed` directly to `plan`)
- `--no-swarm` / `--serial` | `--swarm` — opt out / explicit alias for Mode C + Mode B (`references/swarm-protocol.md`)

If the request is in Chinese or targets a Chinese product workflow, load `references/product-optimization-zh.md` for Wiki/codebase grounding, Chinese output rules, RICE matrix, hypothesis cards, and Chinese PRD templates.

If upstream `handoff.json` is referenced by `--chain` or exists as the most recent `autoresearch/*/handoff.json` (fallback: `./handoff.json` in CWD) → read it (including `charter_path` if present — bind Phases 1–3 to `<run_dir>/research-charter.md`'s `[DEAD_END]` blacklist, verified baseline, pain-point guardrails, and kill bar). Map source findings to default seed categories:
- probe → ICP challenges, UX & experience
- predict → Competitor gaps, Revenue & growth
- debug/security → Competitor gaps, ICP challenges
- Override with `--seeds`.

## Setup & Phase 1: Product Context (Resolve Grounding Before Prompting)

Resolve upstream/repo context BEFORE firing `Setup` `ask_user_question` so grounded or chained runs never double-prompt:

### 1A. Product Context (`Goal`, `ICP`, Baseline & Dead-Ends)
1. Upstream `handoff.json` (`charter_path`, `findings[]`, `config.goal`, `config.icp`, `config.depth`) → load first if present.
2. `[DEAD_END]` Recall: run `node <skill_dir>/scripts/learnings.mjs query autoresearch/LEARNINGS.md --query "<goal>" --limit 5` to extract prior falsified directions and decisions.
3. Learn summary (`autoresearch/learn-*/summary.md`, most recent) → read it (AND mandate live spot-verification of hot-path routes, `auth`/rate-limit, `pricing`/quota, and tests so stale docs cannot hide live regressions).
4. `README.md` (≥500 chars, non-boilerplate) → extract product description
5. `package.json` / `pyproject.toml` / `Cargo.toml` description (≥10 chars) → use it
6. If ALL above absent AND NOT `--no-discover` → auto-discover: scan 10 key files (manifest, routes, models, config), cap 1500 tokens
7. If `--discover` → force scan regardless of above
8. If nothing found → warn: "No product context. Run `/autoresearch learn --mode summarize` for better results."

### 1B. Setup `ask_user_question` (ONLY When `Goal` or `ICP` Still Missing)
If `Goal` and `ICP` are BOTH grounded inline OR via Step 1A (`handoff.json` / `charter_path` / repo context, with `--depth` explicitly set or defaulted) → **skip `ask_user_question`**.
Otherwise run `ask_user_question` (single batch):
  Q1 (Goal): "What product area to improve?" — open text
  Q2 (ICP): "Who is your ideal customer?" — open text describing target buyer/user
  Q3 (Pain points): "Top 3 pain points your customers face?" — open text
  Q4 (Competitors): "Key competitors?" — open text, or "skip"
  Q5 (Depth): "How deep?" — shallow (5 iterations, quick scan), standard (15, recommended), deep (30+, exhaustive)

## Phase 2: Research Loop

> **Swarm Mode (Mode C + Mode B Default-ON; `references/swarm-protocol.md`):** Unless `--no-swarm`/`--serial`/`--dry-run` or unavailable, check Auto-Scale: if `--depth shallow` or scope is 1–2 small files, print `[swarm] auto-serial: <reason>` and run Phases 2–4 serially.
> Otherwise run Mode C (`swarm-ctl.mjs init --mode pipeline --critique-cap 1`) parallel read-only scouts across the 5 categories (`web_search` + codebase/Wiki/Memory) -> close Stage 1 (`swarm-ctl.mjs close --reason converged`) -> Mode B hostile `pre-mortem` critic before `ask_user_question` -> Mode C parallel PRDs with disjoint `--write-scopes` per `prd-{feature-slug}.md` (preserving `Verification Bridge` + `experiment_seed`).
> **Mode C Scout Bounds & Straggler Lock Release (`--depth standard|deep` only):** Cap each Mode C read-only category scout at `8–12` `web_search`/tool steps, returning `{verified_findings[], remaining_gaps[]}` upon cap exhaustion instead of looping. Apply a per-dispatch host wall-clock timeout once majority (`>= 3/5`) scouts finish; before stopping a timed-out read-only scout or launching `<= 1` targeted follow-up pass on critical `remaining_gaps`, MUST release its `IMPLEMENTING` lock via `swarm-ctl.mjs revise --action drop` (NEVER `discard-local` or mid-flight termination of isolated editing workspaces).
> **Red-Team Deduplication on `--chain reason`:** At ANY `--depth`, whenever `--chain` includes `reason`, **skip standalone Mode B Swarm `pre-mortem`** (avoiding double red-teaming immediately before `reason` Round 1 Critic), while keeping inline Phase 3 Step 3 `Pre-mortem & Falsification` intact.

Create output directory: `autoresearch/improve-{YYMMDD}-{HHMM}/`
Write `improve-results.tsv` with header (append each row immediately after completing its iteration using real wall-clock UTC time — NEVER batch-write the whole TSV at the end or invent future timestamps):
`# metric_direction: higher_is_better`
`iteration\ttimestamp\tcategory\tresearch_question\tstatus\tsource\tinsight_problem\tinsight_mechanism\tconfidence\tclassification`

**5 research categories:**
1. ICP challenges — pain points, jobs-to-be-done, unmet needs
2. Competitor gaps — weaknesses, missing features, technical differentiators
3. Market trends — timing signals, emerging patterns, regulatory shifts
4. UX & experience — interaction models, onboarding, retention mechanics
5. Revenue & growth — pricing, acquisition, monetization, upsell/expansion

**Iteration protocol (`--depth standard|deep`, 5-category breadth):**
- Reserve first 5 iterations: one per category (forced breadth)
- Remaining iterations: target categories with richest signal
- Per iteration: form research question → web_search (plus local product/Wiki/Memory/feedback grounding when available) → synthesize → normalize to canonical insight schema → classify (new/extension/duplicate) → tag confidence (HIGH: 3+ sources with primary-source `file:line`/quote/raw output, MEDIUM: 2, LOW: 1) → cross-check against codebase → log. Tag external `web_search` claims lacking full primary text `[snippet-only]`, **block `[snippet-only]` claims from `HIGH` confidence** (cap at `LOW`, or `MEDIUM` only with `2+` independent corroborating artifacts), and route conflicting/missing evidence to `## Unresolved`.
- **Saturation (`standard|deep`):** net-new insights < 2 for 3 consecutive non-reserved iterations → SATURATED, exit loop
- Hard ceiling (Iterations flag) as infinite-loop guard

**Focused `--depth shallow` protocol (`[swarm] auto-serial`, 5-iteration Counter-Prior-First schedule):**
- When `--depth shallow` is active (unless `--seeds` overrides axes), replace 5-category forced breadth with:
  1. **Iter 1 (`Counter-prior`)**: independent external ICP/competitor `web_search` derived strictly from `Goal:` & `ICP:` **before** Axis 1–2 repo deep-dives so local bugs cannot anchor external market priors.
  2. **Iter 2 (`UX & experience`)**: Axis 1 read-only codebase sleeping-assets, UX, contract, test-gap, & asset/LCP audit (`file:line` citations required).
  3. **Iter 3 (`Revenue & growth`)**: Axis 2 unit economics, anti-leakage/abuse paths, pricing/quota gates, & measurable `Guardrail` audit.
  4. **Iter 4 (`Competitor gaps`)**: targeted PLG/mechanism `web_search` + deepest bottleneck analysis.
  5. **Iter 5 (`Verification`)**: optional cross-contract check (skipped if Iter 4 saturates).
- **Shallow saturation:** exit early as `SATURATED` if `>= 1` follow-up iteration at `iteration >= 4` yields `< 2` net-new insights.
- **Evidence-type triangulation (`--depth shallow` confidence):** `HIGH` = verified repo `file:line` + external/telemetry evidence (or `3+` independent primary artifacts), `MEDIUM` = `2` distinct artifacts, `LOW` = single uncorroborated source. Tag snippet-only external hits `[snippet-only]` and **block them from `HIGH` confidence**.
- **CJK-fair line/item bounds (no raw UTF-8 byte caps):** ban separate `findings-*.md` files; emit one consolidated `research-findings.md` (`<= 120` non-empty lines, max `3–5` insights/probe, max `15` insights total, each `<= 4` lines with `file:line`/URL + confidence, plus `## Unresolved` capped at `<= 5` single-line bullets inside the `120`-line ceiling whenever conflicts or gaps remain).
- **Flag precedence:** `--seeds <categories>` overrides which probes run within the 5-iteration cap while keeping bounded outputs and `>= 1` Iter-1 external counter-prior `web_search` (unless every seed is a local code audit). Conflict escalation triggers (`status: "USER_INTERRUPT"`): if repo grounding fails, Iter-1 counter-prior `web_search` contradicts the repo's ICP/value-prop premise, or `0` improvements survive the ICP binary gate → **halt `--chain reason` auto-advance** and prompt the user to upgrade to `--depth standard` or re-scope.

**Insight schema:** `{problem: 10-word canonical form, affected_persona: ICP segment, proposed_mechanism: how to address, expected_outcome: what success looks like}`
**Classification:** New = novel {problem, persona} pair. Extension = same pair, different mechanism. Duplicate = same pair + mechanism → skip.

### Eval Checkpoint
If `--evals` and `current_iteration % interval == 0` → run `SKILL.md` Eval Checkpoint (`Insights: {total} (+{new}) | Categories: {covered}/5 | Saturation: {window}/3`).

## Phase 3: Feature Ranking + Pre-mortem + Selection

1. **Core Differentiators Floor (`core_differentiators`)**: Explicitly inventory 2–4 verified, already-built high-differentiation product capabilities (with `file:line` proof) so downstream prioritization and adversarial review cannot bury them. Eliminate overclaiming via **honest dual-track framing** (stating exact mechanism, platform/edge scope, and security/guardrail boundary) — NEVER hide or parenthesize real strengths out of excessive risk aversion.
2. **ICP binary gate** — filter insights not serving the stated ICP
3. **3-tier bucketing** — Must-have / Nice-to-have / Moonshot
4. **Pre-mortem & Falsification** — for every `Must-have` item (and top candidates), explicitly record: (a) strongest failure mode ("why users might ignore or churn from this"), and (b) cheapest falsification check / experiment before committing full engineering effort
5. **Pairwise ranking** within Must-have tier only (cap 7-10 items; compute RICE table when following `references/product-optimization-zh.md`)
6. **2-sentence rationale** per item citing research/codebase evidence
7. **Confidence indicator** per item (HIGH / MEDIUM / LOW)

Write `improvement-plan.md` with full tiered ranking (`--depth shallow` caps: `Must-have <= 5`, `Nice-to-have <= 3`, `Moonshot <= 2`, preserving inline `core_differentiators`, 2-line `Pre-mortem & Falsification`, and complete RICE table + Hypothesis Cards when `product-optimization-zh.md` applies).

**Phase 3/4 `--chain reason` Fast-Path:**
- If `--chain` includes `reason` AND `--features` is NOT passed: **skip `ask_user_question` (multi-select) and skip Phase 4 multi-file `prd-*.md` generation**; emit `experiment_seed` directly inside `improvement-plan.md` Hypothesis Cards and `handoff.json` (`prd_path: null`).
- Otherwise (standalone `improve` or `--features` provided): run `ask_user_question` (multi-select) — or pre-select `--features` — and generate `prd-{feature-slug}.md` (only named `--features` when set under `--depth shallow --chain reason`, always keeping `## Verification Bridge`).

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

Write `research-findings.md` — all insights with citations + confidence + explicit `## Unresolved` section whenever conflicting sources or missing primary evidence remain (bounded to `<= 5` single-line bullets under `--depth shallow`).
Write `summary.md` — overview, research stats, category coverage, saturation status.

## Summary

Print: total iterations, insights discovered (new/extension), categories covered, saturation status, PRDs generated, output directory path. If `--evals`, write `evals-summary.md` in output directory.

## Handoff

Write `handoff.json`: version "2.1.0", source "improve", timestamp, status (COMPLETE|SATURATED|USER_INTERRUPT|BOUNDED|ERROR), results_tsv path, top-level `charter_path` (if present), `grounded_constraints` (`<= 10` concise single-line verified `file:line`/metric facts for symmetric downstream grounding), `core_differentiators` (`2–4` verified high-differentiation product capabilities with `file:line` proof that downstream `reason` MUST preserve with honest dual-track framing), `findings` = improvements with `tier`, `confidence`, `prd_path` (`null` when Phase 4 PRDs are skipped under `--chain reason` without `--features`), and `experiment_seed: { measurable, goal, scope, metric, direction, guard_metric, recommended_route }` (plus top-level winning/primary `experiment_seed`), and `config{goal, icp, depth, categories_explored, insights_total, prds_generated}`.
If conflict escalation triggered in `--depth shallow`, keep `status: "USER_INTERRUPT"` and **halt `--chain` auto-advance** (do not invoke `reason` until user confirms).
Otherwise, if `--chain <targets>` (or `--plan`) is set → invoke the next target via the `autoresearch` skill's Subcommand routing passing this `handoff.json` path (when invoking `reason`: pass `Domain: product --lightweight` when `experiment_seed.measurable == false` for 1-pass code-verifying Critic + revision, or `Domain: product Iterations: 4 --convergence 2 --judges 3` when measurable/multi-option debate is needed). Otherwise finish cleanly without automatic downstream invocation.
