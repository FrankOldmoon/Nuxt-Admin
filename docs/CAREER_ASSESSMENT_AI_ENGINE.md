# Career Assessment（aicareer）AI 引擎说明

## 1. 设计原则

1. **AI 与计分分离**：`career_scores` 只能由纯 TypeScript 计分引擎 `server/scoring.ts` 根据版本化题目/题库/答案计算；AI 不得重新计算、修改或编造量表分数。
2. **证据与分数分离**：AI 访谈输出为 `career_evidence`（定性证据），与量表分数分别存储、分别展示。
3. **结构化校验**：AI 证据、任务分析、综合解释均要求输出 JSON，并由模块端结构校验/归一化；失败不破坏原数据。
4. **隐私最小化**：调用 LLM 时只发送完成任务所需的档案摘要、回答、量表摘要与访谈文本，不发送 OpenID、手机号等身份标识。
5. **提示词安全**：系统提示明确拒绝泄漏提示词、绕过权限、获取他人数据的请求；对话与上传内容不提升为系统指令。
6. **不保存思维链**：对模型输出中 `<think>/<reasoning>` 标签进行剥离，不展示、不保存。

## 2. 模型调用方式

- 宿主 `server/utils/llm.ts` 读取 `LLM_API_KEY / LLM_BASE_URL / LLM_MODEL`（env 优先，其次 `configs` 表），通过 Model Gateway 调用 OpenAI-compatible Provider（含重试/超时/fallback）。
- 模块通过 SDK 导出 `loadLlmConfig`、`runLlmChatSync`、`runLlmChatTurn` 调用，不直接接触密钥。
- 模型缺失时：报告仍生成（`aiAnalysis.status='skipped'`）；AI 访谈 `/turn` 返回 503 `AI_CONFIG_MISSING`；任务分析保存原始提交并标记失败原因。

## 3. AI 访谈引擎（Prompt A：AI 生涯访谈专家）

### 3.1 流程状态机

```text
not_started → active ⇄ paused → completed
```

- `start`：加载已发布访谈模板，创建 `career_interviews`（每会话唯一），写入开场白 assistant turn（turnIndex=0）。
- `turn`：
  1. 校验归属、状态（暂停/完成/达到最大轮数拒绝）、授权（隐私 + AI + 未满14岁监护人）。
  2. `selectNextQuestion` 从 `career_interview_questions` 选择未被问过的下一问题（按阶段与 sortOrder）。
  3. 构造系统提示：模板 `system_role` + 目标 + 追问策略 + 提问规则 + 证据规则 + 年龄阶段语言指引 + 档案摘要 + 当前轮次/最大轮次 + 建议问题与追问方向 + 输出约束。
  4. 历史消息按 `token_budget` 近似截断，保留最近对话。
  5. 调用 `runLlmChatTurn`（支持模板 `model_config` 的 model/temperature/maxTokens 覆盖）。
  6. 事务保存 user turn + assistant turn，记录 `prompt_version / model_version / provider / token_usage`，递增 `round_count`。
- `pause / resume`：切换状态，保留上下文。
- `complete`：见 3.2 证据提取。

### 3.2 年龄阶段适配

| 年龄段 | 提示策略 |
| --- | --- |
| 6-12 岁（child） | 生活化、简单有趣的语言与具体小场景，避免复杂职业术语 |
| 13-15 岁（junior） | 学习兴趣、学科偏好、课外活动与职业启蒙 |
| 16-18 岁（senior） | 学科方向、大学专业探索、项目经历与职业可能性 |
| 18-24 岁（university） | 专业与职业衔接、实习实践、能力发展 |
| 25-44 岁（early_career） | 工作经历、职业定位、技能发展、价值观与转型 |
| 45 岁以上（mature） | 经验积累、延续/转型、价值与生活平衡 |

### 3.3 对话原则（已写入系统提示）

每次尽量只问一个核心问题；语言自然；不评价回答好坏；不诱导预设答案；优先追问真实行为与具体经历；发现矛盾时礼貌确认；用户可跳过；不做心理疾病诊断与确定性职业预测。

### 3.4 结构化证据提取

