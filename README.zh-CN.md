<div align="center">

[English](README.md) · [简体中文](README.zh-CN.md)

# Autoresearch (`Minokun/autoresearch`)

**让 [Google Antigravity](antigravity-plugin/)、[Claude Code](https://docs.anthropic.com/en/docs/claude-code)、[OpenCode](https://opencode.ai)、[OpenAI Codex](https://developers.openai.com/codex)、[pi](https://github.com/earendil-works/pi-coding-agent) 或 Muse 成为永不松懈的自主迭代与自我进化（RSI）引擎。**

本仓库为 [uditgoenka/autoresearch](https://github.com/uditgoenka/autoresearch) 的持续维护 Fork，核心思想源于 [Karpathy 的 autoresearch](https://github.com/karpathy/autoresearch)：**限定作用域 + 机械化指标验证 + 自主循环迭代 = 复利式提升**。

[![Antigravity](https://img.shields.io/badge/Antigravity-Plugin-4285F4)](antigravity-plugin/)
[![Claude Code Skill](https://img.shields.io/badge/Claude_Code-Skill-blue?logo=anthropic&logoColor=white)](https://docs.anthropic.com/en/docs/claude-code)
[![OpenCode](https://img.shields.io/badge/OpenCode-Skill-purple)](https://opencode.ai)
[![Codex](https://img.shields.io/badge/Codex-Skill-green?logo=openai&logoColor=white)](https://developers.openai.com/codex)
[![pi](https://img.shields.io/badge/pi-Extension-teal)](https://github.com/earendil-works/pi-coding-agent)
[![Version](https://img.shields.io/badge/version-2.3.03-blue.svg)](https://github.com/Minokun/autoresearch/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)
[![Based on](https://img.shields.io/badge/Based_on-Karpathy's_Autoresearch-orange)](https://github.com/karpathy/autoresearch)

<br>

*「设定目标（GOAL） → Agent 自动跑循环（LOOP） → 醒来直接验收经过验证的成果」*

*你不需要等待 AGI。你只需要明确的目标、机械化的验证器、防泄漏隔离墙，以及能够沉淀记忆的闭环。*

**全面支持 Google Antigravity、Claude Code、OpenCode、OpenAI Codex、pi 与 Muse，覆盖 15 个核心命令、确定性 CLI 工具链与验证体系；其中 Antigravity、Claude Code 与 pi 原生提供运行时 Hook 安全护栏。**

> **v2.3.03 — RSI / CRSI 控制面 + 原生 Antigravity 插件：** 新增 `/autoresearch:rsi`（4 门禁就绪度审计、SHA256 验证器与 Holdout 不可变锁、Self-Improvement Memory 跨轮记忆 SIM/CRSI、7 项反 Goodhart Critic 独立审查与人工 Promotion Brief），提供原生 [Antigravity 插件](antigravity-plugin/)（含 `eval-guard` 运行时保护与 `run_workflow` 并行编排脚本）、确定性 Node CLI 工具以及跨会话知识复利机制。

> **Fork-and-Flush 跳出局部最优：** 指标循环与 RSI 循环依据 [Cai et al. (arXiv:2610.07447)](https://arxiv.org/abs/2610.07447) 机制跳出平台期——在预算的 33%、66% 处或连续 5 轮未出现 `keep` 时，从当前最优提交派生 K 个**干净上下文**分支各自短跑并择优合并。默认一半分支随机探索，另一半由只读结果日志的无状态 Advisor 分配差异化实验（[Zhang et al., arXiv:2610.07625](https://arxiv.org/abs/2610.07625)），可通过 `Guided: R` 调节比例。详见 [guide/autoresearch.md](guide/autoresearch.md#getting-unstuck-fork-and-flush)。

> **Autonomous Orchestrator 自动编排器：** 直接对 `/autoresearch` 输入一句大白话目标（不写 `Metric:`/`Verify:`），它会自动完成目标分类、推导可验证的 Success 判据、向你确认一次后自动串联子命令循环推进，直到达成目标；若附带 `Metric:`/`Verify:`，则走经典单指标循环。详见 [guide/autoresearch-orchestrator.md](guide/autoresearch-orchestrator.md)。

<br>

[本 Fork 增强特性](#本-fork-核心增强-v2303) · [工作原理](#工作原理) · [命令总览](#命令总览) · [快速开始](#快速开始) · [RSI / CRSI 详解](#autoresearchrsi--rsi--crsi-模块自我进化闭环) · [指南目录](guide/) · [常见问题](#常见问题)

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

## 本 Fork 核心增强 (`v2.3.03`)

本仓库默认分支 `main`（原库对照镜像保存于 `upstream-master`）在上游基础上重点强化了工程控制面、Antigravity 原生集成与跨会话知识沉淀：

1. **`/autoresearch:rsi` — RSI & CRSI 模块自我进化控制面**
   - **4 门禁就绪度审计（4-Gate Readiness Audit）**：开工前依次检查「机械可验证性」「数据划分与防泄漏隔离」「多指标安全护栏」「Git 可低成本可逆回滚」，划分自主等级 `L1_AUTO` / `L2_GATED` / `L3_BLOCKED`（Gate 1 或 Gate 4 不通过立即硬停，绝不伪造代理指标）。
   - **SHA256 不可变验证器与 Holdout 锁定**（`scripts/rsi-gate.mjs`）：将评估脚本与关键测试集哈希写入 `rsi-manifest.json`，每轮自动检查可编辑白名单 `Scope` 与验证器完整性，串联执行 `Verify → Confirm → Guard / Guard-Metric`，胜出原子提交、退步/噪声/越界自动回滚。
   - **自进化记忆（SIM / CRSI）**：按根因问题（`P_k`）聚合历史尝试，记录 `dataset` / `policy` / `metric` 溯源信息与因果归因（`predict` 对比实际 `fixed` / `missed` / `regressed`），并在 `autoresearch/sim/<module>.json` 中跨运行继承。
   - **7 项反 Goodhart 独立 Critic 与人工 Promotion Brief**：零历史上下文的独立 Critic（`workflows/rsi-critic.py` 或独立 `research` 子代理）审计最终 diff 是否存在刷分作弊、Holdout 泄漏或因果不一致，最终输出 1 页 `promotion-brief.md` 供人工决定是否合并（**绝不自动 merge 或部署**）。
2. **原生 Google Antigravity 插件（`antigravity-plugin/`）**
   - 完整同步 15 个命令与 10 份参考协议（由 `scripts/transform.sh` 统一分发同步）。
   - 原生运行时 Hook 护栏（`antigravity-plugin/hooks.json`）：包含 `dangerous-cmd-block.cjs`、`privacy-block.cjs`、`iteration-context.cjs`，以及专为 RSI 打造的 `eval-guard.cjs`（运行时拦截对 `Holdout` 的读取、拦截对 `rsi-manifest.json` / `rsi-results.tsv` / `sim-memory.json` / 锁定验证器及 `autoresearch/sim/` 的篡改）。
   - 原生 `run_workflow` 并行 Python 工作流（`scripts/antigravity-workflows/`）：`fork-and-flush.py`、`multi-seed-confirm.py`、`rsi-critic.py`。
3. **确定性 CLI 工具链与算法实验协议**
   - 新增独立 Node CLI：`scripts/eval-tsv.mjs`（TSV 指标分析与跨运行对比）、`scripts/blind-judge.mjs`（`reason` 盲评标签随机化与计票）、`scripts/fork-select.mjs`（分支预算规划、胜出分支挑选与 `1.5σ` 多随机种子确认）。
   - `references/algorithm-experiment-protocol.md`：规范 `dev / confirm / sealed_holdout` 三路隔离、`Confirm:` / `Confirm-Seeds:` / `Min-Delta:` / `Guard-Metric:` 与同算力公平性，防止统计假阳性（Winner's Curse）。
4. **跨会话知识复利闭环（Knowledge Compounding）**
   - 通过 `scripts/learnings.mjs` 与 `references/knowledge-loop.md` 建立两级记忆：项目级 `autoresearch/LEARNINGS.md`（沉淀 `[VALIDATED]` / `[DEAD_END]` / `[DECISION]`）+ 模块级 `autoresearch/sim/<module>.json`，并支持可选 Wiki / Memory MCP 检索与收尾回写。
5. **中文产品优化协议与 `improve → plan` 衔接**
   - `references/product-optimization-zh.md`：明确代码库/文档/Wiki 接地优先级、双语输出规范（面向人的报告与 PRD 用中文，面向脚本解析的 TSV/JSON 键名保持英文）以及 RICE 优先级矩阵，并打通 `improve` 到 `plan` 的衔接交接。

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

Hook 是纵深防御护栏（非操作系统级沙箱）。**Google Antigravity** 与 **Claude Code** 原生内置 Hook；**pi** 通过扩展事件提供等价护栏；OpenCode、Codex 与 Muse 提供核心 15 命令与脚本体系（不含运行时 Hook）。

### 保护项一览

| Hook | 作用 | 触发时机（Claude Code / Antigravity） |
|---|---|---|
| **eval-guard** *(Antigravity)* | 在活跃 RSI 运行期间，拦截读取 `Holdout:` 路径，拦截修改 `rsi-manifest.json`、`rsi-results.tsv`、`sim-memory.json`、锁定验证器与 `autoresearch/sim/`，并对越出 `Scope` 的写入触发人工确认 | `PreToolUse` |
| **scout-block** *(Claude Code)* | 阻止遍历 `node_modules/`、`.git/`、`__pycache__/` 撑爆上下文 | `PreToolUse` |
| **privacy-block** | 阻止读取或写入 `.env`、SSH 密钥、凭据等敏感文件 | `PreToolUse` |
| **dangerous-cmd-block** | 拦截 `git push --force`、`rm -rf`、`git reset --hard` 等高危命令 | `PreToolUse` |
| **iteration-context** | 在上下文压缩后重新注入最近几轮 TSV 迭代记录 | `UserPromptSubmit` / `PreInvocation` |
| **subagent-context** *(Claude Code)* | 让子代理感知当前主循环状态 | `SubagentStart` |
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
| `/autoresearch:rsi` | **RSI / CRSI 进化闭环：**4 门禁审计 → SHA256 验证器锁 → SIM 驱动诊断循环 → 7 项独立 Critic → 人工 Promotion Brief | 20 |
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
| `/autoresearch:improve` | 深入调研 ICP 痛点、竞品缺口与 RICE 排序，产出分层方案与 PRD | 15 |
| `/autoresearch:evals` | 分析 `*-results.tsv` 趋势、平台期与跨轮效率对比 | 一次性 |
| `/autoresearch:regression` | 基于 `git worktree` 基线的 8 维度稳定性门禁（`STABLE` / `UNSTABLE`） | 一次性 |

**通用开关：** `Iterations: N`、`Iterations: unlimited`、`--evals`、`--evals-interval N`、`--chain <targets>`、`--<subcommand>`、`--no-fork`、`Forks: K`、`Guided: R`。

> **Google Antigravity 用户：** 直接用自然语言或 `autoresearch <子命令>` 触发（如 `autoresearch rsi ...`、`autoresearch debug ...`），可原生调用 `run_workflow` 并行执行 Fork-and-Flush、多种子确认与独立 Critic 审计。
>
> **OpenCode 用户：** 使用下划线命令名（`/autoresearch_rsi`、`/autoresearch_debug`、`/autoresearch_fix` 等），15 个命令全部支持。
>
> **Codex 用户：** 通过 `$autoresearch` 提及触发，子命令作为关键词（`$autoresearch rsi`、`$autoresearch plan` 等）。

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

克隆 `Minokun/autoresearch`（默认分支 `main`）并将 `antigravity-plugin` 软链到 `~/.gemini/config/plugins/autoresearch`：

```bash
git clone https://github.com/Minokun/autoresearch.git
mkdir -p ~/.gemini/config/plugins
ln -sfn "$(pwd)/autoresearch/antigravity-plugin" ~/.gemini/config/plugins/autoresearch
agy plugin list
```

确认输出中包含 `autoresearch (enabled, 2.3.03-agy.1)` 即可生效（含 15 命令 Skill、`eval-guard` / `privacy-block` / `dangerous-cmd-block` / `iteration-context` 护栏以及 `run_workflow` 并行脚本）。由于是软链，日后在仓库目录 `git pull` 即可实时更新。

### Claude Code

**方式 A — npx 安装（推荐）：**

```bash
npx skills add Minokun/autoresearch
```

重启 Claude Code 后 15 个命令全部可用。

**方式 B — 插件市场安装：**

```
/plugin marketplace add Minokun/autoresearch
/plugin install autoresearch@autoresearch
```

> **提示：** 安装后需开启新会话以解析 `references/` 文件。后续更新只需执行 `/plugin update autoresearch` 与 `/reload-plugins`。

**方式 C — 手动拷贝或引导脚本：**

```bash
git clone https://github.com/Minokun/autoresearch.git
cd autoresearch
./scripts/install.sh --claude --global
```

### OpenCode

```bash
git clone https://github.com/Minokun/autoresearch.git
cd autoresearch
./scripts/install.sh --opencode --global
```

> 15 个命令以下划线命名暴露：`/autoresearch_rsi`、`/autoresearch_debug`、`/autoresearch_fix`、`/autoresearch_improve` 等。

### OpenAI Codex

```bash
git clone https://github.com/Minokun/autoresearch.git
cd autoresearch
./scripts/install.sh --codex --global
```

或手动拷贝 `autoresearch/.agents/skills/autoresearch` 到 `~/.codex/skills/autoresearch`。通过 `$autoresearch` 触发（例如 `$autoresearch rsi`、`$autoresearch plan`）。

### pi (coding agent)

```bash
pi install git:github.com/Minokun/autoresearch
# 或使用引导脚本：./scripts/install.sh --pi --global
# 或免安装试用：pi -e ./pi-extension
```

### Muse

```bash
git clone https://github.com/Minokun/autoresearch.git
muse skills install autoresearch/.muse/skills/autoresearch --scope user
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
│   ├── install.sh                                 ← 交互/非交互安装脚本
│   ├── transform.sh                               ← 统一将 .claude/ 同步到各平台分发目录
│   ├── orchestrate.sh                             ← 编排器确定性路由与命令安全筛查
│   ├── rsi-gate.mjs                               ← RSI/CRSI 控制面、SHA256 锁、SIM 管理与 Promotion Brief
│   ├── eval-tsv.mjs                               ← TSV 趋势分析与跨轮对比 CLI
│   ├── blind-judge.mjs                            ← reason 盲评随机化与计票 CLI
│   ├── fork-select.mjs                            ← Fork-and-Flush 选优与 1.5σ 多种子确认 CLI
│   ├── learnings.mjs                              ← 跨会话 LEARNINGS.md 检索与沉淀 CLI
│   ├── antigravity-workflows/                     ← Antigravity 并行 run_workflow Python 脚本
│   └── release.sh / release.md                    ← 发布脚本与检查清单
├── antigravity-plugin/                            ← 原生 Google Antigravity 插件（Skill + Hooks + Workflows）
├── claude-plugin/                                 ← Claude Code 插件打包目录
├── .claude/                                       ← 源 Skill、15 个命令协议、10 份 references 与 Hooks
├── .opencode/                                     ← OpenCode 适配分发
├── .agents/                                       ← Codex / Agent Skills 适配分发
├── .muse/                                         ← Muse 适配分发
├── pi-extension/                                  ← pi 扩展与事件护栏
├── plugins/autoresearch/                          ← Codex 插件元数据与 Skill 包
├── tests/                                         ← 自动化测试集（orchestrator / rsi / antigravity / hooks / pi / regression 等）
└── LICENSE
```

---

## 常见问题

**Q：这个 Fork 和上游 `uditgoenka/autoresearch` 有什么区别？**
A：`Minokun/autoresearch` 的 `main` 分支新增了 `/autoresearch:rsi`（4 门禁审计、SHA256 不可变锁、SIM/CRSI 记忆、7 项反 Goodhart Critic 与 Promotion Brief）、原生 Google Antigravity 插件（含运行时 `eval-guard` Hook 与 `run_workflow` 并行脚本）、确定性 Node CLI（`eval-tsv.mjs` / `blind-judge.mjs` / `fork-select.mjs` / `learnings.mjs`）、`Confirm-Seeds:` 多种子防过拟合确认以及中文产品优化规范（`product-optimization-zh.md`）。原库对照分支保留在 `upstream-master`。

**Q：如果克隆本仓库，怎么对比或同步上游原库更新？**
A：默认分支 `main` 为本 Fork 的正式维护版本；`upstream-master` 镜像上游 `uditgoenka/autoresearch` 的 `master` 分支，可直接通过 `git diff upstream-master..main` 对比差异或按需 `cherry-pick`。

**Q：如何选择 `/autoresearch` 和 `/autoresearch:rsi`？**
A：日常单指标优化或让编排器自动串子命令，用 `/autoresearch`；若涉及算法、检索排序、Prompt 调优或关键业务模块，需要防验证器/Holdout 泄漏、需要多种子去噪与跨轮根因记忆（SIM/CRSI），请直接用 `/autoresearch:rsi`。

**Q：修改了 `.claude/` 下的协议或脚本后需要同步吗？**
A：需要。修改源目录后请运行 `./scripts/transform.sh` 同步到 `antigravity-plugin/`、`claude-plugin/`、`.opencode/`、`.agents/`、`.muse/`、`pi-extension/` 与 `plugins/autoresearch/`，并运行 `tests/test-orchestrator.sh`、`tests/test-rsi.sh`、`tests/test-antigravity.sh` 验证一致性。

---

## 开源协议与致谢

采用 **MIT** 协议开源，详见 [LICENSE](LICENSE)。

- **[Andrej Karpathy](https://github.com/karpathy)** — [autoresearch](https://github.com/karpathy/autoresearch) 原创作者
- **[Udit Goenka](https://udit.co)** — 上游 [uditgoenka/autoresearch](https://github.com/uditgoenka/autoresearch) 作者
- **Cai et al. / Zhang et al.** — [Fork-and-Flush (arXiv:2610.07447)](https://arxiv.org/abs/2610.07447) 与 [Stateless Language Agents (arXiv:2610.07625)](https://arxiv.org/abs/2610.07625)
- **[Anthropic](https://anthropic.com)** · **[Google DeepMind](https://deepmind.google)** · **[OpenCode](https://opencode.ai)** · **[OpenAI](https://openai.com)** · **[pi](https://github.com/earendil-works/pi-coding-agent)** · **Muse**

<div align="center">

*由 [`Minokun/autoresearch`](https://github.com/Minokun/autoresearch) (`main`) 持续维护 · 原库对照分支：`upstream-master`*

</div>
