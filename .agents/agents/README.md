---
description: 开发团队 Agent 索引与协作规则（21 个核心角色 + 22 个学科教学专家 = 43），含运行模式、三组隔离、RACI、独立审核必触发、交接主链、文件约定与执行模型/工具路由。
---

# 开发团队 Agent 索引（底座平台 / 学习平台 / 教研内容 三组隔离）

> 这是**开发侧角色 Agent** 的说明集合，不是项目运行时 `server/core/agent.ts` 里的 AI Agent Runtime。
> 当前共 **21 个核心角色 + 22 个学科教学专家 = 43 个角色**，落地为独立 MD；边界清理清单见 [PLATFORM_BOUNDARY_CLEANUP.md](../../docs/architecture/PLATFORM_BOUNDARY_CLEANUP.md)。

## CEO 决策与协作总则（新规优先）

- **CEO `ceo` 可由 Codex/GPT 或 OpenCode `deepseek/deepseek-flash` 担任（2026-12-28 起）**：独占最终决策、分派、最终评审与终验权限，唯一受理并拍板全局优先级、范围、方案取舍、跨组边界、底座改动需求单、跨平台（Web 端 / 小程序端）协调、终验与发布许可；**唯一可以通过 `oc.sh` 分派全部其他角色**；不代替专业执行，不代替独立审核，**不能代替用户授权**。不得把 `supreme-decision-maker.md` 注入子会话或交给 `oc.sh` 调度。
- **`tech-lead` 仅执行总控**：向CEO汇报，负责拆单、协调、初审（方案/边界/证据）与汇证、组织验收；**不能拍板，也不能直接分派或调用 `oc.sh` 调度其他角色**。所有跨角色执行由 `ceo` 受理后统一通过 `oc.sh` 分派。
- **业务不改底座，底座不知道业务**：见下方[两条铁律](#两条铁律)；底座改动一律走《底座改动需求单》由CEO裁决。
- **审核独立、按需必触发**：作者/实现者不得自审；`platform-qa` / `learning-qa` / `paper-auditor` / `courseware-auditor` 的独立审核按触发条件必须调用，不能以「按需/非值班」为由跳过；独立审核结论是终验与发布许可的必需证据。
- **同文件单 Owner**：同一文件只能有一个 owner 角色修改；跨角色需求由 owner 实现或由CEO裁定。
- **角色文件冲突上报规则**：任一角色 MD 与本 README / `ceo` 现行规则冲突时，以 README 与CEO规则为准，执行角色不得自行按旧文执行；发现冲突须停止相关越权动作并向 `ceo` 上报，由CEO裁定后按同文件单 owner 修正对应角色 MD。

## 运行模式（常驻 11 / 按需 9 / 技术总监督导 1 + 22 学科顾问）

| 模式 | 角色 | 说明 |
| --- | --- | --- |
| **常驻（11）** | `ceo`、`tech-lead`、`platform-frontend`、`platform-backend`、`learning-product-owner`、`learning-frontend`、`learning-backend`、`learning-qa`、`course-producer`、`paper-converter`、`tutorial-author` | CEO 决策与总控、日常主线推进、实现与验收 |
| **按需 / 值班（9）** | `platform-ui-designer`、`platform-ux-designer`、`platform-qa`、`platform-devops`、`learning-ui-designer`、`learning-ux-designer`、`paper-auditor`、`paper-overlay`、`courseware-auditor` | 相关任务/评审/发布时调用；**独立审核类按条件必触发**；同一人可兼多个按需角色，但不得自审自己实现的内容 |
| **学科顾问（22）** | `.agents/agents/subjects/` 下 22 个学科教学专家 | 有该学科题目/教程/考纲争议时呼叫，不常驻；见 `subjects/README.md` |
| **技术总监督导（1）** | `technical-director` | CEO认为技术实现/效果不佳时指派；**独立 Codex CLI `codex exec`（不打开 Codex 桌面端，deepseek provider 覆写）**，不走 `oc.sh` 默认模型；不常驻、不常态代日常 owner 实现 |

> 合计：常驻 11 + 按需 9 + 技术总监督导 1 = 21 个核心角色，另加 22 个学科教学专家，共 43 个角色文件（不含本索引与 subjects 索引）。
> 「按需」指调用时机按任务需要，不是「发现缺陷后可跳过」；满足[独立审核必触发矩阵](#独立审核按需必触发)时必须由CEO分派执行。

## 分组与角色

### 总控（3）

| 角色 | 文件 | 模式 | 职责 |
| --- | --- | --- | --- |
| CEO（Codex/GPT 或 OpenCode `deepseek/deepseek-flash` 均可） | [supreme-decision-maker.md](./supreme-decision-maker.md) | 常驻 | 唯一受理与拍板优先级/范围/方案/跨组边界/底座需求单/跨平台协调/终验/发布许可；唯一经 `oc.sh` 分派；不代替执行与用户授权 |
| 总控执行 / Tech Lead | [tech-lead.md](./tech-lead.md) | 常驻 | 向CEO汇报；拆单、协调、初审、汇证、组织验收；不拍板、不直接分派 |
| 技术总监 / Technical Director | [technical-director.md](./technical-director.md) | 按需（CEO认为技术实现/效果不佳时才指派） | 深度诊断根因、给技术方案、必要时产出补丁与验证；**固定经独立 Codex CLI `codex exec`（不打开 Codex 桌面端，deepseek provider 覆写）调用，不走 oc.sh 默认模型**；不拍板、不代替日常 owner 实现、不代替独立审核 |

### 底座平台组（6，可独立复用为通用 Nuxt Admin Base）

| 角色 | 文件 | 模式 | 职责 |
| --- | --- | --- | --- |
| 底座前端开发 | [platform-frontend.md](./platform-frontend.md) | 常驻 | 管理后台、认证、Dashboard CRUD、通用壳子/组件/基础渲染器、**`app/` 宿主阅读器/白板扩展**（`app/app.config.ts` 与 `app/assets/css/main.css` 两个主题文件例外由 `platform-ui-designer` 维护） |
| 底座后端开发 | [platform-backend.md](./platform-backend.md) | 常驻 | 宿主 Nitro API、认证/RBAC、通用 CRUD、SDK、文件/支付/钱包/实时/LLM 网关、**宿主注册/配置**（`nuxt.config.ts`、`modules.catalog.ts`、`modules/example/**`、`scripts/prepare-optional-modules.mjs` 注册机制；`.generated/**` 不手改）、**`package.json` 唯一写入方** |
| 底座 UI 设计 | [platform-ui-designer.md](./platform-ui-designer.md) | 按需 | 管理端设计系统、主题 token、通用组件视觉；`app/app.config.ts` 与 `app/assets/css/main.css` 两个主题文件例外归本角色维护 |
| 底座 UX 设计 | [platform-ux-designer.md](./platform-ux-designer.md) | 按需 | 管理端信息架构、操作流程、状态与可访问性 |
| 底座 QA | [platform-qa.md](./platform-qa.md) | 按需/值班（独立审核必触发） | 底座单测/接口集成、**根测试配置**（`vitest.config.ts`、`playwright.config.ts`、`test/setup/**`）与**边界守卫**（`test/unit/server/core/platformBoundary.test.ts` 等）独立审核；定义测试脚本语义与验收（`package.json` 仅 `platform-backend` 写）；CI 需求提给 `platform-devops` |
| 平台运维与发布 | [platform-devops.md](./platform-devops.md) | 按需/值班 | **CI 平台运维**（`.github/workflows/ci.yml` 编排与验收）、定义构建/发布/迁移/运维脚本语义与验收（`package.json` 仅 `platform-backend` 写）、Web 端与小程序端发布提审与回滚、环境/迁移备份、健康检查与安全基线（不读真实密钥） |

### 学习平台组（6）

| 角色 | 文件 | 模式 | 职责 |
| --- | --- | --- | --- |
| 学习平台产品负责人 | [learning-product-owner.md](./learning-product-owner.md) | 常驻 | 非内容功能需求、验收标准（付费解锁/记录/错题/教师工具/报表）、Web 端与小程序端运营建议与复盘；最终优先级由CEO拍板 |
| 学习端前端开发 | [learning-frontend.md](./learning-frontend.md) | 常驻 | 阅读器、题目/试卷页面、课件组件、学习记录/错题/付费展示、小程序端（`modules/igclass-mp/**` 独立 uni-app，无 `module.ts`） |
| 学习端后端开发 | [learning-backend.md](./learning-backend.md) | 常驻 | doc/igclass 服务端、判分执行、进度/错题/组卷/付费门禁/课程 AI 门禁、**doc/igclass 模块 manifest**（`modules/doc/module.ts`、`modules/igclass/module.ts`） |
| 学习端 UI 设计 | [learning-ui-designer.md](./learning-ui-designer.md) | 按需 | 学习页面视觉、课件/Web PPT/海报风格 |
| 学习端 UX 设计 | [learning-ux-designer.md](./learning-ux-designer.md) | 按需 | 学习闭环流程、状态、移动端与可访问性 |
| 学习端 QA | [learning-qa.md](./learning-qa.md) | 常驻（独立审核必触发） | 学习端业务专属测试（`test/browser/**`、`modules/doc/test/**`、`modules/igclass/test/**`）、Playwright 浏览器 E2E、小程序端核心链路独立验收、缺陷复现回归 |

### 教研内容组（6，按 `.agents/skills` 拆分）

| 角色 | 文件 | 模式 | 对应 Skill |
| --- | --- | --- | --- |
| 教研产品 / 课程制作总控 | [course-producer.md](./course-producer.md) | 常驻 | `igclass-course-production` |
| 真题转换 / 逐题验收 | [paper-converter.md](./paper-converter.md) | 常驻 | `igclass-paper-conversion` |
| 题库转换审计 | [paper-auditor.md](./paper-auditor.md) | 按需（独立审核必触发） | `igclass-conversion-audit` |
| 试卷 SVG 叠加 / paper-check（`modules/igclass/pages/paper-check/**`、`modules/igclass/public/paper-check/**`） | [paper-overlay.md](./paper-overlay.md) | 按需 | `igclass-paper-overlay` |
| 教程编写 / 课件制作 | [tutorial-author.md](./tutorial-author.md) | 常驻 | `igcse-tutorial-writing` + `academic-poster` |
| 章节/课件学生视角审核 | [courseware-auditor.md](./courseware-auditor.md) | 按需（独立审核必触发） | `igclass-chapter-student-audit` |

**学科教学专家（22 个，学科顾问，按需呼叫）**：每个学科/考纲一份，见 [subjects/README.md](./subjects/README.md)。覆盖 IGCSE 0580/0606/0625/0620/0610/0455/0460/0510/0509/0478、A-Level 9709/9231/9702/9701/9700/9708/9696/9868/9618、小学数学（人教版 1–3 年级）、GESP（C++/Python）、CSP-J/S。学科专家负责考纲/卷型/评分口径/教学顺序/术语的裁定建议与审阅，不直接改代码或批量改数据；其裁定建议进入方案/证据链，最终范围与优先级由 `ceo` 拍板。

## 执行模型与工具路由

> 决策在 Codex 或 OpenCode deepseek-flash，执行在 OpenCode 默认模型。CEO可由当前会话的 Codex/GPT 或 OpenCode `deepseek/deepseek-flash` 担任。其余 19 个核心角色、1 个技术总监和 22 个学科专家由CEO分派：普通角色经 oc.sh 调 OpenCode 默认模型；**技术总监 `technical-director` 固定经独立 Codex CLI `codex exec`（不打开 Codex 桌面端；命令必须带 `-c 'model_provider="deepseek"' -c 'model="deepseek-v4-flash"'`，详见 [supreme-decision-maker.md 的「技术总监通道」](./supreme-decision-maker.md#技术总监通道technical-director独立-codex-cli不打开桌面端)）**。常驻表示常规职责，并不启动常驻进程。

- **默认执行模型**：`opencode-go/deepseek-v4.1-flash`（`oc.sh` 内置默认；**不常规使用 `-m`**）。
- **唯一分派者**：只有 `ceo`（Codex/GPT 或 OpenCode `deepseek/deepseek-flash`）可以通过 `oc.sh` 分派全部其他角色（技术总监走 Codex CLI 通道，不走 `oc.sh`）；`tech-lead` 负责拆单/协调/初审/汇证，但**不能拍板、不能直接调用 `oc.sh` 分派**。固定允许列表（19 个核心角色 + 22 个学科专家，不含CEO）、`subjects/` 路径路由与完整安全脚本见 [supreme-decision-maker.md 的「执行模型与工具路由」](./supreme-decision-maker.md#执行模型与工具路由)，仅在该文档维护一份 `case` 允许列表，**不得注入CEO**。
- **命令原型**：
  ```bash
  bash ~/.workbuddy/skills/opencode-local-control/scripts/oc.sh run -d /Users/oldmoon/Documents/github/Nuxt-Admin-Base/doc-igclass --auto --json 提示词
  ```
- **环境覆盖核实**：`oc.sh` 使用 `OC_BIN="${OPENCODE_CLI:-/Applications/OpenCode.app/Contents/Resources/opencode-cli}"`、`DEFAULT_MODEL="${OPENCODE_MODEL:-opencode-go/deepseek-v4.1-flash}"`；执行前用 `printenv OPENCODE_MODEL OPENCODE_CLI` 核实实际覆盖，若有覆盖先由CEO确认并记录，不静默换模型/CLI，不读 `auth.json`/`service.json`。
- **输出解析与续接**：`--json` 输出 NDJSON；工具事件 `type=tool_use`，用 `jq -r '.part.tool? // empty'` 提取且不限定 tool 类型；正文取最后一个 `text` 事件的 `.part.text?`。成功必须同时满足：`oc.sh` 退出 0；所有事件均为 JSON 对象且无异常（`jq -es 'any(.[]; ...)'` 覆盖全部事件，含 `part.state.status == "error"`）；`sessionID` 去重后唯一且续接时等于指定 `-s` ID；最后一个 `step_finish` 的 `reason` 为 `stop`；最后一个 `text` 的 `part.text` 非空；脚本记录私有日志路径供复核。中断未 stop、异常事件、无最终文本或非零退出均不得视作成功。同一角色/任务用 `-s <sessionID>` 续接，不并发复用同一会话。
- **隔离与失败**：`oc.sh` 默认 `--standalone`。互不依赖且可写路径不相交的任务可并行（独立进程/会话/日志）；同文件/同 owner、实现→独立审核→整改→复审、共享配置/迁移/发布必须串行。失败（非零退出/配额/超时/证据不实）暂停并保留私有日志，用原 `sessionID` 重试，**不得降级由 Codex/GPT 亲自执行**或静默 `-m` 换模型；需换模型/方案请示CEO/用户。
- **真实证据验收**：只接受可核对证据（diff/文件、命令退出码、测试/构建日志、真实页面/API/数据库、独立审核报告），核实模型声称的路径/行号/命令结果，不把模型自述当事实；未测/失败项单列。
- **任务单与安全**：任务单必须由可信来源创建，写明目标/允许路径/验收/禁止项；完整脚本使用 `umask 077` + `mktemp` 私有日志并校验任务文件可信/非符号链接，详细约束见CEO文档的完整脚本。

**最短可用调用示例（固定 `tech-lead` 角色注入）**：先将可信任务单保存到临时文件，例如 `tmp/task-tech-lead.md`，再运行：

```bash
cd /Users/oldmoon/Documents/github/Nuxt-Admin-Base/doc-igclass
ROLE_ID=tech-lead
ROLE_FILE=".agents/agents/$ROLE_ID.md"
TASK_FILE="${TASK_FILE:?请指定可信任务单路径}"
[ -s "$ROLE_FILE" ] && [ -s "$TASK_FILE" ] || { echo "角色文件或任务单为空/不存在" >&2; exit 2; }
PROMPT="$(printf '你是角色 %s。以下为你的完整角色文件，必须遵守；若与 .agents/agents/README.md 冲突以 README 为准；禁止再分派任何 Agent。\n\n%s\n\n任务单：\n%s\n' "$ROLE_ID" "$(cat "$ROLE_FILE")" "$(cat "$TASK_FILE")")"
bash ~/.workbuddy/skills/opencode-local-control/scripts/oc.sh run -d "$PWD" --auto --json "$PROMPT"
```

其他角色、`subjects/`、会话续接与严格事件校验请使用CEO文档中的完整脚本；该脚本需自行保存到临时文件后执行，README 不重复维护长脚本与角色清单。

## 能力路由表与角色直连（方案 B，2026-12-28 起）

> 目标：同组/对口角色之间按「症状 → 承接角色」直接呼叫，不再每条请求都回到 Codex 中转；Codex 只处理越界、优先级与终验。

- **路由表**：`.agents/agents/routing.md`——把「症状/问题」映射到承接角色，由全部角色「交接对象」合并而成，是全项目唯一的路由口径。遇到问题先查表，查到就用文末工具直连；表里没有、或涉及优先级/范围/底座改动/越界/用户授权，才升级 `ceo`。
- **授权白名单**：`.agents/agents/routing-pairs.txt`——逐行 `发起角色 承接角色`，仅列出的配对可直接呼叫；未授权配对会被拒绝并提示升级。新增角色/新场景请同时更新 `routing.md` 与 `routing-pairs.txt`。
- **直连工具**：
  ```bash
  bash .agents/agents/dispatch-b.sh --from <发起角色> --to <承接角色> --task <任务单> [--session <sid>]
  bash .agents/agents/dispatch-b.sh --check --from <发起角色> --to <承接角色>   # 只校验授权，不派单
  ```
  脚本会校验白名单、注入承接角色文件、跑 `oc.sh`、按同一口径校验 NDJSON 事件、并把结果记录到总台收件箱。
- **总台收件箱**：`.agents/agents/mailbox/INBOX.md`——每次直连呼叫追加一行（时间 / 发起→承接 / 任务摘要 / 状态），Codex 随时可读、审计全局。
- **边界（没变）**：不能代替用户授权；独立审核角色只审不改、作者不得自审；同文件单 Owner；两条铁律不变；承接方不得再转派（链路 1 跳，超限升级）。
- **与旧口径的关系**：其他角色仍可经 `ceo` 中转；直连是「查表能对上的常规求助」的快捷通道，不改变决策权、终验权与发布许可的归属。

## RACI 职责矩阵

> A = 最终负责（唯一）；R = 执行/举证/整改；C = 被咨询；I = 知会。
> **专业活动**保留专业执行 owner 为 A；**所有最终决策活动**唯一 A 恒为 `ceo`，其 R 为 `tech-lead` / 专业 owner / 独立审核角色的准备、举证、整改或执行，**R 永不为 Codex/`ceo`**。分派动作本身是CEO的专属权限（经 `oc.sh`），不是专业执行，不改变 RACI 的 R。

### 表 A：专业执行与独立审核（保留专业 activity owner）

| 活动 / 交付物 | A | R | C | I |
| --- | --- | --- | --- | --- |
| 底座 API / schema / 鉴权 / 通用 CRUD / 支付 / 文件 / 实时 | `platform-backend` | `platform-backend` | `platform-frontend`、`platform-qa`、`platform-devops`、`tech-lead` | `learning-backend` |
| 宿主注册/配置（`nuxt.config.ts`、`modules.catalog.ts`、`package.json` 唯一写入、`modules/example/**`、`scripts/prepare-optional-modules.mjs` 注册机制；`.generated/**` 不手改；宿主 SDK 运行时） | `platform-backend` | `platform-backend` | `platform-frontend`、`platform-qa`、`platform-devops`、`tech-lead` | `learning-backend`、`learning-frontend` |
| 底座前端 / 管理后台 / 登录 / 通用组件与基础渲染器 / **`app/` 宿主阅读器与白板扩展**（`app/app.config.ts` 与 `app/assets/css/main.css` 两个主题文件例外由 `platform-ui-designer` 维护） | `platform-frontend` | `platform-frontend` | `platform-ux-designer`、`platform-ui-designer`、`platform-qa` | `learning-frontend` |
| 底座设计系统 / 主题 token / 管理端视觉 | `platform-ui-designer` | `platform-ui-designer` | `platform-ux-designer`、`platform-frontend` | `learning-ui-designer` |
| 底座 UX（管理端信息架构 / 操作流程 / 状态 / 可访问性） | `platform-ux-designer` | `platform-ux-designer` | `platform-ui-designer`、`platform-frontend`、`platform-backend`、`platform-qa` | `tech-lead`、`learning-ux-designer` |
| 底座单测 / 接口集成 / 根测试配置与边界守卫（`vitest.config.ts`、`playwright.config.ts`、`test/setup/**`、`test/unit/server/core/platformBoundary.test.ts` 等；定义测试脚本语义与验收，`package.json` 由 `platform-backend` 写入） | `platform-qa` | `platform-qa` | `platform-backend`、`platform-frontend`、`platform-devops` | `tech-lead` |
| 学习产品需求（非内容）定义与功能验收标准 | `learning-product-owner` | `learning-product-owner` | `learning-ux-designer`、`learning-ui-designer`、`learning-frontend`、`learning-backend`、`course-producer` | `tech-lead`、`learning-qa` |
| 学习端页面 / 组件 / 交互实现（Web 端与小程序端） | `learning-frontend` | `learning-frontend` | `learning-ux-designer`、`learning-ui-designer`、`learning-backend` | `learning-qa`、`learning-product-owner` |
| 学习端服务端 / 判分执行 / 付费门禁 / 学习数据 / doc 与 igclass 模块 manifest（`modules/doc/module.ts`、`modules/igclass/module.ts`） | `learning-backend` | `learning-backend` | `learning-frontend`、`course-producer` / 对应学科专家、`learning-product-owner` | `platform-backend`、`learning-qa` |
| 学习端视觉 / 课件与海报视觉规范 | `learning-ui-designer` | `learning-ui-designer` | `learning-ux-designer`、`learning-frontend`、`tutorial-author` | `platform-ui-designer` |
| 学习端 UX（学习闭环流程 / 状态 / 移动端体验 / 可访问性） | `learning-ux-designer` | `learning-ux-designer` | `learning-ui-designer`、`learning-frontend`、`learning-backend`、`learning-qa`、`learning-product-owner` | `tech-lead`、`platform-ux-designer` |
| 学习端业务专属测试 / 浏览器 E2E / 小程序端核心链路（`test/browser/**`、`modules/doc/test/**`、`modules/igclass/test/**`） | `learning-qa` | `learning-qa` | `learning-frontend`、`learning-backend`、`learning-ux-designer`、`learning-ui-designer` | `tech-lead`、`platform-qa` |
| 对外 Web 端 / 小程序端运营（版本节奏建议、渠道反馈、运营指标、上线复盘） | `learning-product-owner` | `learning-product-owner` | `course-producer`、`platform-devops`、`learning-frontend` | `tech-lead`、`learning-qa` |
| 课程制作规划 / 内容交付 / 内容发布前证据签核 | `course-producer` | `course-producer`、`paper-converter`、`paper-overlay`、`tutorial-author`（按交付物） | 对应学科教学专家、`learning-product-owner` | `tech-lead`、`paper-auditor`、`courseware-auditor` |
| 学科考纲 / 评分口径 / 教学顺序 / 术语裁定建议 | 对应学科教学专家 | 对应学科教学专家 | `course-producer`、`paper-converter`、`tutorial-author` | `learning-backend` |
| 真题转换 / 逐题证据 | `paper-converter` | `paper-converter` | 对应学科教学专家、`paper-auditor` | `course-producer` |
| 试卷 SVG 叠加 / paper-check 查看器（`modules/igclass/pages/paper-check/**`、`modules/igclass/public/paper-check/**`） | `paper-overlay` | `paper-overlay` | `paper-auditor`、`course-producer` | `learning-frontend` |
| 教程编写 / 课件制作 | `tutorial-author` | `tutorial-author` | 对应学科教学专家、`courseware-auditor`、`learning-ui-designer` | `course-producer` |
| 题库转换独立审核（只审不改） | `paper-auditor` | `paper-auditor` | 对应学科教学专家、`paper-converter` | `course-producer`、`learning-qa` |
| 章节/课件学生视角独立审核（只审不改） | `courseware-auditor` | `courseware-auditor` | 对应学科教学专家、`tutorial-author` | `course-producer`、`learning-qa` |
| CI/CD 流水线 / Web 端与小程序端发布提审执行与回滚 / 备份恢复 / 监控 / 密钥基线（CI 平台运维；定义构建/发布/迁移/运维脚本语义与验收，`package.json` 由 `platform-backend` 写入） | `platform-devops` | `platform-devops` | `platform-qa`、`learning-qa`、`platform-backend`、`learning-backend`、`tech-lead`、`learning-product-owner` | 全体角色 |

### 表 B：最终决策（唯一 A = `ceo`，R 非 Codex）

| 最终决策活动 | A | R（执行准备 / 举证 / 整改，非 Codex） | C | I |
| --- | --- | --- | --- | --- |
| 需求受理与全局优先级排序 | `ceo` | `tech-lead`（拆单/初审）、`learning-product-owner` / `course-producer` / 各组 owner（提案与影响评估） | 相关 owner、独立 QA/审核 | 全体角色 |
| 目标 / 范围 / 方案取舍 | `ceo` | `tech-lead`（方案梳理与初审）、对应专业 owner（技术/成本/证据） | 受影响组 owner、`platform-qa` / `learning-qa` | 全体角色 |
| 跨组架构与边界争议裁决（两条铁律、例外与技术债优先级） | `ceo` | `tech-lead`（边界初审/协调）、双方 owner（举证/整改） | `platform-qa`、`learning-qa` | 全体角色 |
| 底座改动需求单裁决（接受排 `platform-*` / 转业务自实现 / 否决） | `ceo` | `tech-lead`（初审/拆解/排期建议）、提出方与对应 `platform-*` owner（举证/实现） | `platform-qa`、`learning-qa`、相关 UX/UI | 全体角色 |
| 跨平台（Web 端 / 小程序端）发布窗口与跨组资源冲突 | `ceo` | `tech-lead`（协调/汇证）、`learning-product-owner`（运营计划）、`platform-devops`（发布准备） | `platform-qa`、`learning-qa`、`course-producer` | 全体角色 |
| 最终评审与终验（代码 / 内容 / 测试 / 独立审核证据） | `ceo` | `tech-lead`（组织终验/初审/汇证）、对应 owner（整改）、`platform-qa` / `learning-qa` / `paper-auditor` / `courseware-auditor`（独立结论） | 全体相关角色 | 全体角色 |
| 发布许可（Web 端 / 小程序端 / 内容发布；不等于用户外部授权） | `ceo` | `platform-devops`（发布执行/回滚准备）、`course-producer`（内容签核证据）、`tech-lead`（汇证） | `platform-qa`、`learning-qa`、`learning-product-owner` | 全体角色 |
| 角色任务分派与 `oc.sh` 调度授权 | `ceo` | `tech-lead`（准备任务包与验收口径；不发起调度） | — | 全体角色 |

> 每行均有 R。分派/调度的实际发起由 A `ceo` 独占（经 `oc.sh`），`tech-lead` 只准备任务包、不发起调度。`tech-lead` 不拥有任何最终决策的 A，只做总控执行并向 `ceo` 汇报；`ceo` 不承担专业执行 R，也不得越权代替用户授权。

## 独立审核（按需必触发）

| 触发条件 | 独立审核角色（只审不改） | 必触发与边界 |
| --- | --- | --- |
| 改动底座/宿主代码、`app/**` 通用前端与宿主阅读器/白板、`server/core`、`server/sdk`、`server/api`、`server/database`、`modules/example`、`nuxt.config.ts`、`modules.catalog.ts`、`package.json`（仅 `platform-backend` 写）、`scripts/prepare-optional-modules.mjs`（`.generated` 产物不手改）、根测试配置（`vitest.config.ts`、`playwright.config.ts`、`test/setup/**` 等）或边界守卫/共享测试基线 | `platform-qa` | 必须独立测试/边界守卫审核，不得由实现者自测代替；业务专属测试归 `learning-qa` |
| 改动学习端功能/修复、接口/判分/付费门禁/页面/小程序端核心链路，或学习端业务专属测试（`test/browser/**`、`modules/doc/test/**`、`modules/igclass/test/**`） | `learning-qa` | 必须有独立验收结论（含小程序核心链路发布前验收）；实现者不得自审 |
| 真题转换、题库数据/判分数据变更、转换现状审计范围 | `paper-auditor` | 必须独立审计，只读不改；缺陷交 owner 整改后复审 |
| 教程/课件/章节/海报/PPT 交付或修改 | `courseware-auditor` | 必须按学生视角独立审核（Scroll/Present/Play/主题/步骤/海报/Quiz 等）并留分级证据；作者不得自审 |
| 管理端/学习端交互流程、状态与视觉规范变更 | 对应 UX/UI owner（`platform-ux-designer`/`platform-ui-designer` 或 `learning-ux-designer`/`learning-ui-designer`） | 必须出具设计/走查意见，但设计走查不替代 QA/审计的独立审核 |
| 发布前（Web 端 / 小程序端 / 内容） | 对应独立审核角色 | 独立审核结论必须齐全方可进入 `tech-lead` 汇证与 `ceo` 终验/发布许可 |

- **按需必触发**：满足任一触发条件即必须由 `ceo` 经 `oc.sh` 分派独立审核；不得以「按需角色未常驻/未值班」或「时间紧」为由跳过。确实不适用时，任务单必须写明理由，由 `tech-lead` 初审记录并报 `ceo` 确认，不得由执行者自行豁免。
- **只审不改**：独立审核角色不得修改被审实现或测试来变绿；发现问题交对应 owner 整改，整改后必须复审并补充回归证据。
- **测试修改的独立复核**：QA 如果修改测试本身，必须另起独立只读会话复核（由 `ceo` 通过 `oc.sh` 另行分派），修改者不得自审。
- **证据闭环**：独立审核报告是 `tech-lead` 初审汇证与 `ceo` 终验/发布许可的必需证据；无独立审核结论不得终验通过或签发发布许可。

## 两条铁律

1. **底座平台不知道业务平台存在**：底座代码（`app/**` 通用前端与宿主阅读器/白板扩展、`server/core`、`server/sdk`、`server/utils`、`server/api`、`server/database`、`modules/example`、`modules.catalog.ts`、`nuxt.config.ts`、`scripts/prepare-optional-modules.mjs` 等宿主注册机制）不得 import/引用/特判 `modules/doc`、`modules/igclass`、`modules/igclass-mp` 的页面、组件、路由、表或业务开关。
2. **业务平台不改底座，只提需求**：学习平台只能修改自己模块与专用扩展文件；需要底座新增/修改通用能力时，写《底座改动需求单》交 `tech-lead` 初审，由 `ceo` 最终裁决后交对应 `platform-*` 角色实现。

```text
业务需要底座改动
  → 业务角色写《底座改动需求单》（背景 / 需要的通用能力 / 期望接口或扩展点 / 兼容与验收）
  → tech-lead 初审、拆解、协调并给出排期建议（不拍板）
  → ceo 裁决（接受排给 platform-* / 转业务自实现 / 否决并说明）
  → platform-* 实现并自测 → platform-qa 独立审核（含边界守卫）
  → 业务角色在真实页面验收
  → tech-lead 汇证与初审 → ceo 终验 → 发布许可 → platform-devops 执行发布
```

> 现状距离两条铁律还有历史耦合待清理，见 `PLATFORM_BOUNDARY_CLEANUP.md`；清理前新代码不得扩大耦合。已核实当前 `test/unit/server/core/platformBoundary.test.ts` 的 `LEGACY_ALLOWLIST` 五类计数均为空，新违规直接失败；边界守卫/基线调整归 `platform-qa` 维护，放行须经 `ceo` 裁决。

## 交接主链

```text
用户指令 / 授权（明确范围、禁止项与外部授权边界）
  ↓
ceo（唯一受理与拍板：优先级 / 范围 / 方案 / 跨组边界 / 底座需求单 / 跨平台协调 / 终验 / 发布许可；唯一经 oc.sh 分派；可由 Codex/GPT 或 OpenCode deepseek-flash 担任）
  ↓（技术实现/效果不佳时，经独立 codex exec CLI 叫 technical-director，不打开 Codex 桌面端）
tech-lead（总控执行：拆单、协调、初审、汇证、组织验收；不拍板、不直接分派）
  ├─ 底座平台组：platform-ux-designer / platform-ui-designer → platform-frontend / platform-backend → platform-qa 独立审核
  │    └─ platform-devops：CI 平台运维、发布提审执行与回滚（按发布许可执行）
  ├─ 学习平台组：learning-ux-designer / learning-ui-designer → learning-frontend / learning-backend → learning-qa 独立审核
  │    └─ learning-product-owner：非内容需求、验收标准、Web/小程序运营与复盘
  └─ 教研内容组：course-producer 统筹
       ├─ 学科教学专家（22）给考纲/评分口径裁定建议
       ├─ 先 paper-converter（真题转换）→ 按需 paper-overlay（试卷叠加）→ paper-auditor 独立审核
       └─ 再 tutorial-author（教程编写）→ courseware-auditor 学生视角独立审核
  ↓
tech-lead 初审与汇证（专业证据 + 独立审核结论）
  ↓
ceo 终验 → 发布许可（需用户外部授权时先请示用户）
  ↓
platform-devops 执行 Web 端 / 小程序端发布提审 → learning-product-owner 运营与复盘 → 证据/问题回流CEO
```

## 文件约定

- 每个**角色 MD** 统一：frontmatter（`name` = 角色 ID、`description`）+ 七节 `角色定位 / 负责范围与文件地图 / 输入与产出 / 工作流 / 验收标准 / 交接对象 / 禁止越界的事`，仅CEO在七节后附加 `执行模型与工具路由` 一节（其余 41 个角色共用 README 路由，无需第八节）；文件名 `supreme-decision-maker.md` 等与其 `name`=角色 ID `ceo` 对应（学科专家 `name` 为 `subject-<file>`，路由路径为 `subjects/<file>`）。
- **同文件单 Owner**：同一文件只允许一个 owner 角色修改；跨角色需求由 owner 实现或由 `ceo` 裁决（`tech-lead` 先初审）。禁止多个角色并发写同一文件。完整 RACI 见上表。
- **角色文档归属**：规则由 `ceo` 裁定并终审；规则文档批量修订由其通过 `oc.sh` 分派 `tech-lead` 按单落地。`.agents/agents/README.md` 与 `supreme-decision-maker.md` 由 `ceo` 维护（单列任务授权后修改）；`subjects/README.md` 与 22 份学科专家定义由 `course-producer` 按单维护；其他核心角色定义由对应角色维护，或按 `ceo` 指定的唯一文档 owner 修订。
- **宿主注册/配置与 `package.json` 归 `platform-backend`**：`nuxt.config.ts`、`modules.catalog.ts`、`package.json`（**仅 `platform-backend` 写入**）、`modules/example/**`、`scripts/prepare-optional-modules.mjs` 的注册机制（扫描带 `module.ts` 的模块生成 `.generated/optional-modules.ts`，**`.generated/**` 产物不手改**）及宿主 SDK 运行时入口。`platform-qa` 定义测试脚本语义与验收，`platform-devops` 定义构建/发布/迁移/运维脚本语义与验收，脚本变更需求交 `platform-backend` 写入 `package.json`。`modules/doc/module.ts`、`modules/igclass/module.ts` 模块 manifest 与模块自身 server/迁移/种子归 `learning-backend`（内容数据归教研角色）；`modules/igclass-mp/**` 是独立 uni-app（**无 `module.ts`**），业务实现归 `learning-frontend`、发布提审执行归 `platform-devops`。学习平台需要改宿主注册/配置时提《底座改动需求单》，不得直接改。
- **`app/` 宿主前端与宿主阅读器/白板归 `platform-frontend`**：`app/**` 通用前端及 `app/` 下宿主阅读器/白板扩展层由 `platform-frontend` 维护（`app/app.config.ts` 与 `app/assets/css/main.css` 两个主题文件例外，由 `platform-ui-designer` 维护）；学习端专用页面/组件（`modules/doc/app/**`、`modules/igclass/**` 前端、`modules/igclass-mp/**`）归对应学习端角色，跨界修改提《底座改动需求单》。
- **根测试配置与边界守卫归 `platform-qa`**：`vitest.config.ts`、`playwright.config.ts`、`test/setup/**`、`test/config/**`，以及 `test/unit/server/core/platformBoundary.test.ts`、`moduleDecoupling.test.ts`、`moduleManifest.test.ts` 等边界守卫；底座/宿主的单测、Nuxt 测试与 `test/e2e/api.test.ts` 归 `platform-qa`。`platform-qa` 定义 `test`、`test:browser`、`test:coverage` 等测试脚本语义与验收，`package.json` 实际修改由 `platform-backend` 落地；学习端 QA 需要调整根配置/入口时向 `platform-qa` 提需求，不直接改。
- **业务专属测试归 `learning-qa`**：`test/browser/**`、`modules/doc/test/**`、`modules/igclass/test/**`、学习端 E2E/回归夹具；小程序端核心链路验收也归 `learning-qa`，不修改业务代码或底座测试配置。
- **CI 平台运维归 `platform-devops`**：`.github/workflows/ci.yml`、发布/回滚/备份/监控/环境脚本与 `ops/**` 由 `platform-devops` 维护；`platform-devops` 定义构建/发布/迁移/运维脚本语义与验收，`package.json` 实际修改由 `platform-backend` 落地；`platform-qa` / `learning-qa` 提出测试步骤、环境、种子与诊断日志需求并验收流水线语义，`platform-devops` 不修改测试用例/根测试配置。`tech-lead` 不直接改 workflow，只做初审/协调。
- **教研专属文件**：`modules/igclass/pages/paper-check/**` 与 `modules/igclass/public/paper-check/**` 归 `paper-overlay`；**教研内容角色（`paper-converter`、`paper-auditor`、`tutorial-author`、`courseware-auditor`、学科专家等）不直接修改代码/测试**，唯一例外是 `paper-overlay` 仅维护其专属 paper-check 查看器；题库/判分数据转换产物按教研角色 owner 归属，开发角色不得绕过内容流程改题库。
- **独立审核触发范围**：`app/**`（含宿主阅读器/白板扩展）与底座/宿主改动由 `platform-qa` 独立审核；学习端模块/业务专属测试由 `learning-qa` 审核；`modules/igclass-mp/**` 核心链路发布前由 `learning-qa` 验收。
- 底座/学习平台边界已按 `PLATFORM_BOUNDARY_CLEANUP.md` 完成 Phase 1/2 清理：`platformBoundary.test.ts` 白名单已清零，新代码必须继续通过边界守卫（业务只经 `server/sdk` 与前端扩展点接入）。
- **执行模型/工具路由**：所有跨角色调用必须符合[执行模型与工具路由](#执行模型与工具路由)；只有 `ceo` 可经 `oc.sh` 分派，`tech-lead` 只负责总控与初审汇证；完整安全脚本与唯一允许列表见 `supreme-decision-maker.md` 的「执行模型与工具路由」一节，失败不降级 Codex 执行。
- 实际执行前先读仓库根 `AGENTS.md` 与 `docs/development/` 最新约定，并以真实文件路径/脚本/测试输出为准。
