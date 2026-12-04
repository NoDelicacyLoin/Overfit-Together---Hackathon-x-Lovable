# AI ROI & Impact Dashboard — Product Spec v2

更新：2026-12-03。用途：直接交给 coding AI 实施黑客松 MVP。中文为主，界面与字段使用英文。

本文整合 Prarthana 的《Product Specification and Data Model: AI ROI Verdict Engine》、商业定位 Word 和 Zijian 在聊天中的指标及客服场景讨论。它是 v2 实施提案，不代表所有成员已逐项签字。以下默认配置用于可运行演示，不是行业标准。原文件保留不改。

> Base v2 product and metrics contract. See [implementation](implementation.md) for the current Clarity screens, evidence plans and review workflow.

## 1. Product goal 与明确边界

面向多部门采用 AI 的中型 Technology / SaaS 公司，让 CFO / Finance Director 看见 **adoption → operational outcomes → financial impact**，决定哪些投入值得扩大、改进或减少。保持 Challenge 06 的产品逻辑；客服只是深度演示场景，不把产品改成客服软件。

核心流程：**Load company data → validate and confirm → executive dashboard → click department/pilot → inspect costs, quality and assumptions → generate CFO brief → record human review.**

必须满足：

- 使用量不等于效果；财务、采用、质量和证据分别呈现。
- 所有数字由确定性代码计算；LLM 负责文字解释，不能编造事实或完成财务计算。
- 信息不足时仍可显示有依据的局部结果；不能把缺失项填零后声称完整 ROI。
- 估计、模拟、实际观测清晰区分；推断值不覆盖原始缺失字段。
- 只提供决策支持。Review/Approve 表示接受或记录建议，**不连接取消订阅、冻结账户或预算变更**。

首版不实现：因果效应模型、p-value、统计置信度、bootstrap、员工排名、自动行业返工预测、真实企业系统连接器、定时 agent、向量数据库、区块链式承诺。没有输入基础的 payback 显示 Not calculated，不生成假数字。

## 2. Build contract（给 coding AI）

1. 先检查现有仓库和适用 AGENTS，复用已有应用；若无应用，使用 React + TypeScript + Vite。不要重建或覆盖队友已有代码。
2. 将计算、校验、规则和样例放在独立模块；图表和组件只消费计算结果，不复制公式。所有计算无需 LLM、无需网络即可完成。
3. 唯一外部运行依赖可为实时 CFO brief 的 LLM 调用。已有 Supabase 环境则用 Edge Function；没有则提供服务端 adapter 和 `app/.env.example`。密钥绝不能进入前端包。
4. 没有模型密钥也必须跑通全部流程：用确定性模板生成并明确标识 Template fallback，不能伪装成 live AI。
5. 数据持久化首版可用 IndexedDB，保存 demo/import、规则、评估快照和 memo；提供 Clear local data。产品提示原型本地存储，提醒勿导入敏感真实记录。角色切换是展示视角，不宣称生产级权限隔离。
6. `personal/` 为用户私人目录，禁止读取以生成公开内容，禁止提交、打包、复制或上传；本文已包含实施所需规则。不更改 gitignore，不自动 push/deploy。
7. 提供启动说明、模板输入、可重置 demo 和适当的计算/规则验收测试。先做端到端主流程，完成后再考虑扩展项。

## 3. 五个界面（保留原 Product Spec 的结构）

