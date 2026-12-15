# Expert Research Charter Compiler (`Phase -1`)

Reference protocol for upgrading casual, brief, or non-expert user requests into a **domain-expert, repo-grounded Research Charter (`<run_dir>/research-charter.md`)** before launching `discover`, `rsi`, or multi-stage Orchestrator pipelines.

---

## 1. When to Trigger vs. Smart-Skip

- **Trigger Automatically** whenever:
  - Orchestrator receives `evolve-system`, `discover-system`, or open-ended `optimize-metric`; OR
  - Direct `/autoresearch discover` or `/autoresearch rsi` is invoked with a brief/underspecified goal (e.g., 1–2 sentences lacking explicit baseline numbers, `[DEAD_END]` blacklist, pain-point guardrails, and orthogonal axes) AND no approved `charter_path` was supplied via `handoff.json`.
- **Smart-Skip** (proceed directly without extra prompt friction) when ANY holds:
  - `--no-charter` or `--yes` is passed;
  - `--classic` with explicit `Metric:` and `Verify:`;
  - Narrow deterministic `fix`, `debug`, `ship`, or `learn`;
  - The user already supplied a complete expert prompt covering baseline, dead-ends, guardrails, and orthogonal research directions.
- **Bounded Compact Charter (Product/SaaS Sub-Lane A Only — Never Skip `[DEAD_END]` Recall on Repo Presence Alone)**: When Orchestrator routes grounded incremental product/SaaS work to `improve --depth shallow --chain reason`, do 1 rapid read-only pass calling `node <skill_dir>/scripts/learnings.mjs query autoresearch/LEARNINGS.md --query "<goal>" --limit 5` plus latest `handoff.json`/`summary.md` to emit a concise `<run_dir>/research-charter.md` preserving **all 6 canonical blocks below** (setting Block 5 `Orthogonal Breakthrough Axes & External Search Targets` to `"Delegated to improve --depth shallow Iter 1–4"` and skipping duplicate Phase -1 `web_search`, while retaining `web_search` below for `discover`, `rsi`, and Sub-Lane B / unfamiliar domains).

---

## 2. Domain-Expert Compilation Process (Read-Only Before Execution)

Never execute unscreened code during Charter compilation. Build the Charter in 3 rapid steps ("read-only" applies strictly to repository source code and sealed holdouts — ALWAYS write `<run_dir>/research-charter.md` and discovery artifacts):

