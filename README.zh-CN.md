<div align="center">

[English](README.md) · [简体中文](README.zh-CN.md)

# Autoresearch (`Minokun/autoresearch-swarm`)

**让 [Google Antigravity](antigravity-plugin/)、[Claude Code](https://docs.anthropic.com/en/docs/claude-code)、[DeepSeek Harness (DSH)](dsh-plugin/)、[Devin](devin-plugin/)、[OpenCode](https://opencode.ai)、[OpenAI Codex](https://developers.openai.com/codex)、[pi](https://github.com/earendil-works/pi-coding-agent) 或 Muse 成为永不松懈的自主迭代与自我进化（RSI）引擎。**

本仓库为 [uditgoenka/autoresearch](https://github.com/uditgoenka/autoresearch) 的持续维护 Fork，核心思想源于 [Karpathy 的 autoresearch](https://github.com/karpathy/autoresearch)：**限定作用域 + 机械化指标验证 + 自主循环迭代 = 复利式提升**。

[![Antigravity](https://img.shields.io/badge/Antigravity-Plugin-4285F4)](antigravity-plugin/)
[![Claude Code Skill](https://img.shields.io/badge/Claude_Code-Skill-blue?logo=anthropic&logoColor=white)](https://docs.anthropic.com/en/docs/claude-code)
[![DSH](https://img.shields.io/badge/DeepSeek_Harness-Plugin-6366F1)](dsh-plugin/)
[![Devin](https://img.shields.io/badge/Devin-Plugin-0EA5E9)](devin-plugin/)
[![OpenCode](https://img.shields.io/badge/OpenCode-Skill-purple)](https://opencode.ai)
[![Codex](https://img.shields.io/badge/Codex-Skill-green?logo=openai&logoColor=white)](https://developers.openai.com/codex)
[![pi](https://img.shields.io/badge/pi-Extension-teal)](https://github.com/earendil-works/pi-coding-agent)
[![Version](https://img.shields.io/badge/version-2.3.11-blue.svg)](https://github.com/Minokun/autoresearch-swarm/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Based on](https://img.shields.io/badge/Based_on-Karpathy's_Autoresearch-orange)](https://github.com/karpathy/autoresearch)

<br>

*「设定目标（GOAL） → Agent 自动跑循环（LOOP） → 醒来直接验收经过验证的成果」*

*你不需要等待 AGI。你只需要明确的目标、机械化的验证器、防泄漏隔离墙，以及能够沉淀记忆的闭环。*

**全面支持 Google Antigravity、Claude Code、DeepSeek Harness (DSH)、OpenAI Codex、Devin、OpenCode、pi 与 Muse，覆盖 16 个核心命令、确定性 CLI 工具链与验证体系；其中 Antigravity、Claude Code、DSH、OpenAI Codex、Devin 与 pi 原生提供运行时安全护栏，Antigravity、Claude Code Agent Teams、DSH 与 OpenAI Codex Multi-Agent 原生支持三模式 Swarm 并行编排。**

> **v2.3.11 (`v3.1.1`) — 无损深度轻量化产品决策链、对称盲审接线与裁判提升门槛修复：** 将 `improve --depth shallow` 重构为 **先反先验外搜、再审代码资产、再算经济账防漏水** 的 5 轮精简流（按中文友好的 `<= 120` 行上限与条目约束防截断、支持已有上下文免二次弹窗、冲突升级自动 `USER_INTERRUPT` 停链）；串联 `reason` 时跳过冗余的独立 Swarm 红队与未请求的批量 PRD（保留内联预案并将 `4 轮 / 收敛 2 轮 / 3 裁判` 改由下游交接转发）；在 `reason.md` 对称透传有界硬约束（`<= 10` 条）与 `experiment_seed`，新增每份候选 `<= 250` 行**高密度精简约束**消灭百 KB 盲审包膨胀；分诊路由拆分成熟仓库增量优化（Sub-Lane A）与 0→1 新立项（Sub-Lane B），新增 **AI-SaaS 误路由纠偏**与 **6 块紧凑研究宪章**（零影响 `discover`/`rsi`）；并修复 `scripts/blind-judge.mjs` 在第 3 名旧擂主被淘汰时被前两名微弱分差误锁死 `material_upgrade` 的问题。

> **v2.3.10 (`v3.1`) — 领域防作弊按需清单 + 阶段门控台账 CLI + 复盘手册沉淀 + `Confirm` 崩溃归类 + 多运行晨间巡检：** 新增按需加载的 **`references/domain-anti-goodhart.md`**（覆盖量化组合交易与视觉检测两大领域常见作弊陷阱与守护指标，自动固化进研究任务书供盲审核查）；**`rsi-gate.mjs stage`**（`register` / `complete` / `status`）支持无运行清单前置注册、`G0 -> G1 -> G2` 顺序门控与防篡改校验；**`learnings.mjs playbook`** 补齐方法论手册（80 行上限、`[PIN]` 保留与 FIFO 淘汰、worktree 原仓解析）以及四宿主 `eval-guard` 与回滚保护、人工确认收尾沉淀；**`Confirm` 独立超时 `--confirm-timeout` 与基础设施崩溃归类** 彻底避免超时/环境异常污染去重黑名单与失败熔断计数；新增 **`eval-tsv.mjs audit-runs` / `/autoresearch:evals --audit-runs`** 一键汇总多运行与关联 worktree 状态。

> **v2.3.09 (`v3`) — 专家研究任务书编译 + 实证破界挖掘 + 10 项盲审与实战控制面加固（`research-charter` + `discover` + `staged-research` + `reason` 收敛门禁）：** 针对非领域专家简短输入、算法/量化/ML/系统研究易困于“预置开关调参”，以及辩论模式范围蔓延/微差空转问题，新增 **Phase -1 专家研究任务书编译器（`research-charter-protocol.md`）**——自动读取仓库基线、历史 `SIM`/`LEARNINGS` 与领域知识后重写为 **6 块专家级研究任务书（`research-charter.md`）**（配大白话对齐、基线、`[DEAD_END]` 黑名单、痛点红线与正交方向）；新增 **`/autoresearch:discover`** 实证破界引擎（多维误差切片、Scope Oracle 上限与最简非 AI 结构对照 TS-RSI、强制 `WebSearch` + 本地 Wiki 检索、正交轴与反先验假设、`Propose–Probe–Compose` 轻量探针证伪、**探针到全真差异清单 + 指标自洽校验 + 强制三件套落盘**）；**`/autoresearch:reason`** 增加 **范围锚点 + 冻结副产物附录**、`[BLOCKING]`/`[MINOR]` 阻断分级与短路收敛、盲审保持隔离的 **实质改进门槛（`--incumbent` / `--min-score-delta 3`）**；控制面补齐 **`discard-local`** 与 **`sim record-probe`**、**分级新颖性门控**、**Pareto 垫脚石档案**、**Auto-Pivot**、Antigravity **零历史非 Swarm `wildcard`**、**重轨阶段门禁**、**10 项独立盲审**（含多杠杆消融/LOO 核查 `multi_lever_ablation_verified`）、**4 条件无缝交接 `discover → rsi`**，并修复 `rsi-gate.mjs` 简报嵌套对象展示、`checkDiffClaimConsistency` 上下文匹配、SIM 全量 `bucket_deltas` 与留出集规则强制校验。

> **Fork-and-Flush 跳出局部最优：** 指标循环与 RSI 循环依据 [Cai et al. (arXiv:2610.07447)](https://arxiv.org/abs/2610.07447) 机制跳出平台期——在预算的 33%、66% 处或连续 5 轮未出现 `keep` 时，从当前最优提交派生 K 个**干净上下文**分支各自短跑并择优合并。默认一半分支随机探索，另一半由只读结果日志的无状态 Advisor 分配差异化实验（[Zhang et al., arXiv:2610.07625](https://arxiv.org/abs/2610.07625)），可通过 `Guided: R` 调节比例。详见 [guide/autoresearch.md](guide/autoresearch.md#getting-unstuck-fork-and-flush)。

> **Autonomous Orchestrator 自动编排器：** 直接对 `/autoresearch` 输入一句大白话目标（不写 `Metric:`/`Verify:`），它会自动完成目标分类、推导可验证的 Success 判据、向你确认一次后自动串联子命令循环推进，直到达成目标；若附带 `Metric:`/`Verify:`，则走经典单指标循环。详见 [guide/autoresearch-orchestrator.md](guide/autoresearch-orchestrator.md)。

<br>

[本 Fork 增强特性](#本-fork-核心增强-v2311) · [工作原理](#工作原理) · [命令总览](#命令总览) · [快速开始](#快速开始) · [RSI / CRSI 详解](#autoresearchrsi--rsi--crsi-模块自我进化闭环) · [指南目录](guide/) · [常见问题](#常见问题)

</div>

---

```
     PLAN             LOOP             RSI              DEBUG             FIX             SECURE            SHIP
 ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐
 │ 设定目标 │     │ 修改代码 │     │ 四重门禁 │     │ 排查定位 │     │ 错误归零 │     │ STRIDE   │     │ 变更清点 │
 │ 指标范围 │────▶│ 机械验证 │────▶│ 锁/SIM记忆│────▶│ 假设验证 │────▶│ 逐个修复 │────▶│ OWASP 扫 │────▶│ 预检演练 │
 │ 验证干跑 │     │ 保留/回滚 │     │ 独立Critic│     │ 证据归因 │     │ 测试护航 │     │ 红队攻防 │     │ 确认发布 │
 └──────────┘     └──────────┘     └──────────┘     └──────────┘     └──────────┘     └──────────┘     └──────────┘
 /autoresearch:   /autoresearch    /autoresearch:   /autoresearch:   /autoresearch:   /autoresearch:   /autoresearch:
   plan                              rsi              debug            fix              security         ship

 ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐
 │ 需求追问 │     │ 边界穷举 │     │ 五专家组 │     │ 对抗辩论 │
 │ 八大人格 │     │ 十二维度 │     │ 事前挑刺 │     │ 盲评收敛 │
 │ 挖掘约束 │     │ 饱和收敛 │     │ 风险共识 │     │ 选出最优 │
 └──────────┘     └──────────┘     └──────────┘     └──────────┘
 /autoresearch:   /autoresearch:   /autoresearch:   /autoresearch:
   probe            scenario         predict          reason

 ┌──────────┐     ┌──────────┐     ┌──────────┐     ┌──────────┐
 │ 代码侦察 │     │ 需求调研 │     │ 日志分析 │     │ 基线对比 │
 │ 文档/Wiki│     │ ICP 痛点 │     │ 趋势拐点 │     │ 八维门禁 │
 │ 校验修复 │     │ 生成 PRD │     │ 平台诊断 │     │ 稳定裁决 │
 └──────────┘     └──────────┘     └──────────┘     └──────────┘
 /autoresearch:   /autoresearch:   /autoresearch:   /autoresearch:
   learn            improve          evals            regression
```

---

## 本 Fork 核心增强 (`v2.3.11`)

本仓库默认分支 `main`（原库对照镜像保存于 `upstream-master`）在默认开启的 Tri-Mode Swarm 并发引擎、`v2.3.10` 领域防作弊与巡检工具链、`v2.3.09` 实证破界与 10 项盲审、`v2.3.08` 仓库感知深度分诊、`v2.3.07` Token 减法、`v2.3.06` 去重/自代谢记忆及 RSI/CRSI 控制面基础上，于 `v2.3.11` 完成 **无损挖掘与排雷深度的产品决策流轻量化改造与盲审剧本修复**：

1. **`v2.3.11` (`v3.1.1`) 无损轻量化产品决策链、对称盲审接线与裁判门槛修复**
   - **反先验优先的浅层精简调研（`improve.md --depth shallow`）**：遵循 Auto-Scale Guard 自动串行，第 1 轮先独立执行脱离代码先验的外部竞品/人群 `WebSearch`（阻断确认偏误），第 2–3 轮集中完成仓库资产/契约/LCP 与经济账/防漏水审计，第 4–5 轮做靶向补充并支持浅层早期饱和；统一按行数与条目限制（单份 `research-findings.md <= 120` 行，绝不按字节截断中文内容），补上 `Setup` 上下文优先与冲突升级停链（`USER_INTERRUPT`）。
   - **去重红队与对称冷启动 `reason.md` 接线**：串联 `--chain reason` 时跳过重复的独立 Mode B Swarm 红队及未显式请求的批量 PRD（保留每条 2 行内联预案与 `experiment_seed`，下游参数由交接阶段透传）；将带 `file:line`/实测数据的有界硬约束（`<= 10` 条）对称注入全部 5 个冷启动角色共享上下文，增加每份候选 `<= 250` 行高密度约束防止百 KB 盲审包膨胀，并无损透传 `charter_path` 与 `experiment_seed` 对接 `plan` / 后续开发。
   - **产品双子路分诊、AI-SaaS 误路由纠偏与 6 块紧凑宪章（`orchestrator-routing.md`、`research-charter-protocol.md`）**：拆分成熟仓库增量优化（Sub-Lane A）与 0→1 新赛道/新人群探索（Sub-Lane B）；AI 应用代码库若仅因包含模型/提示词路径被误判进科研 `rsi`，自动纠偏回产品通道同时严守 `discover`/`rsi` 算法隔离；新增保留全部 6 块的紧凑宪章模板（保留 `[DEAD_END]` 召回，仅略去重复外搜）。
   - **修复第 3 名旧擂主 `material_upgrade` 误锁死（`scripts/blind-judge.mjs`）**：当新生前两名分数接近（`marginal`）但均显著领先掉到第 3 名的旧擂主且超过阈值时，正确放行实质升级不再误锁旧版。
2. **`v2.3.10` (`v3.1`) 领域防作弊、阶段台账、方法论手册、`Confirm` 崩溃隔离与晨间巡检**
   - **按需领域防作弊清单（`references/domain-anti-goodhart.md`）**：提炼量化/组合/交易与视觉/检测/机器学习两大通用领域的常见 Goodhart 陷阱与守护指标映射，仅在命中对应领域时按需加载并固化进 `research-charter.md` 由盲审自动核查，入口 `SKILL.md` 保持零膨胀。
   - **分阶段门控台账 CLI（`rsi-gate.mjs stage`）**：新增 `stage register`、`complete` 与 `status` 子命令，支持无 `rsi-manifest.json` 场景前置预注册、标准锁定防事后修改以及 `G0 -> G1 -> G2` 顺序门控校验，匹配 `eval-guard` 禁止手写台账的保护策略。
   - **结构化复盘手册与跨宿主护栏对齐（`learnings.mjs playbook`）**：补齐 `PROBE`/`BASELINE`/`SEARCH`/`TRAP` 方法论沉淀、默认 80 行上限、关键经验 `[PIN]` 防淘汰、`--prune` 自动裁剪与 `--resolve-origin` 跨 worktree 原仓解析；同步放行 `eval-guard`（Antigravity/Claude/DSH/Devin）与 `rsi-gate` 回滚白名单，并在 `discover` / `rsi` 收尾接入人工确认蒸馏步骤。
   - **`Confirm` 阶段崩溃归类与独立超时（`rsi-gate.mjs`、`rsi.md`）**：新增可选 `--confirm-timeout <sec>`；确认阶段遇到超时、非零退出或无有效指标解析时统一记为 `crash` 并触发回滚，不写入 `discard-noise` 去重黑名单也不累增连续失败计数。
   - **多运行晨间巡检（`eval-tsv.mjs audit-runs`、`evals.md --audit-runs`）**：支持时间窗口与类型过滤、关联 worktree 运行发现、损坏产物容错降级，并联合读取评测日志、盲审结论、Swarm 状态与阶段台账输出紧凑巡检汇总表。
2. **`v2.3.09` (`v3`) 专家研究任务书、实证破界挖掘、10 项盲审与收敛加固（`research-charter` / `discover` / `reason` / `staged-research`）**
   - **Phase -1 专家研究任务书编译器（`references/research-charter-protocol.md`）**：自动把非专业/简短的用户输入结合代码、回测/评测历史与领域方法重写成 **6 块专家级研究任务书（`research-charter.md`）**（配大白话解读、基线、死路黑名单、痛点红线、正交方向与检索靶点），合并在同一次拍板里确认后由 `eval-guard` 与 10 项盲审全程锁定防跑偏（支持 `--no-charter` 跳过）。
   - **算法/量化/系统实证挖掘引擎（`/autoresearch:discover`）**：面向研究型任务（量化/ML/CV/系统自动默认路由），依次完成「多维误差切片（`discovery-state.json`）→ Scope Oracle 上限与最简非 AI 结构对照 → 强制外部 `WebSearch` 与本地 Wiki/记忆检索破界 → 正交结构轴 + 反先验假设 → `Propose–Probe–Compose` 轻量探针证伪」，并在收口前强制完成 **探针到全真差异清单（`probe_to_prod_gaps`）、指标自洽校验与三件套落盘检查**。
   - **辩论收敛门禁与范围防蔓延（`reason.md`、`scripts/blind-judge.mjs`）**：引入 **范围锚点 + 冻结副产物附录** 隔离无关内部问题（调研/决策类任务默认 `Iterations: 4, Convergence: 2`）；反方明确区分 `[BLOCKING]` / `[MINOR]` 缺陷，第 2 轮起无阻断缺陷直接短路收敛；盲审保持匿名评分并由 `tally --incumbent Candidate-A --min-score-delta 3` 判定实质升级，消除 1 分微差死循环与平票误翻盘。
   - **本地失败全量入库、分级新颖性门控、Pareto 垫脚石与 Auto-Pivot**：`swarm-ctl.mjs discard-local` + `rsi-gate.mjs sim record-probe` 彻底消灭 `IMPLEMENTING` 僵尸锁并把本地失败机理写回 `sim-memory.json` 与 `probe-ledger.tsv`；分级新颖性门控同轴纯调参仅放行 1 次而始终放行 `bugfix_on_prior`；`stepping-stone` 最多保种 4 个正交优胜分支并计算零重叠杂交组合；连续空转触发 `ACTION=PIVOT_RECOMMENDED` 自动熔断升维；Antigravity `wildcard` 强制走零历史非 Swarm 隔离。
   - **重轨研究、10 项盲审与 `rsi-gate.mjs` 实战修复**：`references/staged-research-protocol.md` 接管造数据、远端 GPU 训练与架构替换；`workflows/rsi-critic.py` 升级为 **10 项独立盲审**（含 `attribution_evidence_verified`、`structural_baseline_checked` 与多杠杆消融核查 `multi_lever_ablation_verified`）；支持 **4 条件无二次弹窗直通 `discover → rsi`**；`rsi-gate.mjs` 完善护栏缓冲提示、简报嵌套对象 JSON 展示（消灭 `[object Object]`）、上下文感知声明校验、全量 SIM `bucket_deltas` 记账与留出集无前缀规则强制拦截。
2. **`v2.3.08` 仓库感知自主深度分诊与无损阶段交接**
   - **模型主导的五维深度分诊（`orchestrate.sh triage`、`evolve-system`）**：收到自然语言目标后，先以只读方式快扫里程碑文档、核心模块、测试与回测/留出集脚手架及历史 `LEARNINGS.md` / `sim/*.json`，按地基健康、实证/需求挖掘、方案辩论、指标设计、强制 **RSI 自动升格**（命中量化/ML/算法/高过拟合/多模块演进自动上 RSI，且默认优先走 `discover`）做五维研判，并以大白话输出证据支撑的路线简报由你拍板。
   - **上游 → RSI 无损交接**：`discover.md`、`reason.md`、`plan.md` 与 `rsi.md` 支持自动吸纳上游 `handoff.json` 结论与约束，贯穿 `discover → reason → plan → rsi` 全链路（产品 PRD 保留 `improve`），同时进入 `rsi` 仍严格执行四门禁审计、`screen-cmd` 与 SHA256 不可变锁定。
3. **`v2.3.08` 长程实战加固：同家族选模、双端护栏、保软链同步与自愈引导**
   - **同家族默认路由与双端阶段命名空间护栏**：Swarm 动态路由与配额回退优先同模型家族/供应商以减少跨供应商 `429`（`references/swarm-protocol.md`）；`rsi-gate.mjs evaluate` 在保留原有无前缀指标同时注入 `verify.*` / `confirm.*` / `guard.*` 阶段键，支持 `Guard-Metric` 同步锁死 Verify 与 Confirm 核心底线，避免过拟合消耗封存 Holdout。
   - **保软链 `worktree-sync`、安全清理放行与自愈提示**：`rsi-gate.mjs worktree-sync` 一键将活跃 Worker 工作树同步到新基线同时完整保留未跟踪软链；`dangerous-cmd-block.cjs`（Claude、Antigravity、Devin）精确放行无变量无穿越的 `.autoresearch-worktrees/` 清理与临时候选分支删除（`rsi-cand-*`、`ar-tmp-*`、`ar-fork-*`）；`Unknown --problem-id` 与 `STALE_BASE` 报错附带可执行自愈指引。
4. **Token 减法优化（`v2.3.07`）**：编译期 `strip_host_blocks` 按宿主裁剪、`SKILL.md`（`-43.0%`）与 7 条 Mode B/C 协议瘦身、5 个控制面 CLI 默认紧凑单行 JSON（`--pretty` / `AR_PRETTY_JSON=1` 可选还原）、连续 `trigger_fork` 缓存、`sim show --since-round --summary --problem-id`、`swarm-ctl --slim` + `board --limit --summary`、带防失忆 `[Prior negative/dead-ends]` 的 `eval-tsv.mjs tail`、KV 前缀重排（`fork-and-flush.py` LCP `85.5%–87.7%`）、确定性 `multi-seed-confirm.py` 与 Hook 稳态去重。
5. **`--scope-hash` 去重、自代谢记忆与四宿主 `eval-guard` 对齐（`v2.3.06`）**
   - **免 git 预提交与串行去重**：`swarm-ctl.mjs hash-files` + `submit --scope-hash` 预提交去重，以及 `rsi-gate.mjs` `<run_dir>/seen-hashes.json` 串行回滚去重。
   - **自代谢记忆（`scripts/learnings.mjs`）**：一等 `[CORRECTION]` 规则、`[scope:<glob>]`、单调 `[L-xxx]` ID（`os.tmpdir()` 独占锁）、CJK 感知 `<=800` token BM25 + `<=320` token 置顶槽位、Coordinator `--resolve-origin`、`supersede` 与人工确认 `consolidate --apply`。
   - **机械验证与五宿主护栏对齐**：`stdin`-only 防 ReDoS `scripts/assert-eval.mjs`、`rsi-gate.mjs cmdInit` 命令筛查、`protected_hashes` + `external_tool_hashes` 双域锁定、静态防作弊 diff 探针、安全 Phase 0 自动发现（`plan.md` / `rsi.md`），以及 **Antigravity**、**Claude Code**、**DSH**、**OpenAI Codex**、**Devin** 五宿主统一 linked-worktree、Swarm 控制面与 `origin_repo_root` `LEARNINGS.md` 保护。
6. **三模式默认开启的 Swarm 引擎（`references/swarm-protocol.md`、`scripts/swarm-ctl.mjs`）**
   - **默认开启 + 优雅降级 + Auto-Scale Guard + 多模块分层并行**：在支持 Swarm 的宿主（Antigravity 原生 `swarm`、Claude Code Agent Teams、DSH `dsh-agent-team`、OpenAI Codex Multi-Agent `spawn_agent` + `.codex/agents/autoresearch-*.toml`）上**默认启用**，支持 `--no-swarm` / `--serial` 显式退回串行（`--swarm` 别名，`--dry-run` 预览拓扑），无团队原语时自动降级，**Auto-Scale Guard**（`[swarm] auto-serial: <reason>` + `--execution-mode` / `--serial-reason` 留痕）自动回落小任务，多模块互斥时按 **Mode C** 并发分片。
   - **Mode A / Mode B / Mode C**：**Mode A-RSI**（`coordinator` + `rsi-gate.mjs`、`diagnostician`、`#debate` 隔离 `wildcard`、`live-critic`、`STALE_BASE` cherry-pick、`#blind` 终审）与 **Mode A-Classic**；**Mode B**（`predict`、`reason` 零历史 `#blind` + `blind-judge.mjs`、`probe --mode autonomous`、`improve` Pre-mortem）；**Mode C**（`security`、`debug` Race-to-Repro `[FOUND_REPRO]`、`fix`、`improve`）。
7. **五宿主原生护栏 + 四宿主 Swarm + `v2.3.04` 成对 Holdout / Worktree 门禁**
   - **Google Antigravity（`antigravity-plugin/`）**：原生 `swarm` + `workspace:"share"` + `swarm_monitor` + `run_workflow` `#blind`（`workflows/rsi-critic.py`）+ 支持 linked-worktree 与 `origin_repo_root` 的 `eval-guard.cjs`。
   - **Claude Code（`claude-plugin/`）**：Agent Teams（`TeamCreate` / `SendMessage` / `TaskCreate` / `isolation: "worktree"`，`wildcard` 与 `#blind` 裁判使用非团队 `Agent` 隔离）+ linked-worktree `eval-guard.cjs` + 感知 Swarm 状态的 `subagent-context.cjs`。
   - **DeepSeek Harness（`dsh-plugin/`）**：`transform.sh --dsh`、`install.sh --dsh`、`subagent(cwd=worktree)` + `team_task_*`（`dsh-agent-team`）+ 原生 `workflow` `#blind` + **0-LLM-tool Cordis 护栏插件**（`dsh-autoresearch-guard`）。
   - **OpenAI Codex（`plugins/autoresearch/`）**：`transform.sh --codex`、`install.sh --codex`（Skill + 5 个 `.codex/agents/autoresearch-*.toml` 角色模板 + `hooks.json` 护栏）、默认开启的多智能体 Swarm（`spawn_agent` / `send_input` / `wait_agent` / `close_agent` + 独立 worktree 隔离、零历史 `autoresearch-blind-judge`），以及覆盖 `Bash`/`apply_patch` 与 linked-worktree 的 `eval-guard.cjs` + `subagent-context.cjs`。
   - **Devin（`devin-plugin/`）与 `v2.3.04` 成对 Holdout / Worktree 门禁**：原生支持 Devin CLI / Desktop（`transform.sh --devin`、`install.sh --devin`、`PreToolUse` + `UserPromptSubmit` 护栏）以及 `v2.3.04` 基线与当前最优成对 sealed holdout 对比和 `rsi-gate.mjs` worktree 控制命令。
8. **`/autoresearch:rsi` 控制面、确定性 CLI 工具链与跨会话知识复利**
   - **4 门禁就绪度审计（`L1_AUTO` / `L2_GATED` / `L3_BLOCKED`）**、**SHA256 不可变验证器与 Holdout 锁定**（`scripts/rsi-gate.mjs`）、**SIM / CRSI**（`autoresearch/sim/<module>.json`）、**10 项反 Goodhart 独立 Critic 与人工 Promotion Brief**（**绝不自动 merge 或部署**），配合全套确定性 CLI（`swarm-ctl.mjs`、`rsi-gate.mjs`、`assert-eval.mjs`、`eval-tsv.mjs`、`blind-judge.mjs`、`fork-select.mjs`、`learnings.mjs`）、`references/algorithm-experiment-protocol.md`、`references/knowledge-loop.md` 与 `references/product-optimization-zh.md`。

---

## 工作原理

```
LOOP（默认有界 N 轮，或达成目标为止）：
  1. 审查当前状态 + git 历史 + results 日志（+ SIM 记忆与 LEARNINGS）
  2. 基于已验证经验、已证伪死路和未尝试方向，提出 1 个明确假设
  3. 仅在 Scope 白名单内做 ONE 项原子修改
  4. 提交（或通过 rsi-gate 门禁检查后原子提交）
  5. 运行机械验证（Verify、多种子 Confirm、Guard 安全网）
  6. 有提升 → keep 保留；退步/噪声/护栏失败 → 自动回滚；崩溃 → 修复或跳过
  7. 记录到 *-results.tsv 与 SIM 因果归因
  8. 循环直至轮数用尽、平台期触发 Fork-and-Flush，或达成目标
```

每一次有效改进叠加保留，每一次失败自动回滚，全程以 TSV 结构化记录。

### 启动前准备（Setup Phase）

进入正式迭代前，Agent 会先完成一次一次性检查：
1. **读上下文**：通读 `Scope` 内文件，并检索 `autoresearch/LEARNINGS.md` / SIM 历史经验
2. **明确目标**：提取或引导确认机械化指标
3. **划定边界**：区分可编辑文件（`Scope`）与只读/受保护资产（`Protect` / `Holdout`）
4. **建立基线**：运行第 0 轮基线评测
5. **确认开跑**：展示配置并开始自主迭代

### 8 条铁律

| # | 原则 |
|---|---|
| 1 | **默认有界**：每个循环命令都有默认轮数上限；仅在显式指定 `Iterations: unlimited` 时放开 |
| 2 | **先读后写**：改代码前先读懂上下文 |
| 3 | **每轮只改一件事**：保持原子修改，坏了立刻知道原因 |
| 4 | **搜索信号与验收独立**：禁止“看起来不错”的主观判断；被优化的指标本身不能替代行为回归验证 |
| 5 | **失败自动回滚**：未过关的修改立即还原 |
| 6 | **简洁优先**：指标持平但代码更简洁 = 保留 |
| 7 | **Git 即记忆**：实验提交统一带 `experiment:` / `rsi:` 前缀，每轮先读 `git log` 与 `git diff` |
| 8 | **卡住时深挖/分叉**：重读源码、组合近似有效改动、触发 Fork-and-Flush 或切换思路 |

---

## Hooks 与安全护栏

Hook 是纵深防御护栏（非操作系统级沙箱）。**Google Antigravity**、**Claude Code**、**DeepSeek Harness (DSH)**（0-LLM-tool Cordis 插件 `dsh-autoresearch-guard`）、**OpenAI Codex** 与 **Devin** 原生内置运行时护栏；**pi** 通过扩展事件提供等价护栏；OpenCode 与 Muse 提供核心 15 命令与脚本体系（不含运行时 Hook）。

### 保护项一览

| Hook | 作用 | 触发时机（Claude Code / Antigravity / DSH / Codex / Devin） |
|---|---|---|
| **eval-guard** *(Antigravity / Claude Code / DSH / Codex / Devin)* | 自动解析 linked worktree 上下文（`worktree-prep` / `isolation: "worktree"`）；拦截读取 `Holdout:` 路径，拦截修改或 `apply_patch` `rsi-manifest.json`、`rsi-results.tsv`、`sim-memory.json`、`swarm-state.json`、`swarm-board.jsonl`、锁定验证器与 `autoresearch/sim/`，并对越出 `Scope` 的写入触发人工确认（DSH 侧为 `ctx.tools.guard` + `tools/pre-execute`） | `PreToolUse` / `ctx.tools.guard` |
| **scout-block** *(Claude Code)* | 阻止遍历 `node_modules/`、`.git/`、`__pycache__/`, 等目录撑爆上下文 | `PreToolUse` |
| **privacy-block** | 阻止读取或写入 `.env`、SSH 密钥、凭据等敏感文件 | `PreToolUse` |
| **dangerous-cmd-block** | 拦截 `git push --force`、`rm -rf`、`git reset --hard` 等高危命令 | `PreToolUse` |
| **iteration-context** | 在上下文压缩后重新注入最近几轮 TSV 迭代记录 | `UserPromptSubmit` / `PreInvocation` |
| **subagent-context** *(Claude Code / Codex)* | 解析 linked worktree 并注入活跃 RSI Manifest、`incumbent_sha`、允许范围及 Swarm 状态（`Mode`、`Evaluations`、`Critique Cap`、`wildcard` 隔离规则） | `SubagentStart` |
| **dev-rules-reminder** *(Claude Code)* | 上下文压缩后重申计划路径与编码规范 | `UserPromptSubmit` |
| **simplify-gate** *(Claude Code)* | 单文件超过 400 行告警、800 行阻止发布 | `UserPromptSubmit` |
| **session-init** *(Claude Code)* | 会话启动时初始化项目上下文 | `SessionStart` |
| **stop-notify** *(Claude Code)* | 会话结束时发送终端通知及可选 Webhook | `SessionEnd` |

### 环境变量开关

所有 Hook **默认开启**，仅在排查问题时按需关闭：

```bash
export AR_DISABLE_SCOUT_BLOCK=1
export AR_DISABLE_PRIVACY_BLOCK=1
export AR_DISABLE_DANGEROUS_CMD_BLOCK=1
# 其他 hook 同理
```

可选配置会话完成 Webhook 通知：

```bash
export AR_NOTIFY_WEBHOOK=https://hooks.slack.com/services/...
```

可在项目根目录放置 `.ckignore`（gitignore 语法）自定义跳过目录。更多细节见 [guide/hooks.md](guide/hooks.md)，发版核对清单见 [scripts/release.md](scripts/release.md)。

---

## 命令总览

| 命令 | 用途 | 默认轮数 |
|---|---|---|
| `/autoresearch` | **经典模式：**改 → 验 → 保留/回滚单指标循环 · **Orchestrator 编排：**给一句大白话目标，自动推导判据并串联子命令闭环 | 25 / 目标有界 |
| `/autoresearch:rsi` | **RSI / CRSI 进化闭环：**4 门禁审计 → SHA256 验证器锁 → SIM 驱动诊断循环 → 9 项独立 Critic → 人工 Promotion Brief | 20 |
| `/autoresearch:discover` | **实证破界挖掘引擎：**误差切片 → Oracle 上限与傻瓜对照 → 外部检索破界 → 正交轴与 `Propose–Probe–Compose` | 一次性/探针 |
| `/autoresearch:plan` | 把模糊想法转化为经过 dry-run 校验的 `Scope`/`Metric`/`Verify` 配置 | 一次性 |
| `/autoresearch:debug` | 科学假设驱动的 Bug 猎手（假设 → 实验 → 证伪） | 15 |
| `/autoresearch:fix` | 按阻塞优先级逐个消除测试/类型/Lint/构建错误直至归零 | 20 |
| `/autoresearch:security` | STRIDE 威胁建模 + OWASP Top 10 + 四重红队只读安全审计 | 15 |
| `/autoresearch:ship` | 8 阶段通用发布流水线（PR / 部署 / 文章 / 营销 / 发版） | 线性 8 阶段 |
| `/autoresearch:scenario` | 围绕 12 个维度穷举边界与异常场景直到饱和 | 20 |
| `/autoresearch:predict` | 5 位专家人格事前辩论（架构/安全/性能/可靠性/魔鬼代言人） | 一次性 |
| `/autoresearch:learn` | 侦察代码库 → 生成文档/Wiki → 校验 → 修复闭环 | 10 |
| `/autoresearch:reason` | 无客观指标场景下的对抗辩论 + 盲评裁判收敛 | 8 |
| `/autoresearch:probe` | 8 种对抗人格联手追问需求与代码库，挖掘隐藏约束 | 15 |
| `/autoresearch:improve` | 产品/SaaS 调研：ICP 痛点、竞品缺口与 RICE 排序，产出分层方案与 PRD（算法/量化/系统请用 `discover`） | 15 |
| `/autoresearch:evals` | 分析 `*-results.tsv` 趋势、平台期与跨轮效率对比 | 一次性 |
| `/autoresearch:regression` | 基于 `git worktree` 基线的 8 维度稳定性门禁（`STABLE` / `UNSTABLE`） | 一次性 |

**通用开关：** `Iterations: N`、`Iterations: unlimited`、`--evals`、`--evals-interval N`、`--chain <targets>`、`--<subcommand>`、`--no-swarm` / `--serial`、`--swarm`、`--dry-run`、`--shared-resource`、`--no-fork`、`Forks: K`、`Guided: R`。

> **Google Antigravity 用户：** 直接用自然语言或 `autoresearch <子命令>` 触发（如 `autoresearch rsi ...`、`autoresearch debug ...`），默认通过原生 `swarm` + `workspace:"share"` + `swarm_monitor` 并发协作，并用 `run_workflow` 执行 `#blind` Critic/盲评与 Fork-and-Flush。
>
> **DeepSeek Harness (DSH) 用户：** 使用 `autoresearch <子命令>` 触发，默认启用 `dsh-agent-team` + `subagent(cwd=worktree)` + 原生 `workflow` `#blind` 盲评与 0-LLM-tool `dsh-autoresearch-guard` 护栏。
>
> **Devin 用户：** 在 Devin CLI 或 Devin Desktop 中使用 `/autoresearch` 触发，内置 `eval-guard` / `privacy-block` / `dangerous-cmd-block` / `iteration-context` 护栏。
>
> **OpenCode 用户：** 使用下划线命令名（`/autoresearch_rsi`、`/autoresearch_debug`、`/autoresearch_fix` 等），16 个命令全部支持。
>
> **Codex 用户：** 通过 `$autoresearch` 提及触发（`$autoresearch rsi`、`$autoresearch plan` 等），默认启用 Multi-Agent Swarm（`spawn_agent` + `.codex/agents/autoresearch-*.toml` + 独立 worktree）与原生 `PreToolUse` / `UserPromptSubmit` / `SubagentStart` 护栏。

### 按意图速查表

| 我想做的事 | 推荐用法 |
|---|---|
| 只给一句大白话目标，让它自己串流程跑完 | `/autoresearch <目标>`（不写 Metric/Verify） |
| 高严谨度模块/算法/Prompt 自我进化闭环（防锁破坏+防刷分+跨轮记忆） | `/autoresearch:rsi` |
| 优化覆盖率、包体积、耗时等单一可量化指标 | `/autoresearch` |
| 限定迭代轮数 | 任意命令追加 `Iterations: N` |
| 不知道该怎么定义指标和验证命令 | `/autoresearch:plan` |
| 上线前做 STRIDE + OWASP 安全审计 | `/autoresearch:security` |
| 准备提 PR / 部署 / 发版 | `/autoresearch:ship` |
| 优化性能的同时保证不破坏现有测试 | 追加 `Guard: npm test` |
| 防止算法/随机评测中出现假阳性（Winner's Curse） | 配置 `Confirm:` / `Confirm-Seeds:` + `Min-Delta:` |
| 找出代码库里的隐藏 Bug | `/autoresearch:debug` |
| 把测试/类型/Lint/构建报错清到零 | `/autoresearch:fix` |
| 查出 Bug 后直接自动修 | `/autoresearch:debug --fix` |
| 仅检查发布前就绪清单 | `/autoresearch:ship --checklist-only` |
| 穷举功能的边界与异常场景 | `/autoresearch:scenario` |
| 生成测试用例场景 | `/autoresearch:scenario --format test-scenarios` |
| 动手前先让 5 位专家挑刺 | `/autoresearch:predict` |
| 多视角分析后再查 Bug | `/autoresearch:predict --chain debug` |
| 为新仓库生成架构文档或 Wiki | `/autoresearch:learn --mode init` |
| 变更后刷新现有文档 | `/autoresearch:learn --mode update` |
| 架构或技术选型对抗辩论 | `/autoresearch:reason --domain software` |
| 动手前深挖隐藏需求约束 | `/autoresearch:probe` |
| 澄清模糊需求后转成配置并开跑 | `/autoresearch:probe --chain plan,autoresearch` |
| 调研 ICP 痛点并规划下一步做什么（含 PRD） | `/autoresearch:improve` |
| 深度调研竞品并产出 PRD | `/autoresearch:improve --depth deep` |
| 分析历史 TSV 结果趋势与平台期 | `/autoresearch:evals` |
| 推送前验证是否引入回归（只认“绿→红”） | `/autoresearch:regression` |
| PR 门禁一条龙：预审 → 修复 → 复检 → 发布 | `/autoresearch:regression --predict --fix --ship` |

---

## 快速开始

### Google Antigravity

克隆 `Minokun/autoresearch-swarm`（默认分支 `main`）并将 `antigravity-plugin` 软链到 `~/.gemini/config/plugins/autoresearch`：

```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
mkdir -p ~/.gemini/config/plugins
ln -sfn "$(pwd)/autoresearch-swarm/antigravity-plugin" ~/.gemini/config/plugins/autoresearch
agy plugin list
```

确认输出中包含 `autoresearch (enabled, 2.3.11-agy.1)` 即可生效（含 16 命令 Skill、`eval-guard` / `privacy-block` / `dangerous-cmd-block` / `iteration-context` 护栏以及原生 `swarm` 与 `run_workflow` 并行脚本）。由于是软链，日后在仓库目录 `git pull` 即可实时更新。

### DeepSeek Harness (DSH)

```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --dsh --global
```

在 DSH profile 的 `cordis.patch.yml` 中启用 **0-LLM-tool** Cordis 护栏插件：

```yaml
- insert:
    - id: autoresearch-guard
      name: 'dsh-autoresearch-guard'
      config: { skill: true, guard: true }
```

> 自动同步 `dsh-plugin/skills/autoresearch` 与 `dsh-autoresearch-guard`（通过 `ctx.tools.guard` 与 `tools/pre-execute` 实现防篡改，不注册任何额外 LLM 工具），默认支持 `dsh-agent-team` + `subagent(cwd=worktree)` + 原生 `workflow` `#blind` 盲评。

### Devin (CLI / Desktop)

```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --devin --global   # 或 --local 安装到项目 .devin/
```

> 将 15 命令 Skill 与 `PreToolUse` / `UserPromptSubmit` Hook（`eval-guard.cjs`、`privacy-block.cjs`、`dangerous-cmd-block.cjs`、`iteration-context.cjs`）安装至 `~/.config/devin/`（或 `.devin/`）。直接在 Devin CLI / Desktop 中运行 `/autoresearch` 即可。

### Claude Code

**方式 A — npx 安装（推荐）：**

```bash
npx skills add Minokun/autoresearch-swarm
```

重启 Claude Code 后 15 个命令全部可用。

**方式 B — 插件市场安装：**

```
/plugin marketplace add Minokun/autoresearch-swarm
/plugin install autoresearch@autoresearch
```

> **提示：** 安装后需开启新会话以解析 `references/` 文件。后续更新只需执行 `/plugin update autoresearch` 与 `/reload-plugins`。

**方式 C — 手动拷贝或引导脚本：**

```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --claude --global
```

### OpenCode

```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --opencode --global
```

> 15 个命令以下划线命名暴露：`/autoresearch_rsi`、`/autoresearch_debug`、`/autoresearch_fix`、`/autoresearch_improve` 等。

### OpenAI Codex

```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
cd autoresearch-swarm
./scripts/install.sh --codex --global   # 或 --local 安装到项目 .codex/
```

1. 在 `~/.codex/config.toml`（或项目 `.codex/config.toml`）开启多智能体 Swarm：
```toml
[features]
multi_agent = true

[agents]
max_threads = 6
max_depth = 1
```
2. 在 Codex CLI 中执行 `/hooks` 审核并信任已安装的护栏（`eval-guard`、`privacy-block`、`dangerous-cmd-block`、`iteration-context`、`subagent-context`；如默认禁用需确保 `[features] hooks = true`）。

> 引导脚本会自动安装 Skill、5 个 Swarm 角色模板（`.codex/agents/autoresearch-*.toml`）并合并 `hooks.json`（不覆盖已有自定义配置）。通过 `$autoresearch` 触发（例如 `$autoresearch rsi`、`$autoresearch plan`）。若只需仅 Skill 无护栏模式，可手动拷贝 `autoresearch-swarm/.agents/skills/autoresearch` 到 `~/.codex/skills/autoresearch`。

### pi (coding agent)

```bash
pi install git:github.com/Minokun/autoresearch-swarm
# 或使用引导脚本：./scripts/install.sh --pi --global
# 或免安装试用：pi -e ./pi-extension
```

### Muse

```bash
git clone https://github.com/Minokun/autoresearch-swarm.git
muse skills install autoresearch-swarm/.muse/skills/autoresearch --scope user
# 或 ./scripts/install.sh --muse --global
```

### 运行示例

```
/autoresearch
Goal: Increase test coverage from 72% to 90%
Scope: src/**/*.test.ts, src/**/*.ts
Metric: coverage % (higher is better)
Verify: npm test -- --coverage | grep "All files"
Iterations: 25
```

---

## `/autoresearch:rsi` — RSI & CRSI 模块自我进化闭环

针对算法、检索排序、Prompt 工程、启发式规则及关键业务模块，提供防刷分、防评估器篡改、防随机噪声误判且可跨轮持续积累经验的闭环系统：

```
/autoresearch:rsi
Goal: 提升检索 recall@10 同时控制 p95 延迟
Module: retriever
Scope: src/retriever/**
Metric: recall_at_10 (higher_is_better)
Verify: python eval/search_eval.py --split dev --json
Confirm: python eval/search_eval.py --split confirm --seed {seed} --json
Confirm-Seeds: 42,123,2026
Guard: pytest tests/retriever_contract.py
Guard-Metric: p95_ms <= 120
Protect: eval/search_eval.py, data/dev.jsonl
Holdout: data/sealed_holdout.jsonl
Dataset: rag-v2-dev
Policy: qwen3-reranker
Carry-SIM: auto
Iterations: 20
```

**四阶段执行流程：**
1. **Phase 0 — 4 门禁就绪度审计：** 检查「机械可验证性」「数据隔离防泄漏」「多指标约束」「Git 可逆回滚」，定级为 `L1_AUTO`、`L2_GATED` 或 `L3_BLOCKED`（Gate 1 或 Gate 4 缺失则硬停，绝不编造替代指标）。
2. **Phase 1 — 不可变验证器锁（`scripts/rsi-gate.mjs`）：** 计算受保护评估脚本与数据夹具的 SHA256 写入 `rsi-manifest.json` 并跑第 0 轮基线；在 Antigravity 下由 `hooks/eval-guard.cjs` 在运行时直接拒绝读取 `Holdout` 或修改锁定的验证器与日志。
3. **Phase 2 — SIM 驱动的诊断循环：** 加载模块历史记忆 `autoresearch/sim/<module>.json` 与 `autoresearch/LEARNINGS.md`，每轮围绕一个根因问题（`--problem-id`、`--action add|revise|replace|remove`、`--predict-buckets`）修改 `Scope` 内代码，并**必须**通过 `rsi-gate.mjs evaluate` 裁决（范围校验 → SHA256 校验 → `Verify` → `Confirm` / `1.5σ` 多种子确认 → `Guard` / `Guard-Metric` → 确定性 `fixed`/`missed`/`regressed` 归因 → 胜出提交 / 失败回滚）。平台期自动触发 Fork-and-Flush。
4. **Phase 3 & 4 — 7 项反 Goodhart 独立 Critic 与 Promotion Brief：** 循环结束后由零历史上下文的 Critic（`workflows/rsi-critic.py` 或独立 `research` 子代理）给出 `APPROVE` / `NEEDS_HUMAN_REVIEW` / `REJECT_CHEAT` 裁决，随后生成 1 页 `promotion-brief.md`，经人工确认后才发布更新 SIM 记忆（**绝不自动合并或上线**）。

---

## 其他核心子命令速览

- **`/autoresearch:plan`**：将模糊目标转为经过 dry-run 校验的 `Goal / Scope / Metric / Direction / Verify` 配置并输出 `handoff.json`。
- **`/autoresearch:debug`**（15 轮）：围绕可证伪假设逐轮排查，要求每条发现附带 `file:line` 与复现步骤，支持 `--fix` 一键转修复。
- **`/autoresearch:fix`**（20 轮）：自动识别测试/类型/Lint/构建报错，按阻塞优先级逐个修复，错误数归零自动停止，支持 `--from-debug`。
- **`/autoresearch:security`**（15 轮）：只读 STRIDE 威胁建模 + OWASP Top 10 + 4 种攻击者人格红队审计，支持 `--diff`、`--fix`、`--fail-on`。
- **`/autoresearch:ship`**（8 阶段）：覆盖 PR、Release、部署、文章、营销邮件、研究报告与设计资产，强制经过预检与人工批准。
- **`/autoresearch:scenario`**（20 轮）：沿 12 个维度穷举正常流、异常流、并发、安全与恢复边界，连续 3 轮无新场景即饱和停止。
- **`/autoresearch:predict`**：5 位专家（架构/安全/性能/可靠性/魔鬼代言人）独立分析并交叉质询，可 `--chain debug` 或 `--adversarial`。
- **`/autoresearch:learn`**（10 轮）：支持 `init` / `update` / `check` / `summarize` / `wiki` 模式，自动生成架构图与验证文档健康度。
- **`/autoresearch:reason`**（8 轮）：用于无客观数字指标的开放决策，结合 `scripts/blind-judge.mjs` 随机化标签进行多裁判盲评收敛。
- **`/autoresearch:probe`**（15 轮）：8 种对抗人格追问需求与代码约束直到饱和，直接产出可执行的配置与 `handoff.json`。
- **`/autoresearch:improve`**（15 轮）：面向产品演进，结合 `references/product-optimization-zh.md` 做代码库/Wiki 接地、5 类调研、RICE 排序并输出分层计划与 PRD（终点命令，可衔接 `plan`）。
- **`/autoresearch:evals`**：调用 `scripts/eval-tsv.mjs` 解析任意 `*-results.tsv`，识别趋势、平台期与跨轮效率，支持 `--evals-interval N` 轮中检查点。
- **`/autoresearch:regression`**：在隔离 `git worktree` 中对比基线与候选分支，按 8 个维度（4 项 HARD 门禁 + 4 项加权评分）判定 `STABLE` / `UNSTABLE`，**仅将“绿→红”计为回归**。

---

## Guard — 防回归安全网

在经典指标循环中同时指定 `Verify:` 与 `Guard:`，可确保优化指标时不破坏现有功能：

```
/autoresearch
Goal: Reduce API response time to under 100ms
Verify: npm run bench:api | grep "p95"
Guard: npm test
```

- **Verify** 衡量“目标指标是否变好”
- **Guard** 守护“原有行为与测试是否依然全绿”

若指标变好但 Guard 失败，Agent 最多重构优化方案重试 2 次，且绝不修改 Guard/测试文件本身。

---

## 结果记录与崩溃恢复

所有运行默认写入当前项目 `autoresearch/{subcommand}-{YYMMDD}-{HHMM}/`：
- `*-results.tsv`：逐轮指标、增量、状态（`baseline` / `keep` / `discard` / `discard-noise` / `guard-fail`）与假设描述
- `handoff.json`：命令链（`--chain`）与编排器交接配置
- `promotion-brief.md` / `critic-report.json` / `summary.md` / `stability-report.md`：各子命令结构化结论

| 异常情况 | 处理策略 |
|---|---|
| 语法错误 | 立即修复，不计入迭代轮次 |
| 运行时报错 | 最多尝试修复 3 次，不行则跳过 |
| 资源耗尽 | 立即回滚，改用更小粒度方案 |
| 死循环 / 超时 | 超时强杀并自动回滚 |
| 外部依赖不可用 | 跳过并记录，改走替代路径 |

---

## 仓库目录结构

```
autoresearch/
├── README.md                                      ← 英文主文档
├── README.zh-CN.md                                ← 简体中文文档
├── COMPARISON.md                                  ← Karpathy 原版 vs Autoresearch 对比
├── guide/                                         ← 各命令详细指南与高级模式
├── scripts/
│   ├── install.sh                                 ← 交互/非交互安装脚本（Claude / OpenCode / Codex / pi / Muse / Devin / DSH）
│   ├── transform.sh                               ← 统一将 .claude/ 同步到各平台分发目录（含 devin-plugin / dsh-plugin）
│   ├── orchestrate.sh                             ← 编排器确定性路由与命令安全筛查
│   ├── swarm-ctl.mjs                              ← Tri-Mode Swarm 确定性状态机与消息板控制器（文件锁 + --scope-hash 去重 + STALE_BASE/预算/Scope 互斥）
│   ├── rsi-gate.mjs                               ← RSI/CRSI 控制面、SHA256/双域锁、seen-hashes 去重、worktree-prep/clean、SIM 管理与 Promotion Brief
│   ├── assert-eval.mjs                            ← 独立 stdin-only 防 ReDoS 断言器（退出码 0 Diagnostics JSON）
│   ├── eval-tsv.mjs                               ← TSV 趋势分析与跨轮对比 CLI
│   ├── blind-judge.mjs                            ← reason 盲评随机化与计票 CLI
│   ├── fork-select.mjs                            ← Fork-and-Flush 选优与 1.5σ 多种子确认 CLI
│   ├── learnings.mjs                              ← 自代谢 LEARNINGS.md 记忆 CLI（[CORRECTION]、[L-xxx]、CJK BM25、--resolve-origin、supersede、consolidate）
│   ├── antigravity-workflows/                     ← Antigravity 并行 run_workflow Python 脚本
│   └── release.sh / release.md                    ← 发布脚本与检查清单
├── antigravity-plugin/                            ← 原生 Google Antigravity 插件（Skill + Hooks + Workflows）
├── claude-plugin/                                 ← Claude Code 插件打包目录（Agent Teams + linked-worktree Hooks）
├── devin-plugin/                                  ← 原生 Devin 插件（Skill + PreToolUse/UserPromptSubmit Hooks）
├── dsh-plugin/                                    ← 原生 DeepSeek Harness 插件（0-tool dsh-autoresearch-guard Cordis 插件 + Skill）
├── .claude/                                       ← 源 Skill、15 个命令协议、11 份 references（含 swarm-protocol.md）与 Hooks
├── .opencode/                                     ← OpenCode 适配分发
├── .agents/                                       ← Codex / Agent Skills 适配分发
├── .muse/                                         ← Muse 适配分发
├── pi-extension/                                  ← pi 扩展与事件护栏
├── plugins/autoresearch/                          ← Codex 插件元数据与 Skill 包
├── tests/                                         ← 自动化测试集（orchestrator / rsi / swarm-ctl / learnings / assert-eval / antigravity / claude-swarm / dsh / devin / hooks 等）
└── LICENSE
```

---

## 常见问题

**Q：这个 Fork 和上游 `uditgoenka/autoresearch` 有什么区别？**
A：`Minokun/autoresearch-swarm` 的 `main` 分支新增了默认开启的 **Tri-Mode Swarm 引擎**（`references/swarm-protocol.md`、`scripts/swarm-ctl.mjs`）、`/autoresearch:rsi`（4 门禁审计、SHA256 不可变锁、成对 sealed holdout 评测、SIM/CRSI 记忆、7 项反 Goodhart Critic 与 Promotion Brief）、原生 **Google Antigravity**（`antigravity-plugin/`）、**DeepSeek Harness**（`dsh-plugin/`）、**OpenAI Codex**（`plugins/autoresearch/`）与 **Devin**（`devin-plugin/`）插件及五宿主完整对齐的运行时护栏、linked-worktree **Claude Code Agent Teams** 适配、确定性 Node CLI（`swarm-ctl.mjs` / `rsi-gate.mjs` / `assert-eval.mjs` / `eval-tsv.mjs` / `blind-judge.mjs` / `fork-select.mjs` / `learnings.mjs`）、`Confirm-Seeds:` 多种子防过拟合确认以及中文产品优化规范（`product-optimization-zh.md`）。原库对照分支保留在 `upstream-master`。

**Q：如果克隆本仓库，怎么对比或同步上游原库更新？**
A：默认分支 `main` 为本 Fork 的正式维护版本；`upstream-master` 镜像上游 `uditgoenka/autoresearch` 的 `master` 分支，可直接通过 `git diff upstream-master..main` 对比差异或按需 `cherry-pick`。

**Q：如何选择 `/autoresearch` 和 `/autoresearch:rsi`？**
A：日常单指标优化或让编排器自动串子命令，用 `/autoresearch`；若涉及算法、检索排序、Prompt 调优或关键业务模块，需要防验证器/Holdout 泄漏、需要多种子去噪与跨轮根因记忆（SIM/CRSI），请直接用 `/autoresearch:rsi`。

**Q：修改了 `.claude/` 下的协议或脚本后需要同步吗？**
A：需要。修改源目录后请运行 `./scripts/transform.sh` 同步到 `antigravity-plugin/`、`claude-plugin/`、`devin-plugin/`、`dsh-plugin/`、`.opencode/`、`.agents/`、`.muse/`、`pi-extension/` 与 `plugins/autoresearch/`，并运行测试集（`tests/test-orchestrator.sh`、`tests/test-rsi.sh`、`tests/test-swarm-ctl.sh`、`tests/test-antigravity.sh`、`tests/test-claude-swarm.sh`、`tests/test-dsh.sh`、`tests/test-devin.sh` 等）验证一致性。

---

## 开源协议与致谢

采用 **MIT** 协议开源，详见 [LICENSE](LICENSE)。

- **[Andrej Karpathy](https://github.com/karpathy)** — [autoresearch](https://github.com/karpathy/autoresearch) 原创作者
- **[Udit Goenka](https://udit.co)** — 上游 [uditgoenka/autoresearch](https://github.com/uditgoenka/autoresearch) 作者
- **Cai et al. / Zhang et al.** — [Fork-and-Flush (arXiv:2610.07447)](https://arxiv.org/abs/2610.07447) 与 [Stateless Language Agents (arXiv:2610.07625)](https://arxiv.org/abs/2610.07625)
- **[Anthropic](https://anthropic.com)** · **[Google DeepMind](https://deepmind.google)** · **[OpenCode](https://opencode.ai)** · **[OpenAI](https://openai.com)** · **[pi](https://github.com/earendil-works/pi-coding-agent)** · **Muse**

<div align="center">

*由 [`Minokun/autoresearch-swarm`](https://github.com/Minokun/autoresearch-swarm) (`main`) 持续维护 · 原库对照分支：`upstream-master`*

</div>