| 界面 | 必须行为 |
|---|---|
| 1. Pilot setup / Data preparation | Load Northwind Demo；导入约定 JSON/CSV；展示字段映射及单位；校验逐行错误；确认数据来源、比较基准和 charter thresholds；保存规则版本 |
| 2. Usage vs Value / Executive dashboard | 左侧显示工具席位采用、使用次数（有才显示）；右侧显示月成本、净产能价值、Estimated Productivity ROI、建议与 Evidence 标识。按月份/部门筛选；三部门对比；点击进入同一 pilot 的详情 |
| 3. Role views / Pilot details | 同一选中对象的 CFO/Finance、Operations、Quality & Compliance 视角。财务看成本/价值，运营看时间与返工，质量看定义/两期分母/错误/限制。不是不同角色拥有不同结论 |
| 4. Shadow costs & Assumptions | 成本分解、额外审核/返工、席位闲置；已知/估计/未知字段；保守/基准/乐观情景；显示盈亏平衡门槛。改变假设即时重算并标记结果已变更 |
| 5. CFO Verdict memo | Generate CFO Brief；实时调用及 loading 状态；每项结论可追溯 metric ID 和 clause ID；生成后可下载文本/打印；记录人工 Accepted / Needs investigation，不执行外部动作 |

界面为一个连续产品，可用导航和 detail panel 实现，不要求五个独立路由。默认 desktop，手机不出现不可操作的横向溢出。不得只有按钮无行为、硬编码结论、随机变化的数字或假图表。

必备状态：empty、invalid import、missing input、insufficient quality sample、unknown threshold、loading、live AI success、template fallback、stale memo、partial portfolio、zero denominator。

## 4. 客服演示：真实流程与输入证据

Northwind 是虚构公司。客服使用 AI 起草回复，人工审核后发送；本例聚焦同类账户/账单问题，避免把不同难度混为一组。

现实中可能已有：费用账单、席位/使用导出、工单类别/数量/重新打开事件；可能缺少：实际人工处理时间、修改原因、基准返工工时、可靠质量抽样。工单关闭间隔或 Open 状态时长不等于人工工作时间。

时间输入支持两条路线：

1. **Measured comparison**：按任务类型，对本月相同工作量使用基准与当前样本的平均人工分钟，折算时间差；保留两组样本量及来源。不是仅凭前后对比就宣称因果。
2. **Estimate/scenario**：用户提供时间估计或有依据的上下界，标 estimated/assumed。没有依据则保持 Unknown，应用只提供支出/采用等已知结果。

返工总小时可按 `确认需修改的不同任务数 × 平均每任务总修改分钟 / 60` 估计，再减去同等工作量下的基准返工小时。不得默认 reopened = 错误 = AI 造成；多轮修改合计到同一任务，不重复计数。

行业或岗位只能帮助寻找参考类别，不能让 LLM 凭行业名生成确定时长。若缺返工小时但有次数及用户批准的单次时长范围，启用情景分析；没有范围时只算盈亏平衡门槛。

## 5. Canonical data model

以 JSON bundle 作为唯一规范；CSV 是 metric_record 的平铺导入形式。时间统一 month `YYYY-MM`，GBP；周数据如需转换使用 `52/12` 并标估计。

| Entity | 主键与主要字段 |
|---|---|
| `team` | `team_id`, `name`, `department`, `headcount`（可空） |
| `tool` | `tool_id`, `name`, `category`, `vendor`（可空） |
| `pilot` | `pilot_id`, `team_id`, `tool_id`, `name`, `start_date`, `baseline_ref`, `charter_version` |
| `metric_record` | `record_id`, `pilot_id`, `month`, 下表输入及 provenance；唯一键 pilot_id+month |
| `charter_clause` | `clause_id`, `pilot_id`, `version`, `topic`, `text`, `rule_key`, `threshold`, `unit` |
| `ticket_sample` | `ticket_id`, `pilot_id`, `period`, `excerpt`（只允许合成/去标识内容）, `reopened`, `correction_confirmed`, `critical_error`, `review_status`；未知布尔值为 null |
| `evaluation` | `evaluation_id`, `pilot_id`, `month`, `input_version`, `formula_version`, `rules_version`, `metrics`, `states`, `recommendation`, `limitations`, `created_at` |
| `memo` | `memo_id`, `evaluation_id`, `mode`, `sections`, `prompt_version`, `created_at` |
| `audit_entry` | `entry_id`, `evaluation_id`, `event_type`, `created_at`, `payload`；记录生成、修改和人工 review |