1. **Repo, History & Oracle Pre-Audit (`Gate -0.5` — Read-Only, Never Presume Baseline Innocence)**:
   - Inspect core entrypoints, eval/backtest harnesses, split definitions (`search` / `confirm` / `holdout`), recent run summaries, `autoresearch/LEARNINGS.md`, `autoresearch/sim/*.json`, and `autoresearch/playbook.md`.
   - Extract exact current baseline metrics, observed bottlenecks/ceilings, and every prior `[DEAD_END]` so nothing already falsified is ever re-run.
   - **Pre-Existing Baseline & Oracle Audit (`Gate -0.5`)**: Before trusting existing repo baseline numbers or fast evaluators, spot-check upstream dataset/label/evaluator integrity (for quant: delisted/defaulted survivorship, maturity/redemption lookahead, point-in-time ratings, split/dividend continuity; for CV/ML: whether offline cached proxy proposals/embeddings sit downstream of planned code edits, label noise, entity leakage). Flag any discovered defect immediately instead of chasing gains on a tainted oracle.
   - **Hard Constraints vs. Breakable Soft Shell Split**: Explicitly separate **True Hard Constraints** (real capital, risk, latency, live trading/deployment physics, and the user's ultimate objective) from the **Inherited Soft Shell** (current sleeve structure, rebalance cadence, modeling family, legacy asset universe, or local cache schema). Treat the soft shell as explicitly replaceable whenever `SCOPE_EXHAUSTED` or higher-ceiling paradigms appear.
2. **Domain Identification & Expert Reframing**:
   - Classify the domain (`Quant / Portfolio / Trading / Microstructure`, `CV / Detection / Segmentation`, `ML / LLM / Retrieval`, `Systems / Performance`, or `General Engineering`).
   - If the domain matches `Quant / Portfolio / Trading` or `CV / Detection / ML`, read `references/domain-anti-goodhart.md` and persist applicable failure traps and `Guard-Metric` rules into `<run_dir>/research-charter.md` Sections 4 & 6 (so `rsi-critic` automatically audits them with zero inline bloat).
   - If the domain requires specialized terminology, metrics, or SOTA methodology, run a quick read-only lookup via local `wiki_context` / `memory_recall` / `web_search` to adopt true domain-expert framing (e.g., T-1 causal execution + turnover/slippage + drawdown for quant; `F1@0.75` + `matched_mIoU` + `oversize_rate` + OOD recall for object detection).
   - **Dual-Layer Translation ("专业重写 + 大白话对齐")**: rewrite the casual symptom into rigorous domain-expert technical objectives and metrics, paired with a crisp 1-sentence plain-language gloss so non-expert users can verify intent immediately without guessing jargon.
3. **Emit `<run_dir>/research-charter.md` (6-Block Expert Template)**:

```markdown
# Expert Research Charter — <project/module>

## 1. Expert Problem Reformulation (问题专业化定义)
- **User Intent (Plain Language)**: <1-sentence faithful restatement of what the user actually wants>
- **Domain & Expert Objective**: <domain-expert reframing, exact mathematical/system formulation, and failure taxonomy>

## 2. Grounded Baseline & Observed Ceiling (当前基线与已知瓶颈)
- **Verified Baseline**: <exact metrics, splits, cost/latency assumptions from repo artifacts>
- **Baseline / Oracle Audit (`Gate -0.5`)**: <verified clean vs. defects found in existing panel/evaluator/cache>
- **Observed Ceiling / Unresolved Gaps**: <measured ceilings or structural gaps>

## 3. Hard `[DEAD_END]` Blacklist (严禁重复踩坑清单)
- <list every falsified heuristic/direction from LEARNINGS.md / SIM / prior runs>

## 4. Non-Negotiable Domain Guardrails & Leakage Firewall (不可退化底线与防泄漏铁律)
- **True Hard Constraints (Immutable)**: <real-world capital/risk/latency/live physics bounds and the user's ultimate objective>
- **Inherited Soft Shell (Explicitly Breakable)**: <current sleeve topology, rebalance cadence, modeling family, legacy asset pool, or local cache schema — replaceable when `SCOPE_EXHAUSTED` or higher-ceiling paradigms exist>
- **Pain-Point Floor Metrics**: <user's explicit pain points locked into Guard-Metric, e.g. recall, oversize_rate, max_dd>
- **Causality / Split Isolation**: <sealed holdouts NEVER touched during discovery/tuning; track cross-run opens in `autoresearch/holdout-ledger.json`; strict T-1 / leakage rules>
- **Anti-Pre-Baking Rule**: <no pre-wired toggle cages in Phase 1 before probing>

## 5. Orthogonal Breakthrough Axes & External Search Targets (正交破界方向与检索靶点)
- **Axis 1–3**: <genuinely orthogonal structural axes + >=1 counter-prior hypothesis>
- **Axis Ω (Greenfield Clean-Slate Paradigm)**: <at least one blank-slate route built strictly from True Hard Constraints, ignoring the incumbent soft shell (e.g., standalone sub-engine, different cadence, model replacement, or expanded tool/data boundary)>
- **External Search Targets**: <concrete non-incumbent arXiv / OSS / cross-domain / local Wiki queries to break LLM prior>

## 6. Success Criteria, Kill Thresholds & Execution Route (成败标准、淘汰线与执行路线)
- **Route**: <discover -> reason -> plan -> rsi | staged-research>
- **Minimum Practical Effect Size (MPES)**: <minimum net gain required to justify added data/maintenance/operational complexity before running heavy G2 stress grids>
- **Pass / Kill Bars**: <exact probe falsification bar and promotion bar>
```

---

## 3. Single-Batch Alignment & Downstream Lock

- **Never ask twice**: In Orchestrator mode, merge this Research Charter preview directly into the Section 3 Sign-Off Brief (`ask_user_question`); in standalone `discover` or `rsi`, present it in the single upfront `ask_user_question` confirmation.
- **User Options**: offer `批准专业任务书并启动 (Recommended)` alongside brief customization/scope adjustments.
- **Persistent Anchor**: Save the user-confirmed charter to `<run_dir>/research-charter.md` and pass `"charter_path": "<run_dir>/research-charter.md"` inside `handoff.json`.
- **Whole-Lifecycle Binding**:
  - `discover` Phases 1–5 execute against this Charter;
  - Swarm workers (`explorer-*`, `live-critic`) and non-swarm `wildcard` read `research-charter.md` to enforce dead-ends and pain-point floors;
  - `eval-guard.cjs` denies writes to `research-charter.md` once an RSI run is active (`rsi-manifest.json`);
  - `workflows/rsi-critic.py` loads `research-charter.md` automatically during Phase 3 #blind audit to verify zero `[DEAD_END]` regressions and full guardrail compliance.
