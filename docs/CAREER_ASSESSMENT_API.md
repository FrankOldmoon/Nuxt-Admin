# Career Assessment（aicareer）API 文档

## 1. 认证与通用约定

- 小程序接口统一前缀：`/api/modules/aicareer`
- 请求头：`Authorization: Bearer <wx token>`（备用 `x-wx-token`）
- Token 获取：宿主 `POST /api/wx/login`（body: `{ code }`，返回 `{ token, user, isNew }`）
- 当前用户：宿主 `GET /api/wx/me`、`POST /api/wx/phone`
- 返回：JSON；错误格式为 HTTP 状态码 + `{ message, data: { code, ... } }`
- 分页参数：`page`（默认 1）、`pageSize`（默认 20，最大 100）；返回 `{ items, pagination: { page, pageSize, total, totalPages } }`
- 错误码：`UNAUTHORIZED`（401）、`CONSENT_REQUIRED`（403，`data.missing` 列出缺失授权）、`PROFILE_REQUIRED`（400）、`INSTRUMENT_NOT_FOUND` / `SESSION_NOT_FOUND` / `REPORT_NOT_FOUND` / `PLAN_NOT_FOUND`（404）、`VERSION_NOT_PUBLISHED` / `SESSION_NOT_EDITABLE` / `NO_RESPONSES` / `INTERVIEW_REQUIRED` / `INTERVIEW_LIMIT_REACHED` / `REPORT_RUNNING`（409）、`AI_CONFIG_MISSING`（503）、`AI_REQUEST_FAILED`（502）

## 2. 个人档案与隐私

| Method | Path | 说明 |
| --- | --- | --- |
| GET | `/profiles/me` | 获取档案，返回 `{ profile, onboardingCompleted }`；无档案时 `profile=null` |
| POST | `/profiles` | 创建档案；重复返回 409 `PROFILE_EXISTS` |
| PUT | `/profiles/me` | 更新档案（不存在时自动创建，相当于 upsert） |
| GET | `/profiles/me/summary` | 档案完整度、授权状态、测评统计、最新报告 |
| GET | `/profiles/me/progress` | 历史计分趋势、行动计划进度 |
| GET | `/profiles/me/export` | 导出个人全部生涯数据 JSON |
| DELETE | `/profiles/me/data` | 删除个人全部生涯业务数据（不删除 wx_users 本身） |
| GET | `/consents` | 授权记录列表 |
| POST | `/consents` | 记录授权：`{ consentType: 'privacy_policy'|'ai_processing'|'assessment'|'guardian'|'multimodal', policyVersion, granted, metadata? }` |
| GET | `/guardian-links` | 监护人关系列表 |
| POST | `/guardian-links` | 创建监护人关系：`{ guardianName, guardianRelation?, guardianContact?, consentStatus?: 'pending'|'granted' }` |

档案字段：`ageBand(child|junior|senior|university|early_career|mature)`、`birthYear`、`educationStage`、`learningWorkStatus`、`region`、`major`、`occupation`、`futureGoals`、`assessmentPreferences[]`、`interestedFields[]`、`growthGoals`、`onboardingCompleted`。

## 3. 测评目录

| Method | Path | 参数/说明 |
| --- | --- | --- |
| GET | `/instruments` | `ageBand, category, method, keyword, difficulty, page, pageSize`；返回 `items, filters, pagination`；包含收藏状态与已发布版本（内置 RIASEC、Big Five、MBTI 探索版、价值观、AI 时代能力、适应力、优势与 AI 深度访谈） |
| GET | `/instruments/:id` | `:id` 支持数字 ID 或 slug；返回版本、维度、专业性说明与 `dataNotice` |
| GET | `/recommendations` | 按档案年龄段与兴趣推荐测评，返回 `{ ageBand, items: [...instrument, reason, score] }` |
| GET | `/favorites` | 收藏列表 |
| POST | `/favorites` | body `{ instrumentId }` |
| DELETE | `/favorites/:instrumentId` | 取消收藏 |

## 4. 测评执行

| Method | Path | 说明 |
| --- | --- | --- |
| POST | `/sessions` | 开始测评：`{ instrumentId? , instrumentSlug?, versionId?, mode? }`；校验档案与必需授权；返回 `session, instrument, version, dimensions, items`（题目已剔除计分规则/反向计分字段） |
| GET | `/sessions` | 列表：`status, instrumentId, page, pageSize`；返回 `instrument` 与 `report` 摘要 |
| GET | `/sessions/:id` | 详情：会话、题目、已保存答案、计分、访谈状态、报告摘要 |
| PUT | `/sessions/:id/progress` | 保存进度：`{ progress?: object, currentStep?: string, status?: 'paused'|'in_progress' }` |
| POST | `/sessions/:id/responses` | 保存作答：`{ itemId, response }` 或 `{ responses: [{ itemId, response }] }`；upsert |
| POST | `/sessions/:id/submit` | 校验归属并通过事务/咨询锁执行计分（幂等）；返回 `session, scores, quality, warnings, scoringVersion, alreadyScored` |
| POST | `/sessions/:id/complete` | 完成会话并创建异步报告任务（幂等，每会话仅一份报告）；返回 `session, report{id,status,version}` |
| POST | `/sessions/:id/retake` | 基于原测评版本创建重测会话 |
| GET | `/sessions/:id/result` | 返回会话、带解释的 scores、AI 证据、任务提交、访谈与报告 |