一 pilot 多个月、多次 evaluation；每个 memo 指向一次不可变 evaluation，不能把 pilot 与 verdict 永久设为 1:1。首版将使用/成本放入 metric_record，免去分散表 join 与重复计费；未来可拆表。系统仅有一种费用事实来源，不同时按 tool 价格和 record 费用重复计费。

### metric_record 输入字段

| 字段 | 单位／规则 |
|---|---|
| `seats`, `active_users` | 非负整数或 null；同月、月内固定席位；active_users ≤ seats |
| `sessions` | 可空非负整数；仅为使用指标，不参与价值计算 |
| `subscription_gbp`, `api_gbp`, `other_ai_gbp`, `setup_training_allocated_gbp` | 本月非负金额或 null；互不重叠；0 必须明确输入，不默认填零 |
| `labour_rate_gbp` | >0 或 null；同记录各阶段暂用同一人工成本率并披露 |
| `execution_hours_saved` | S；基准执行人工小时 − 当前执行人工小时；可正可负 |
| `review_hours_change` | R；当前审核人工小时 − 基准审核人工小时；可正可负 |
| `rework_hours_change` | W；当前返工人工小时 − 基准返工人工小时；可正可负、可 null |
| `baseline_errors`, `baseline_checked`, `current_errors`, `current_checked` | 错误按出错任务去重；checked >0 才算比例；errors ≤ checked |
| `quality_definition_id`, `quality_comparable` | 同一任务、错误定义及可比抽样；可空。false/null 时不输出质量通过 |
| `critical_errors` | 当前已确认关键错误的不同任务数，可空；关键错误定义写在 charter |
| `baseline_rework_hours`, `current_correction_count`, `rework_minutes_scenarios` | 可选估算组；最后一项为 `{low,base,high}`，有依据的单任务总修改分钟。用于计算 W，不与直接输入的 W 重复使用 |
| `time_sample_sizes`, `time_comparability_note` | 可选；保存时间对比两组样本量、限制，不据此生成统计置信度 |
| `provenance` | 每个已给字段对应 `{kind,source_ref,note}`；kind=`observed|estimated|assumed|synthetic` |
| `review_status` | `unreviewed|confirmed|disputed`；确认不是审计认证，不改变合成/估计属性 |

JSON bundle 包含上述实体数组及 `dataset_version`、`company_name`。CSV 必须提供身份/月及数值字段；provenance 可通过来源确认步骤补入。未知单元格为空，0 是已知零。禁止按 CSV 字符串 true/false 的真值直接转换布尔值；严格解析。

### 输入质量处理

- 缺少键、重复 pilot+month、无穷/NaN、负费用、非法日期、无效计数：隔离错误行，指出字段；其余行可预览，未经确认不得当作完整公司结果。
- 缺 R/W/费用时相关指标返回 null+reason，其他可算指标仍显示。不强制客户编数字才能继续。
- 同时提供直接 W 和返工估算组：要求选择一种，或验证一致后保留明确来源，不静默选择。
- Unknown 不等于 zero。疑似异常提示人工确认，不自动替换/删除。保留原值和转换/假设记录。
- 当前 Kaggle 514 行 worker 数据没有本产品必需的月费、前后返工小时和 Northwind 关联键。不得将其逐行冒充公司工具记录，也不得由错误率变化推导工时。保留为背景资料；核心 demo 使用独立合成 bundle。

## 6. Metrics：唯一计算规则

所有金额使用一致十进制策略；时间与比例保留计算精度，最后展示金额/百分比两位小数。阈值判断使用未展示舍入的数值。

