# 中文产品优化与调研协议 (Product Optimization ZH)

当产品优化（`improve`）、需求深挖（`probe`）、方案对抗（`reason`）或产品预审（`predict`）以中文发起，或面向中文产品迭代时加载本参考。

## 1. 上下文收集优先级（Grounding）

按以下顺序构建产品与业务上下文，避免脱离实际拍脑袋：
1. 最近一次架构梳理：`autoresearch/learn-*/summary.md`
2. 项目文档与配置：`README.md`、`docs/`、`package.json` / `pyproject.toml`
3. 知识库与记忆（若当前环境已启用对应 MCP 工具）：优先调用 `node <skill_dir>/scripts/learnings.mjs query autoresearch/LEARNINGS.md --query "<goal>" --limit 5` 与 `wiki_search` / `memory_search` 检索过往设计决策、用户反馈与业务约束（收尾回写规范见 `references/knowledge-loop.md`）
4. 代码库快速扫描：路由、核心模型、前端页面与埋点/指标定义

## 2. 双语输出规范（兼容脚本解析）

- **给用户看的产物必须使用中文**：包括 `improvement-plan.md`、`prd-*.md`、`research-findings.md`、`summary.md`、`debate.md`、`lineage.md` 以及控制台汇报。
- **给程序读的元数据保持英文键名**：TSV 表头列名（`iteration\ttimestamp\t...`）与 `handoff.json` 字段键名保持英文标准格式，确保 `evals` 与 `orchestrate.sh` 正常解析。

## 3. RICE 优先级矩阵（Phase 3 排序补充）

在 `Must-have / Nice-to-have / Moonshot` 分桶之外，对候选改进项补充量化评分：

$$\text{RICE} = \frac{\text{Reach（触达用户/频率 1-10）} \times \text{Impact（核心指标影响 0.25/0.5/1/2/3）} \times \text{Confidence（证据置信度 50\%/80\%/100\%）}}{\text{Effort（人天成本）}}$$

输出 Markdown 对比表，并在每项下附 2 句基于代码/调研证据的理由。

## 4. 核心真实卖点保底原则（防过度保守）

红队排雷与对抗评审不仅要拦截“过度承诺/虚假造假”，还必须同步检查 **“防守性价值折损”**：
- 先基于仓库实盘/生产代码盘点 2–4 项**已落地的高壁垒核心差异化卖点**（写入 `core_differentiators` 与 `file:line` 依据）；
- 遇到风控或能力边界限制时，必须采用**诚实双轨表达**（把真实机制与适用边界讲透，如扩展填稿 vs 云端直发、缓存快照 vs 实时流式），**严禁为了规避审稿扣分而把核心亮点删除、藏进括号或沉到首屏无人触达的角落**。

## 5. 实验假设卡（Hypothesis Card）

产品优化若需后续 A/B 或算法验证，必须附带假设卡以便直接衔接 `autoresearch` 指标循环：
- **假设**：如果为【目标人群】做【某项改动】，将会带来【指标变化】
- **前置证据**：来源（代码 `file:line` / 竞品 / 用户痛点）
- **核心指标（Metric）** 与 **护栏指标（Guardrail）**（如延迟、报错率、留存不能劣化）
- **验证方式（Verify）**：可自动校验的命令或最小实验口径

## 6. 精简中文 PRD 模板（`prd-{slug}.md`）

1. **一句话结论与 `DECISION NEEDED` 清单**（标注低置信度与待拍板权衡）
2. **问题陈述与证据链**（核心痛点 + 代码现状 + 竞品/调研依据）
3. **目标用户与核心场景（User Stories）**
4. **方案范围（MoSCoW：Must / Should / Won't-Non-goals）**
5. **功能与非功能需求 + 验收标准（可测的 Given/When/Then）**
6. **技术切入点**（基于代码库的建议起点，非强绑定实现）
7. **上线指标、护栏指标与回滚/风险预案**
