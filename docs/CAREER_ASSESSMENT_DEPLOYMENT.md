# Career Assessment（aicareer）部署与开发说明

## 1. 后台（Nuxt-Admin）配置

`.env` 仅加载 aicareer 模块：

```dotenv
DATABASE_URL=postgres://postgres:postgres@localhost:5432/nuxt_igclass
SESSION_SECRET=<随机长字符串>

# 仅加载 aicareer 模块；关闭默认 blog layer
ENABLED_MODULES=aicareer
BLOG_ENABLED=false

# LLM（OpenAI-compatible；不配置时报告仍可生成，AI 功能降级）
LLM_API_KEY=...
LLM_BASE_URL=https://tokenhub.tencentmaas.com/plan/v3
LLM_MODEL=glm-5.3-flash
```

说明：
- `nuxt.config.ts` 根据 `ENABLED_MODULES` 挂载 `modules/aicareer`（含 `app/` 目录被识别为 Nuxt layer）。
- 微信小程序登录配置位于后台 `configs` 表：`wx.appid`、`wx.secret`、`wx.sessionTtlDays`（由后台配置管理，不写在小程序前端）。
- 后台首次启动会自动执行开发迁移并写入种子数据；生产环境先执行 `pnpm db:migrate:release`，再启动。

## 2. 安装、迁移与启动

```bash
cd /Users/oldmoon/Documents/github/Nuxt-Admin
pnpm install
node scripts/prepare-optional-modules.mjs   # 生成 .generated/optional-modules.ts（通常 postinstall/nuxt 自动执行）
pnpm db:migrate:release                     # 生产/单次迁移（含 aicareer:001）
pnpm dev                                    # 开发：http://localhost:3000
```

开发启动日志应包含：
```text
[aicareer] registering admin dashboard tables
[database] Migrations applied successfully
[aicareer] seed complete
```

种子内容（幂等）：
- 7 个测评：RIASEC 职业兴趣、Big Five、MBTI 探索版、职业价值观、AI 时代能力、职业适应力、优势与能力探索、AI 深度访谈。
- 1 套 AI 访谈模板 + 12 个阶段问题；3 套评分量规；3 个任务模板；14 个职业及职业-维度关联。

## 3. 后台使用

- 管理页面：`/dashboard/aicareer`（运营统计）、`/dashboard/careerInstruments`（测评）、`/dashboard/careerItems`（题库）、`/dashboard/careerInterviewTemplates`（AI Prompt 模板）、`/dashboard/careerSessions`（测评记录）、`/dashboard/careerReports`（报告）等。
- 角色权限：manifest 声明 `career-assessment.*` 权限；可在后台角色管理中授予非 admin 角色（如 `assessment_admin`、`assessment_editor`、`career_counselor` 映射到现有 RBAC）。
- 统计接口：`GET /api/modules/aicareer/admin/stats`（admin 或 `career-assessment.*` 权限）。

## 4. 微信小程序（uni-app x）

当前工作区：`/Users/oldmoon/Documents/HBuilderProjects/ai`

- 平台：uni-app x（Vapor 模式），编译目标 `mp-weixin`，AppID 在 `manifest.json` 的 `mp-weixin.appid` 配置。
- 后台地址：
  - 默认 `http://localhost:3000`（微信开发者工具需关闭域名校验：manifest 已设置 `urlCheck: false`）。
  - 真机调试：在登录页/我的页「后台地址」填写电脑局域网地址，例如 `http://192.168.x.x:3000`，并确保手机与电脑同网段、后台监听 `--host`。
- 登录：`uni.login` 获取 code → `POST /api/wx/login` → 保存 Bearer Token。非微信环境可使用后台签发的 token 调试（登录页「开发调试 Token」）。
- 首次使用流程：登录 → 填写个人档案 → 完成隐私政策与 AI 数据处理授权（未满 14 岁还需监护人授权）→ 首页推荐测评 → 作答（自动保存/断点续测）→ 提交计分 → 生成报告（轮询）→ 查看报告 / 补做 AI 访谈 / 创建行动计划。
- 编译验证命令（HBuilder CLI）：

```bash
"/Users/oldmoon/.hbuilderv-alpha/extensions/dcloud.hbuilderx-uniapp-sdk-5.38.2026112503-alpha/sdk.app/Contents/MacOS/cli" \
  launch mp-weixin --project "/Users/oldmoon/Documents/HBuilderProjects/ai" --compile true
```

## 5. 测试与质量检查

```bash
cd /Users/oldmoon/Documents/github/Nuxt-Admin
pnpm test modules/aicareer/test      # 18 个测试：计分/证据校验/计划/清单/真实数据库集成
pnpm typecheck                       # 模块无类型错误（仓库中存在其他模块既有类型告警）
pnpm lint
pnpm build
```

集成测试使用 `.env` 中的真实 PostgreSQL：覆盖档案/授权/未满14岁监护人、问卷提交幂等计分、报告异步生成与唯一性、行动计划、跨用户隔离与数据删除。测试数据以随机 openid 创建并在结束时清理。

## 6. 隐私与合规配置建议

- 部署前替换 `SESSION_SECRET` 与 `LLM_API_KEY`，避免提交到仓库。
- 配置 LLM 供应商数据留存/训练政策评估；仅发送最小化数据（模块不向模型发送 OpenID/手机号）。
- 小程序端需在微信后台配置《用户隐私保护指引》，声明收集的信息与用途；未成年人场景配置监护人同意流程说明。
- 定期审计 `career_consents`、`career_guardian_links` 与宿主 `audit_logs`（模块写入 `session.submit`、`interview.complete`、`report.generate` 等审计记录）。
- 如需删除数据：小程序「我的 → 注销并删除我的生涯数据」调用 `DELETE /api/modules/aicareer/profiles/me/data`；后台账号级删除 host `wx_users` 会级联清除全部 career 个人数据。