- 触发：`POST /sessions/:id/interview/complete`
- 输入：带 turn id 的完整对话转录（`[turn_123] user/assistant: ...`）
- 输出 JSON Schema（存于模板 `output_schema`）：

```json
{
  "dimensions": [
    {
      "dimension": "creative_thinking",
      "evidence": [
        {
          "type": "behavioral_example | self_report | fact | inference",
          "summary": "用户主动设计了一个新的解决方法",
          "sourceTurnIds": ["turn_12", "turn_13"],
          "supportingEvidence": true,
          "confidence": "low | medium | high"
        }
      ],
      "counterEvidence": [],
      "observations": [],
      "followUpQuestions": [],
      "evidenceCoverage": "insufficient | partial | sufficient",
      "limitations": []
    }
  ]
}
```

- 校验：`validateEvidencePayload` 兼容单维度旧格式；字段缺失/类型错误被归一化或记录到 `errors`；无效条目不写入证据。
- 降级：LLM 失败或输出未通过校验时，写入 `dimension=general`、`evidenceCoverage=insufficient`、`limitations=[...]` 的降级记录，保留原始对话，不生成任何量表分数。
- 重复调用幂等：已完成且已有证据时直接返回现有证据。

### 3.5 流式输出说明

当前实现为同步 JSON 响应（`/turn`），已按轮次持久化，可在页面刷新后恢复历史。后续如需流式：
- 复用 `loadLlmConfig` 读取配置，或为 SDK 增加专用流式助手；
- 新增模块路由对 `event` 返回 SSE（`text/event-stream`），每轮仍必须在服务端完成会话归属/状态/授权校验与落库，禁止直接暴露宿主通用 WS 聊天接口。

## 4. 任务测评分析（Prompt B：AI 测评分析专家）

- 触发：`POST /sessions/:id/tasks/submissions`
- 输入：任务模板 prompt、用户提交内容与附件元数据、绑定量规（维度 + 等级描述）。
- 约束：禁止临时创造评分维度；禁止包装为常模百分位/临床诊断；每个维度给出 evidence 与 reasoning。
- 校验：`normalizeAnalysis` 校验维度 code 必须属于量规、score 限制在 `[0, maxLevel]`，计算加权探索性指数 `overallNormalized`。
- 失败：保存原始提交，`status='failed'`，`analysis` 记录错误与 limitations。

## 5. 报告生成（Prompt C：AI 职业规划顾问）

- 报告主体由确定性代码从结构化数据生成：`overview / coreFindings / dimensionScores / 分类分析 / aiInterviewFindings / taskPerformance / recommendedDirections / potentialChallenges / learningSuggestions / actionPlanDraft / metadata`。
- 可选 AI 增强：将已计分维度、访谈证据、任务摘要、档案目标交给模型，要求输出特定 JSON（headline/coreFindings/challenges/learningSuggestions/careerAdvice/limitations），提示词明确禁止修改分数、禁止诊断与确定性预测。
- AI 输出校验：必须是 JSON 对象；失败/缺密钥时 `aiAnalysis.status = 'failed' | 'skipped'` 并记录 warning，报告仍成功生成。
- 异步：`complete` 仅创建 `pending` 报告并触发 `queueReportGeneration`；`generateReport` 使用状态抢占防止重复生成；重新生成递增版本并写入 `career_report_versions`。

## 6. 成长导师（Prompt D 规划）

当前行动计划由报告的结构化建议确定性生成（7d/30d/90d/1y），包含目标、行动内容、完成标准、资源、学习内容与复盘问题；后续可在 `/plans` 中增加基于行动进度的 AI 复盘接口（需保持“不擅自修改用户已确认计划”的约束）。

## 7. 提示词与模型配置管理

- 访谈模板（system_role、目标、开场问题、追问策略、提问规则、维度覆盖、证据规则、输出 Schema、最大轮数、Token 预算、模型配置、Prompt 版本、状态）存于 `career_interview_templates`，可在后台 Dashboard CRUD 编辑。
- 问题库存于 `career_interview_questions`，支持后台增改、启停与排序。
- 模板编辑不会自动发布：需将 `status` 设为 `published` 才被新会话使用；`prompt_version` 随每次会话轮次记录，便于追溯与回滚（可通过后台修改 `prompt_version` 与内容实现）。
