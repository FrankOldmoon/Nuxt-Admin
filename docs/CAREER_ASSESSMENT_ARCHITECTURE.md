# Career Assessment（aicareer）架构说明

## 1. 模块定位与边界

- 后台仓库：`Nuxt-Admin`
- 业务模块：`modules/aicareer/`（按用户要求以 `aicareer` 作为模块 ID 与 `.env` 加载项）
- 前端工程：uni-app x 小程序（当前工作区 `HBuilderProjects/ai`，Vapor 模式，编译目标 `mp-weixin`）
- API 前缀：`/api/modules/aicareer/**`
- 数据表前缀：`career_*`

模块遵循宿主 Module SDK 约束：

- 模块服务端只从 `server/sdk` 导入宿主能力（`db`、`writeAudit`、`getWxUserByToken`、`getAuthContext`、`registerDashboardTable`、`loadLlmConfig`、`runLlmChatTurn` 等）。
- 不直接向 Core 添加 career 业务逻辑。
- 最小 SDK 扩展：`server/sdk/index.ts` 增加导出 `loadLlmConfig / runLlmChatSync / runLlmChatTurn`；同时修复 `server/utils/llm.ts` 中 `getConfigValue` 的显式导入，以便 Node/Vitest 环境不依赖 Nuxt 自动导入。

## 2. 物理结构

```text
modules/aicareer/
├── module.ts                 # 模块 manifest、权限、表清单、API 清单、迁移、seed、register
├── register.ts               # 宿主 Agent 工具注册（aicareer.instruments.count）
├── nuxt.config.ts
├── server/
│   ├── database/
│   │   ├── schema.ts         # Drizzle schema（26 张 career_* 表）
│   │   └── migrations.ts     # 模块独立迁移 aicareer:001-create-career-tables
│   ├── scoring.ts            # 纯 TypeScript 计分引擎（无 LLM 依赖）
│   ├── seed-data.ts          # 测评/题目/访谈模板/量规/职业种子定义
│   ├── seed.ts               # 幂等 seed（模块 seed hook 调用）
│   ├── context.ts            # wx Bearer 认证、管理员鉴权、校验工具
│   ├── profile.ts            # 用户档案、授权、监护人、隐私导出/删除
│   ├── catalog.ts            # 测评目录、推荐、收藏
│   ├── session.ts            # 测评会话、自动保存、提交计分、完成、重测
│   ├── interview.ts          # AI 访谈引擎、对话轮次、证据提取与校验
│   ├── task.ts               # 任务模板与量规化 AI 作品分析
│   ├── occupations.ts        # 职业库与基于探索结果的职业方向推荐
│   ├── report.ts             # 异步报告生成、版本、重新生成
│   ├── plans.ts              # 行动计划与进度
│   ├── admin.ts              # 后台运营/质量统计
│   ├── plugins/aicareer.ts   # 注册 Dashboard CRUD 表与菜单
│   ├── utils/fields.ts       # Metadata-driven CRUD 表定义
│   └── api/modules/aicareer/**  # 小程序 HTTP API 路由（Nitro 文件路由）
├── app/pages/dashboard/aicareer.vue  # 后台 Career 数据统计页
└── test/                     # 单元测试 + 真实数据库集成测试
```

## 3. 引擎分层

```text
微信小程序 (uni-app x)
  │  Authorization: Bearer <wx token>
  ▼
/api/modules/aicareer/**  (Nitro 路由，模块自带)
  ├─ requireWxActor → 宿主 wx_sessions / wx_users
  ├─ User Profile Engine        profile.ts
  ├─ Assessment Center          catalog.ts
  ├─ Assessment Execution       session.ts
  ├─ Scoring Engine             scoring.ts（纯 TS）
  ├─ AI Interview Engine        interview.ts
  ├─ Task Assessment Engine     task.ts
  ├─ Career Recommendation      occupations.ts
  ├─ Report Generation Engine   report.ts（异步任务）
  ├─ Growth Plan Engine         plans.ts
  └─ Admin Stats / CRUD         admin.ts + fields.ts + dashboard page
  ▼
PostgreSQL (career_*)
  ▼
宿主 LLM：server/utils/llm.ts（Model Gateway, OpenAI-compatible）
```

### 3.1 认证与隔离

- 小程序端：Bearer Token 由宿主 `POST /api/wx/login` 签发；模块通过 SDK `getWxUserByToken` 解析。
- 所有个人数据查询/写入均强制附带 `wxUserId` 条件；非本人访问统一返回 `SESSION_NOT_FOUND / REPORT_NOT_FOUND / PLAN_NOT_FOUND`，不泄露资源是否存在。
- 后台：复用宿主 Dashboard 会话与 RBAC；统计接口要求 admin 或 `career-assessment.*` 权限。
- 监护人：未满 14 周岁（`birthYear` 推算或 `ageBand=child`）标记 `guardianRequired=true`，开始测评/访谈前必须存在已授予的 `guardian` 授权。

### 3.2 测评版本与可追溯性

- `career_instruments` → `career_instrument_versions` → `career_dimensions` / `career_items` / `career_scoring_rules`。
- 会话固定引用 `instrument_version_id`；已发布版本在 seed 中不改题库/计分，只允许新增版本。
- 每次计分写入 `career_scores`（含 `scoring_version / interpretation_key`），报告写入 `algorithm_version / scoring_version / model_version / prompt_version`，并保存 `career_report_versions` 历史快照。

## 4. 后台管理

- 通过 `registerDashboardTable` 注册 24 张表（测评、版本、维度、题目、计分规则、AI 访谈模板/问题库、量规、任务模板、用户档案、监护人授权、授权记录、测评记录、AI 访谈/对话/证据、任务提交、计分结果、报告、行动计划/任务、职业库/关联、收藏）。
- 菜单合并到宿主 `configs['dashboard.menu']`，含 `/dashboard/aicareer` 统计页。
- 统计页展示：建档用户、年龄段分布、测评完成率/平均用时、各测评使用量、AI 轮次/Token/模型分布、报告状态与失败率、作答质量标记、任务分析失败率、证据覆盖度。

## 5. 前端小程序（uni-app x）

- 5 个 Tab：首页、测评、AI 探索、成长报告、我的。
- 页面：登录、个人档案与授权、测评详情、问卷作答（自动保存 + 断点续测）、AI 访谈（聊天/暂停/继续/完成证据）、报告详情（轮询异步状态）、行动计划、职业探索。
- 统一请求封装 `utils/api.uts`，登录态存储于本地缓存；支持在登录页 / 我的页配置后台地址（真机调试可改为局域网地址）。
- 所有 CSS 仅使用 class 选择器并显式声明 `flex-direction`。

## 6. 关键设计假设

1. 模块 ID 使用 `aicareer`（与 `.env` 的 `ENABLED_MODULES=aicareer`、现有目录 `modules/aicareer` 一致），API 前缀相应为 `/api/modules/aicareer/**`，未使用计划书中的 `career-assessment` 路径。
2. 量表题项为自行编写的探索版，保留理论与来源说明，不冒充官方常模版本；未建立常模前不输出百分位。
3. 报告以确定性结构化数据为主体，AI 解释为可选增强；AI 失败时报告仍生成并记录 `aiStatus=failed`。
4. AI 访谈证据与量表分数严格分离展示。