```text
positive(x) = max(x,0)
A = subscription + api + other_ai + setup_training_allocated
H = S − R − W                              // 净释放小时
B = [positive(S)+positive(−R)+positive(−W)] × L   // 时间收益
C_labour = [positive(−S)+positive(R)+positive(W)] × L
C = A + C_labour                            // 总计入成本
N = B − C = H×L − A                         // 净产能价值
productivity_roi_pct = 100×N/C               // 仅 C>0
cost_per_net_hour = A/H                     // 仅 H>0
adoption_pct = 100×active_users/seats         // 仅 seats>0

e0 = baseline_errors/baseline_checked
e1 = current_errors/current_checked
error_change_pp = 100×(e1−e0)
error_relative_change_pct = 100×(e1−e0)/e0     // 仅 e0>0
```

费用、时间阶段必须互不重叠；额外审核/返工比较基准，不是把当前全部时间作为新增负担。只有净时间输入时不能重复扣除。负时间差和负派生值有效。

ROI 标签为 **Estimated Productivity ROI** 或 **Demo Productivity ROI**，不是 causal ROI，不等于现金回报。不计收入增长或未纳入的非人工质量损失，明确披露。旧版 −265% 的订阅费分母不得套用此公式。B≥0、C>0 时该 ROI≥−100%。

缺必需值返回 null/`missing_input`；C=0 返回 ROI null/`zero_cost`；H≤0 返回 cost/hour null/`no_positive_hours`；seats=0 返回 adoption null/`no_seats`，若付费仍>0另提示。不得输出 NaN、Infinity 或把缺失显示成 0。

部门／公司汇总按 ΣN/ΣC，不平均 ROI；只加兼容周期、完整且不重复分配的记录。缺记录显示 Partial、覆盖记录数，不输出完整 portfolio verdict。采用汇总是 tool-seat adoption，不是去重员工采用。不同质量定义不合并，不输出凭空的公司质量总分。

## 7. Scenario analysis：未知返工与盈亏平衡

返工估算：`W_scenario = current_correction_count × minutes_scenario / 60 − baseline_rework_hours`。原始 W 仍保留缺失，估计另存 scenario result，不回写为实测。

- low/base/high 是返工分钟数的大小，低返工通常是乐观财务情景；界面名称用 Low/Base/High rework，避免方向混淆。
- 每情景完整重算 B/C/N/ROI，展示上下界及固定假设；不是概率、置信区间或行业预测。
- 无范围就不编范围；有 S/R/L/A 时仍可计算 `W_break_even = S−R−A/L`，得到可承受的**额外**返工小时。
- 有基准返工小时及当前修正任务数>0时，`minutes_break_even = 60×(W_break_even + baseline_rework_hours)/current_correction_count`。若该门槛为负，说明即使当前返工为0也不能在这些假设下回本；不要展示“允许负分钟”。
- 三组 N 跨越0显示 Assumption-sensitive；全正/全负只描述测试范围；恰好0显示 Break-even。缺值显示 Unknown。
- 盈亏平衡只是财务门槛，不是允许错误的质量标准。

## 8. Charter、状态与建议（code only）

Demo 每 pilot 预置可编辑 charter：`adoption_min_pct=10`、`max_error_increase_pp=5`、`max_error_rate_pct=8`、`min_checked_per_group=100`、`max_critical_errors=0`。critical 指本例明确确认的严重错误。全部标注 **Demo policy, not an industry benchmark**。真实导入可暂不设置，未配置则 Unknown。

确认后规则保存版本；修改产生新版本和新 evaluation，不改写旧结果。每条规则有 clause ID、文字、数值和单位；规则引擎读取结构化配置，不能用 LLM 解读一段自然语言后自动执行。

| Dimension | States / conditions |
|---|---|
| Finance | N>0 Positive 绿；N=0 Break-even 黄；N<0 Negative 红；缺值 Unknown 灰；带 estimated/demo 和情景敏感标识 |
| Adoption | <min Low adoption 灰；≥min Above minimum 中性；无定义/分母 Unknown；不单凭采用判成功 |
| Quality | 已知关键错误超限立即 Warning 红，即使其他证据缺失；否则两期样本/定义/配置齐备才比较绝对上限和 pp 恶化上限，任一超限 Warning；全部适用检查通过则 Within limits 绿；否则 Unknown |
| Evidence | observed / estimated / mixed / synthetic demo；另列输入覆盖和未确认项，不换算成90%置信度 |