作答约束：会话处于 `submitted/scored/completed/cancelled` 时拒绝保存作答；AI 访谈模式在完成访谈前调用 `/complete` 返回 `INTERVIEW_REQUIRED`。

## 5. AI 访谈

| Method | Path | 说明 |
| --- | --- | --- |
| POST | `/sessions/:id/interview/start` | 创建/恢复访谈；写入开场白 assistant turn；返回 `interview, messages, resumed` |
| POST | `/sessions/:id/interview/turn` | body `{ content }`；调用宿主 LLM（OpenAI-compatible），保存 user + assistant turn，更新轮数/当前问题；返回 `interview, userMessage, reply, model, provider` |
| GET | `/sessions/:id/interview/history` | 返回 `interview, template, messages` |
| POST | `/sessions/:id/interview/pause` | 暂停访谈 |
| POST | `/sessions/:id/interview/resume` | 继续访谈 |
| POST | `/sessions/:id/interview/complete` | 结束访谈并执行结构化证据提取（JSON Schema 校验）；AI 失败时写入 `general` 降级证据与 limitations，返回 `warnings` |

说明：当前 `/turn` 为同步 JSON 响应；WebSocket/SSE 流式可基于同一服务层后续扩展（见 AI 引擎文档）。

## 6. 任务测评

| Method | Path | 说明 |
| --- | --- | --- |
| GET | `/tasks/templates` | 任务模板列表（可带 `instrumentId`），包含评分量规 |
| POST | `/sessions/:id/tasks/submissions` | 提交任务与作品：`{ taskTemplateId, content, attachments? }`；若模板绑定量规则调用 AI 按量规分析并保存分析结果；AI 失败不伪造分数，原始提交安全保存 |
| GET | `/sessions/:id/tasks/submissions` | 会话任务提交记录 |

## 7. 报告

| Method | Path | 说明 |
| --- | --- | --- |
| GET | `/reports` | 列表：`status, page, pageSize`；含 instrument 摘要 |
| GET | `/reports/:id` | 报告详情与历史版本列表 |
| POST | `/reports/:id/regenerate` | 重新生成报告（异步；生成中返回 409 `REPORT_RUNNING`） |
| POST | `/reports/:id/share` | 生成/复用报告分享 token，返回 `shareToken` 与小程序分享路径（仅报告本人） |
| GET | `/share/reports/:token` | 公开分享快照（无需登录）；仅返回去标识化的核心发现、维度分数、推荐方向等，不包含 wxUserId/sessionId/访谈原文 |

报告状态：`pending → running → completed / failed`。生成内容包括：`overview, coreFindings, dimensionScores, interest/personality/values/ability/adaptability/aiEraAnalysis, aiInterviewFindings, taskPerformance, recommendedDirections, potentialChallenges, learningSuggestions, actionPlanDraft, aiAnalysis, metadata`。

## 8. 行动计划

| Method | Path | 说明 |
| --- | --- | --- |
| GET | `/plans` | 我的计划列表（含 items） |
| POST | `/plans` | 创建计划：`{ reportId?, title?, startDate?, items? }`；仅传 `reportId` 时根据报告自动生成 7d/30d/90d/1y 四项 |
| PUT | `/plans/:id` | 更新标题/状态（`active|archived`） |
| PUT | `/plans/:id/items/:itemId` | 更新条目：`{ status?: 'pending'|'in_progress'|'done', progress?: 0-100 }`，状态与进度联动 |
| GET | `/plans/:id/progress` | 计划进度与按周期统计 |

## 9. 职业探索

| Method | Path | 说明 |
| --- | --- | --- |
| GET | `/occupations` | 职业库列表：`keyword, category, industry, page, pageSize` |
| GET | `/occupations/:id` | `:id` 支持数字 ID 或职业 code，返回维度关联 |
| GET | `/recommendations/careers` | 参数 `sessionId? , limit?`；基于用户最新计分与职业-维度权重计算参考方向，返回 `matchScore/matchLevel/matchedDimensions/reasons/disclaimer` |

## 10. 后台管理接口

- 通用 CRUD：`/api/dashboard/data/<table>`，表逻辑名见 `modules/aicareer/server/utils/fields.ts`（如 `careerInstruments`、`careerItems`、`careerProfiles`、`careerSessions`、`careerReports` 等）。权限使用宿主 Dashboard RBAC。
- 统计：`GET /api/modules/aicareer/admin/stats`，需要宿主 cookie 会话且为 admin 或具有 `career-assessment.*` 权限。
- 页面：`/dashboard/aicareer`；其余表在 `/dashboard/<table>`。