一个 pilot 同时保留各维度状态，不把绿色 ROI 覆盖质量红灯。每个状态提供实际值、单位、阈值/运算符、输入来源、计算 ID、clause ID 和局限。

Recommendation 按顺序确定：

1. 已确认质量超限 → **Fix**，写明实际告警及财务缺口，不因其他缺失掩盖风险。
2. 财务/采用/质量必要信息缺失、数据 disputed/unreviewed → **Investigate**，列关键缺口和最小补充测量。
3. 情景 N 跨越0 → **Investigate**，显示盈亏平衡门槛。
4. 已知 N≤0 或 adoption 低 → **Fix**，区分返工、费用、席位闲置；不直接断言取消订阅。
5. N>0（有情景时全部>0）、质量 Within limits、采用达阈值且输入已确认 → **Scale candidate**，仍需人审。

首版不返回 Kill；将原文 Kill 改为 Reduce/Stop review 的后续政策项，不因“统计不显著”认定无效。证据模式为 synthetic 时同样运行规则，但结论始终注明 Demo。只有 point estimate 而无合理范围时可输出 provisional Scale candidate，明确 sensitivity not assessed。

## 9. LLM 与 CFO Brief

### 必做：CFO memo

输入：一次 evaluation 的 metrics、states、reason codes、对应 charter 条款、情景及局限。不得混入别的部门或旧版本结果。

输出：英文≤200词，3段（Findings / Hidden costs & uncertainty / Recommended next step）。建议使用结构化 sections，每条包含 `metric_ids` 和 `clause_ids`；显示引用可展开对应原始记录/公式/规则。

- LLM 不产生财务新数字、因果/置信度、缺失的返工时长或自动停止决定。
- 服务端检查结构、引用是否存在、所有数字是否对应允许的格式化指标（数字验证包括自然语言正文，不只引用列表）；失败重试一次，仍失败使用模板并说明验证未通过。
- 建议措辞不得强于 code recommendation；对数字验证之外的解释也限制输入事实和推荐动作类型，不声称验证可彻底消除幻觉。
- 请求超时15秒或异常用确定性模板（同一计算结果），标 Template fallback；有匹配缓存则标 Cached AI brief。不得静默显示“live”。
- 缓存键包括 evaluation/input/config fingerprint、模型和 prompt version。改变部门、月份、假设、规则后，旧 memo 标 Stale，不得当作当前报告；展示请求ID，避免慢响应覆盖新选择。

### 次要功能：智能映射／工单分类

映射首版用可见手动映射及明确别名；LLM只能建议，人确认后转换，不使用自报0.90分数当校准置信度。未知单位不得自动转换。

工单分类非主流程依赖：有时间再增加 reopened/heavily edited/escalated 候选标签，所有输出待人确认，不直接当质量真值或分钟数；有效样本分母为实际有结果的不同任务数，不固定写50。不会因扫描文字就得到返工工时。

条款首版按 pilot/topic 确定性检索，显示 clause ID 与原文；无需 pgvector，不将普通 lookup 冒称已实现向量 RAG。后续可替换 retrieval adapter，不能影响 rule 数值。

## 10. API / module boundaries

无论本地或服务端运行，均采用同一 TypeScript domain types：

```text
validateBundle(bundle) -> {validRows, issues, coverage}
deriveTimeInputs(record, assumptions) -> {S,R,W,provenance,limitations}
calculateMetrics(record, scenario?) -> MetricResult
evaluatePolicy(metrics, evidence, charter, scenarios) -> StatesAndRecommendation
aggregateEvaluations(results) -> PortfolioSummary
buildBriefPayload(evaluation, clauses) -> BriefInput
POST /generate-brief BriefInput -> {sections,mode,evaluation_id}
```

每 metric 返回 `{value:number|null, unit, status, reason_code, formula_id, input_refs}`。结果包含 pilot/month、data/formula/rules版本、input fingerprint、assumptions、limitation IDs。货币是GBP，rates内部用0–1，展示 percent×100；pp独立标识。

数据、阈值或情景更新 → 完成校验和重算 → 创建 evaluation snapshot → 刷新所有视角 → 旧 memo失效。人审只记录 reviewer display name 和 Accepted/Needs investigation，绝不触发外部系统。

Audit 首版为本地 append-only事件记录和可导出 JSON，不宣称防篡改安全保障；同设备数据可被修改。SHA-256 链和夜间验证延期，不阻塞功能。

## 11. 必备 Northwind fixtures 与预期结果

全部模拟；固定评估月份2026-11，费用GBP。给每字段 synthetic provenance，review_status=confirmed，说明是确认演示设定而非真实审计。

### A. Customer Support：使用正常，但返工不确定

- 10 seats，8 active users，订阅£1,500，额外API/其他/培训分摊显式为0，L=£30/h。
- 同类工单1,000；执行人工分钟基准12、当前6（两组各40个计时样本，演示假设可比）→ S=100h。
- 审核基准10h、当前15h → R=5h。
- 基准需修正40单×30min=20h；当前确认需修正100单，单次修改分钟 low/base/high=20/35/50。原始W=null。
- 直接传入两组错误检查 baseline 8/200，current 20/200，定义一致且 comparable=true；critical_errors=0。这里是独立QA数据，不把所有reopened直接当错误。
- 情景输出：W=13⅓/38⅓/63⅓h；N=£950/£200/−£550。
- 基准情景 B=£3,000，C=£2,800，ROI=7.14%，H=56⅔h；adoption80%；质量4%→10%，+6pp，超过8%绝对及+5pp恶化上限。
- Financial Assumption-sensitive；Quality Warning；最终 Fix（优先处理质量），同时注明价值方向不确定，**不是直接Scale**。
- W_break_even=45h；本月总返工65h；单次修改门槛39min。改变分钟数只更新 scenario 假设，不修改 QA 计数。改为缺失QA时变 Investigate，不假装通过。

### B. Engineering：高采用，返工抵消收益

- S=87h，R=0，W=120h，L=£50/h，订阅A=£1,000，其他费用0；20 seats、18 active。
- baseline errors80/1000，current265/1000，critical0，同定义可比。
- B=£4,350，额外人工£6,000，C=£7,000，H=−33h，N=−£2,650，ROI=−37.86%，cost/hour=null，adoption90%，质量+18.5pp。
- Finance Negative、Quality Warning，Fix。

### C. Sales：席位闲置与估计负价值

- S=10h，R=W=0，L=£30/h，A=订阅£1,917，其余费用0；30 seats、2 active。
- baseline20/1000、current20/1000，critical0，同定义可比。
- B=£300，C=£1,917，N=−£1,617，ROI=−84.35%，H=10h，cost/hour£191.70，adoption6.67%。
- Finance Negative、Adoption Low、Quality Within limits，Fix；建议核对需求/分配，不自动取消。

不得沿用旧 JSON 的硬编码 ai_insight、费用或ROI。fixtures使用上述值，所有派生结果由代码重算。A的不确定W使公司结果属于 scenario-based；选定A基准情景时总 B=£7,650、C=£11,717、N=−£4,067，ROI显示按总数计算；勿假装精确实测公司回报。

## 12. Acceptance criteria / Definition of Done

1. 全新启动无密钥也能加载三部门demo，切换部门/月，查看解释、情景、模板报告和审阅记录。
2. 存在密钥时真实AI brief可运行；无密钥/超时/错误/验证失败均有明确回退，数字保持一致。
3. 支持上传标准JSON和提供下载CSV模板；字段映射确认、非法行提示、有效行预览可用，不丢弃未确认数据。
4. A基准+£200、B−£2,650、C−£1,617及其ROI正确；A的20/35/50min情景分别+£950/+£200/−£550，盈亏平衡39min。
5. 不把正ROI覆盖质量Warning；不把高adoption直接Scale；删除质量数据后显示Unknown而非绿色。
6. 同一来源既给净小时又给审核返工时，禁止重复扣除；S/R/W允许负值。验证 S20/R−5/W−10/L30/A300 → N750、ROI250%。
7. 缺成本/缺W时不返回完整确定ROI；有批准情景则显示scenario结果；无情景时仍显示已知支出/采用及可算的门槛。
8. C0、H≤0、seats0、baseline error0、不足样本、阈值相等、重复行、active>seats、errors>checked都有明确行为，无NaN/Infinity。
9. 返回的每个结论可追溯metric/条款及输入；规则改变产生新版本，不改写旧快照；旧memo失效。
10. 多次选择部门及慢LLM返回不会串报告；相同输入输出可重复；刷新可恢复本地状态，Reset Demo不混入先前导入。
11. 测试计算与规则模块，构建通过；在浏览器手动走通上传/选择/改假设/生成/回退/打印，检查数字、空状态和错误提示。
12. 开发说明列出启动方式、可选模型配置、demo数据性质、限制、测试方法。不得声称已完成因果验证、真实审计、生产权限隔离或防篡改存储。

## 13. 与 Prarthana 原 spec 的对应调整

| 原提案 | v2 处理及理由 |
|---|---|
| 五界面、角色视角、shadow costs、CFO memo | 保留，所有视角基于同一计算结果 |
| 九步数据流 | 保留加载→映射→计算→规则→条款→memo→记录→人审的主逻辑，工单分类可选；不强迫无关数据进入流程 |
| Matched comparison / causal ROI | 现有CSV缺可确认的真实处理分配和同公司关联，延期；用明确标注的时间对比和估计 |
| 95% CI / bootstrap confidence / Kill on interval including0 | 不生成；证据模式和情景敏感性替代虚构置信度，统计不显著不等于没有收益 |
| Payback4.2个月等seed数字 | 不复制。缺初始投入与逐期净收益时 Not calculated；未来再实现现金流版本 |
| 50-ticket scan | 有效任务数作分母、标签待确认；标签不等于工时或质量真值 |
| RAG、pgvector、hash chain、07:00 agent | 首版条款lookup与事件记录即可；延期复杂基础设施，不自动执行动作 |
| 一pilot一个verdict | 修正为pilot对应多次评估快照，保留历史及输入版本 |

参考输入：[Prarthana 原技术 spec](../team-specs/Product%20Specification%20and%20Data%20Model%20AI%20ROI%20Verdict%20Engine%20%282%29.pdf)、[商业定位](../team-specs/Lovable%20Hackathon.docx)。客服系统字段与真实劳动时间区别参见 [Zendesk metrics](https://support.zendesk.com/hc/en-us/articles/4408827693594-Metrics-and-attributes-for-Zendesk-Support) 与 [Time Tracking](https://support.zendesk.com/hc/en-us/articles/4408822487450-Using-the-Time-Tracking-app)；这些资料支持场景设计，不提供本demo的公司数据。

## 14. 可直接复制的实施指令

> 按本 Product Spec v2 构建可运行的 Challenge 06 MVP。先检查现有项目并保留他人修改；复用已有技术栈，无应用时使用 React+TypeScript+Vite。以文档中的 Northwind 三部门demo与标准JSON/CSV模板开工，先完成确定性计算、独立状态、情景分析和输入校验，再连通五个界面及可回退的 CFO brief。所有demo数字从输入计算，禁止硬编码结论、虚构统计置信度或因果效果。未提供模型密钥时使用清楚标注的模板回退，不阻塞运行。执行本文验收测试与浏览器主流程，报告启动方式和未实现项。不要读取、打包或提交 personal/；不要自动push、部署或连接真实企业账户。
