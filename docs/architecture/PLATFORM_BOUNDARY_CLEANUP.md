# 底座平台 / 学习平台边界清理清单

> 目标：让 `.agents/agents/README.md` 的两条铁律在**代码层真正成立**，并加上自动化守卫防止回退。
>
> - 底座平台不知道业务平台存在：底座代码不得 import、路径引用或业务特判 `modules/doc`、`modules/igclass`、`modules/igclass-mp`。
> - 业务平台不改底座：学习平台只能通过 `~~/server/sdk` 与底座扩展点接入；需要底座能力时提交《底座改动需求单》。
>
> 本文只列**现状证据 + 清理方案 + 验收**，不修改代码。

## 1. 现状判定

当前是「规则已定、代码尚未完全达标」：底座核心已通过 `test/unit/server/core/moduleDecoupling.test.ts`（Core 不 import 业务模块、业务模块不 import `server/core/**` 与 `server/database`），但仍存在**三类历史耦合**：

- A. 底座 / 宿主配置里出现业务模块专属逻辑；
- B. 业务模块之间直接 import，或绕过 `server/sdk` 直接 import 宿主 `server/utils/**`；
- C. 底座 `app/**` 通用组件/全局入口里出现 doc/igclass 业务节点、接口与文案。

## 2. 耦合清单与归属

| 编号 | 优先级 | 位置（证据） | 违反的边界 | 目标状态 | Owner（协作） |
| --- | --- | --- | --- | --- | --- |
| B-01 | P1 | `modules/igclass/index.ts`：向 `nuxt.options.appConfig.ui` 注入全局 button/card/badge 主题，并 push 全局 mathlive/igclass CSS | 业务模块改底座全局外观 | 底座主题默认值归 `app/app.config.ts` / `app/assets/css/main.css`（`platform-ui-designer`）；学习端样式/主题在模块 scoped 或可配置覆盖层，不反向写宿主全局主题 | `learning-ui-designer`（`platform-ui-designer`、`platform-frontend`） |
| B-02 | P1 | `nuxt.config.ts`：`ENABLED_MODULE_IDS.has('sms')` 的 ignore/typecheck exclude/`scheduledTasks` 整段（约 L91–134）；`routeRules` 写死 `/igclass/**`、`/paper/**` COOP/COEP（约 L172–190） | 宿主配置写死业务模块规则 | 宿主 `nuxt.config.ts` 只保留通用配置与模块 catalog/层加载逻辑；短信任务归 SMS 模块自身配置；igclass 路由响应头由 igclass 模块 `nuxt.config.ts`/hook 注册 | `platform-backend`（`learning-backend` 提需求单） |
| B-03 | P1 | `modules/igclass/server/plugins/migrate.ts:26` 直接 `import { convertDocSectionsToBlocks } from '../../../doc/server/utils/blockMigration'` | 业务模块跨模块直接依赖 | 通过宿主扩展点/共享契约服务编排；igclass 不直接 import doc 内部实现（必要时把迁移触发做成宿主中立的 `registerDocMigrationHook` 或在发布脚本中显式编排） | `learning-backend`（`tech-lead` 裁决契约） |
| B-04 | P1 | `modules/igclass/server/plugins/commerce.ts:25` 直接 `import { registerDocAccessResolver } from '../../../doc/server/utils/docAccess'` | 业务模块跨模块直接依赖 | `registerDocAccessResolver` 之类的扩展注册由 `server/sdk` 暴露；igclass 通过 SDK 注册门禁，不 import doc 内部文件 | `learning-backend`（`platform-backend`、`tech-lead`） |
| B-05 | P1 | 业务模块绕过 SDK 直接引宿主内部：`modules/igclass/server/utils/aiGrader.ts:2` → `~~/server/utils/llm`；`server/utils/pdfExport.ts:11` → `~~/server/utils/htmlMath`；`server/api/igclass/admin/*.ts` → `~~/server/utils/auth`（`requireAdmin`）；doc 接口 `~~/server/utils/htmlMath`；`modules/igclass/index.ts:15` → `../../server/utils/files/watermark`；`modules/doc/app/components/doc/DocSearchModal.vue:17` → `../../../server/utils/docSearch` | 业务模块未只走 `~~/server/sdk` | 已导出能力（如 `runLlmChatSync`）改从 `~~/server/sdk` 引入；`htmlMath`、`requireAdmin`、`docSearch`、`watermark` 等缺失能力补 SDK 导出后再引用；不得直接引 `server/utils/**` | `learning-backend`（`platform-backend`） |
| C-01 | P1 | `app/components/base/ueditor/extensions/nodes/doc-nodes.js`：底座富文本扩展硬编码 `igcseQuestion`、`igcseQuiz`、`igclassSlide`、`igclassWidget`、`igclassWorkedExample`、`igclassSyllabus`、`igclassSummary` 等领域节点；`render/useNodeDispatcher.ts` 引 `useKeyTerms` 与 `KEY_TERMS_*`；`html-block-node-view.vue`、`doc-node-view.vue` 用 `igclass.editor.*` 文案 | 底座基础渲染器知道业务节点与阅读器语义 | 底座只保留通用节点 + 扩展注册表（`registerUeditorNodeRenderer` / `registerDocNodeView`）；业务节点定义与 i18n 迁到 `modules/igclass` 并提供注册初始化；关键术语改为通用扩展接口或业务插件注入 | `platform-frontend`（`learning-frontend`） |
| C-02 | P2 | `app/components/app/userMenu.vue:53` 写死 `igclass.paperCheck.checkEntry` → `/paper-check`；`app/pages/dashboard/report.vue` 直接调用 `/api/igclass/admin/report*` 并写 IGClass 标题；`app/components/app/footer.vue` 写死 IgClass 品牌文案；`app/components/chat/WhiteboardPanel.vue`、`app/composables/useRealtimeVoice.ts` 直接 `$fetch('/api/igclass/whiteboard-*')`；`app/components/AppDocPlayHud.vue` 用 `igclass.toc.*` 文案；`app/app.vue` 注释/逻辑提及 igclass 页面 | 底座入口/页脚/报表页/聊天面板/语音调用业务 API 与文案 | 底座只提供注册/扩展点与通用 API 抽象；`/paper-check` 入口与报表页由模块注册/路由注入；品牌文案由站点配置或模块覆盖；白板收藏/学习结果同步通过宿主事件或 SDK 回调；业务 i18n 放模块语言包 | `platform-frontend`（`learning-frontend`、`platform-ui`/`learning-ui` 验收文案） |
| C-03 | P2 | `app/composables/{useReaderActions,useReaderHeadingCompletion,useReaderProgress,useDocPlay,useDocUi,useVideoAvatarPortal}.ts`、`app/components/base/keyTerm*.vue`、`app/utils/keyTerms.ts`、`app/types/whiteboard.ts`（`kind: 'doc' \| 'igclass'`）、`app/utils/tocFollow.ts`（`.igclass-toc-sticky`）等阅读器/学习专用文件仍在 `app/` 根路径 | 归属模糊：规则上底座可复用，实际只服务学习平台 | 二选一并写死归属：① 迁入 `modules/doc`/`modules/igclass` 业务层与扩展适配层；② 若保留在 `app/`，在 README/测试白名单中明确标为**宿主阅读器扩展层**，且不得被其它底座页面依赖。推荐长期迁到模块侧或独立扩展包 | `tech-lead` 裁决，`platform-frontend` / `learning-frontend` 执行 |
| C-04 | P2 | 现有边界测试覆盖不足：`test/unit/server/core/moduleDecoupling.test.ts` 只检查 10 个 Core 文件不引业务 + 业务不引 `server/core`/`server/database`，未覆盖业务互引、`~~/server/utils/**` 绕过、`app/` 底座引用业务 | 缺自动化守卫，耦合容易回流 | 新增/扩展边界守卫（见 §3），按白名单棘轮收敛 | `platform-qa`（`learning-qa`、`platform-devops` 接入 CI） |

> 说明：`modules/igclass/public/**`、igclass 自有的组件/pages/server/plugins 注册属于业务模块正常边界，只要通过宿主 SDK/扩展点接入即可；`modules.catalog.ts` 是模块清单唯一入口，允许 import 各模块 manifest。

## 3. 边界守卫（已落地 Phase 1 校验 + 白名单基线）

已新增 `test/unit/server/core/platformBoundary.test.ts`，以**白名单棘轮**方式上线：当前遗留项在 `LEGACY_ALLOWLIST` 中按「文件 → 命中次数」登记（测试带注释说明 Rule 1–5）；断言“不允许新增违规、不允许命中次数上升、遗留文件清理后必须降低/移除基线”。

**当前基线（Phase 2 完成后）**：规则 1/2/3/4/5 全部为空——底座前端已无任何业务字面量/API/文案引用。规则 2 的相对路径判定已修正为「按导入文件解析后是否落到宿主 `server/utils|core|database`」，因此 `modules/doc/app/components/doc/DocSearchModal.vue` 引模块自有 `modules/doc/server/utils/docSearch` 不再误报。

运行命令：
```sh
pnpm vitest run test/unit/server/core/platformBoundary.test.ts test/unit/server/core/moduleDecoupling.test.ts
```

规则实现：

1. **底座服务端**：`server/core/**`、`server/sdk/**`、`server/database/**`、`server/utils/**` 不得 import/path 引用 `modules/(doc|igclass|igclass-mp)`（`modules.catalog.ts` 例外）。
2. **业务模块 → 宿主**：扫描 `modules/{doc,igclass}/**/*.{ts,vue}`，禁止 `from '~~/server/utils/**'`、`~~/server/core/**`、`../../server/database`（迁移到 `~~/server/sdk` 的白名单逐项收敛）。
3. **业务 ↔ 业务**：禁止 `modules/doc` 与 `modules/igclass` 互相相对 import 或 `~~/modules/**` 引用；`B-03`/`B-04` 清理前临时进白名单。
4. **底座前端**：扫描底座自有路径 `app/pages/**`、`app/components/{app,auth,dashboard,base,chat}/**`、`app/composables/**`、`app/layouts/**`、`app/middleware/**`、`app/plugins/**`、`app/utils/**`，禁止出现 `modules/doc`、`modules/igclass`、`igclass`/`igcseQuestion`/`igcseQuiz` 等业务字面量（i18n key 与 API 路径同样命中）。底座通过宿主扩展点接入业务能力（见 §7），当前零命中。
5. **构建配置**：`nuxt.config.ts` 允许通用 `ENABLED_MODULES` catalog 机制与 `BLOG_ENABLED` 等宿主开关；不得出现具体模块 ID（`sms`/`igclass`/`doc` 等）分支。
6. **文档与脚本**：修复完成后同步降低/移除 `LEGACY_ALLOWLIST` 对应条目并更新本文件；测试文件位于 `test/unit/server/core/`，随 `pnpm test` 自动执行（CI `validate` job 已覆盖 `test/unit/server`），无需单独修改流水线。

建议校验命令（清理完成后的目标）：
```sh
pnpm vitest run test/unit/server/core/platformBoundary.test.ts test/unit/server/core/moduleDecoupling.test.ts
rg -n 'modules/(doc|igclass)|/api/igclass' app/pages app/components/{app,auth,dashboard,base} app/composables app/layouts app/middleware app/plugins app/utils
rg -n "ENABLED_MODULE_IDS\.has\('(sms|doc|igclass)'\)|/igclass/\*\*|/paper/\*\*" nuxt.config.ts
```

## 4. 分阶段清理计划

| 阶段 | 内容 | 验收 |
| --- | --- | --- |
| Phase 1（P1，先止血） | **已完成**：边界守卫 `platformBoundary.test.ts` + 白名单棘轮；B-01 主题默认值迁入 `app/app.config.ts`（`modules/igclass/index.ts` 只注册自己的 routeRules，不再改宿主 `appConfig.ui`）；B-02 `nuxt.config.ts` 删除 SMS `ignore`/`typescript.tsConfig.exclude`/`scheduledTasks` 与 `/igclass/**`、`/paper/**` routeRules，路由响应头由 `modules/igclass/index.ts` 注册；B-03 迁移改宿主中立 `registerContentMigrationHook`/`runContentMigrationHooks`（`server/utils/contentMigrationHooks.ts`，SDK 导出），`modules/doc/server/plugins/doc.ts` 注册 `doc:blocks` hook，`modules/igclass/server/plugins/migrate.ts` 只调用 hook；B-04 `registerDocAccessResolver` 迁至 `server/utils/docAccess.ts` 经 SDK 导出；B-05 业务模块全部改从 `~~/server/sdk` 引 `requireAdmin`/`runLlmChatSync`/`renderHtmlBlockMath*`/`applyWatermark`/`pool` 等（新增 `server/sdk/watermark.ts` 子路径）| 守卫规则 1/2/3/5 零违规通过；`moduleDecoupling` 通过；`physics2026-grading` 等业务单测通过；`pnpm test`、浏览器 E2E 回归通过 |
| Phase 2（P2，前端分层） | **已完成**：C-01 业务富文本节点迁入 `modules/igclass/editor/docNodes.js` 经 `registerUeditorExtensions` 注入，底座只保留 htmlBlock/mathInline/mathBlock，ueditor 标题/按钮文案改为 `ueditor.node.*` 宿主 i18n；C-02 `/dashboard/report` 页迁入 `modules/igclass/pages/dashboard/report.vue` 并由模块注册路由，用户菜单入口经 `registerAppMenuItem`（`useAppMenuExtensions.ts`），白板收藏/学习事件经 `registerWhiteboardFavoritesProvider`/`registerWhiteboardEventSink`（`useWhiteboardExtensions.ts`），footer 品牌读取 `site.title*` 配置，阅读完成判定经 `registerReaderContentNode`（`useReaderContentExtensions.ts`）+ `data-reader-block-embed`；C-03 保留在 `app/` 的阅读器/白板文件明确为**宿主阅读器扩展层**（见 §7） | 规则 4 白名单清零、底座路径 `rg` 无业务命中；阅读器/题目/课件/白板/用户菜单浏览器回归通过 |
| Phase 3（收口） | **已完成（守卫层面）**：`LEGACY_ALLOWLIST` 五条规则全部清零；`README.md` 补充宿主扩展点与阅读器扩展层归属，本文件 §7 记录清理明细 | `platformBoundary` 零白名单通过；CI `validate` + `browser-e2e` 全绿 |

## 5. 风险与注意事项

- **主题迁移**（B-01）会影响全站按钮/卡片/徽章外观：先由 `platform-ui-designer` 在 `app/app.config.ts` 固化当前默认外观，再删除 igclass 注入，配合浏览器截图对比。
- **跨模块 import 改扩展点**（B-03/B-04）会触及模块启动顺序（doc 表/门禁注册早于 igclass 使用）：保留 `waitForDocTables`/启动顺序重试或显式依赖声明，避免启动竞态。
- **业务节点迁出 `ueditor`**（C-01）会影响已注册的 `docReader` 插件和编辑器 NodeView：一次性迁移并同时回归 `/doc/*` 编辑/渲染与 `igcseQuestion`/`igclassSlide` 页面。
- **历史代码不动不等于合理**：清理前，新代码不得扩大上述耦合；确需临时新增，必须在 `LEGACY_ALLOWLIST` 说明原因并登记到本清单，由 `tech-lead` 排期移除。

## 6. Phase 1 清理落地记录

| 项 | 状态 | 落地方式 | 回归点 |
| --- | --- | --- | --- |
| B-01 | ✅ 已清理 | igclass 注入的 button/card/badge 主题默认值原样迁入 `app/app.config.ts`；删除 `modules/igclass/index.ts` 对 `nuxt.options.appConfig.ui` 的写入；模块自己的 `routeRules`（`/igclass/**`、`/paper/**` COOP/COEP）改由模块 `index.ts` 注册 | 全站外观对比（按钮/卡片/徽章）；0580 试卷页 COOP/COEP 头 |
| B-02 | ✅ 已清理 | `nuxt.config.ts` 删除 SMS 相关 `nitro.ignore`、`typescript.tsConfig.exclude`、`scheduledTasks`，删除 `/igclass/**`、`/paper/**` routeRules，仅保留通用配置 | `pnpm typecheck`；SMS 模块自身需自带任务/排除配置（本检出未启用） |
| B-03 | ✅ 已清理 | 新增 `server/utils/contentMigrationHooks.ts` 并经 SDK 导出；`doc` 模块启动时注册 `doc:blocks` 迁移 hook；`igclass` 启动插件只执行 `runContentMigrationHooks()` | doc 启动日志与迁移统计；`igclass` 启动无 doc 内部依赖 |
| B-04 | ✅ 已清理 | `registerDocAccessResolver`/`resolveDocAccess` 等迁到宿主中立 `server/utils/docAccess.ts` 经 SDK 导出；`modules/igclass/server/plugins/commerce.ts` 从 `~~/server/sdk` 导入；doc 侧 `modules/doc/server/utils/docAccess.ts` 改为重导出 | 付费锁章浏览器用例（`doc-reader`）通过 |
| B-05 | ✅ 已清理 | 宿主能力补 SDK 导出（`requireAdmin`、`runLlmChatSync`、`renderHtmlBlockMath*`、`applyWatermark` 子路径 `server/sdk/watermark`、`pool` 等），9 个 admin API、`aiGrader`、`pdfExport`、`blocks/[id]`、`doc/[docId]/[sectionId]`、`modules/igclass/index.ts` 全部切换 | 边界守卫规则 2 零违规；`physics2026-grading` 单测（sdk mock）通过 |
| C-01 | ✅ 已清理 | 蓝图节点迁入 `modules/igclass/editor/docNodes.js`（igcseQuestion/igcseQuiz/igcseBlock/igclassSlide/igclassWidget/igclassWorkedExample/igclassSyllabus/igclassSummary）；宿主 `doc-nodes.js` 只留 HtmlBlock/MathInline/MathBlock；`extensions/registry.ts` 提供 `registerUeditorExtensions`/`getRegisteredUeditorExtensions`，`useUeditorIndex` 动态解析；`doc-node-view.vue`/`html-block-node-view.vue` 改用宿主 `ueditor.node.*` 文案 | 守卫规则 4；编辑器扩展注册单测/typecheck |
| C-02 | ✅ 已清理 | report 页迁入 `modules/igclass/pages/dashboard/report.vue`（模块 `pages:extend` 注册 `/dashboard/report`）；userMenu 的 paper-check 入口改 `registerAppMenuItem`；WhiteboardPanel 收藏改 provider；useRealtimeVoice 事件改 sink；footer 品牌读 `site.title*` 配置 | 浏览器用例（report 路由 + 菜单入口、阅读器内嵌题/白板相关链路）通过 |
| C-03 | ✅ 归属已明确 | 阅读器/白板通用文件保留 `app/`，定位为宿主阅读器扩展层（见 §7），禁止引用业务 token；业务语义通过扩展注册表注入 | 规则 4 零命中；引用说明见 §7 |
| C-04 | ✅ 已落地 | `platformBoundary.test.ts` 5 条规则 + 白名单棘轮，进入 `pnpm test` / CI `validate` | 见 §3 |


## 7. Phase 2 清理落地记录

### 7.1 宿主前端扩展点（底座只提供注册表，不知道业务模块存在）

| 扩展点 | 文件 | 业务侧注册位置 |
| --- | --- | --- |
| Tiptap 业务节点 schema | `app/components/base/ueditor/extensions/registry.ts` | `modules/igclass/plugins/docReader.ts` → `modules/igclass/editor/docNodes.js` |
| 用户菜单条目 | `app/composables/useAppMenuExtensions.ts` | `docReader.ts` 注册 `igclass-paper-check`（adminOnly） |
| 白板收藏 provider / 学习事件 sink | `app/composables/useWhiteboardExtensions.ts` | `docReader.ts` 注册 `/api/igclass/whiteboard-favorites` 与 `/api/igclass/whiteboard-event` |
| 阅读器内容节点（折叠 wrapper / 题目 code 提取） | `app/composables/useReaderContentExtensions.ts` | `docReader.ts` 注册 `igcseBlock` / `igcseQuestion` / `igcseQuiz` |
| 使用报告页 | 无扩展点（整页归属业务模块） | `modules/igclass/pages/dashboard/report.vue`，模块 `pages:extend` 注册 `/dashboard/report` |
| 站点品牌 | 配置驱动（`site.title*`） | `app/components/app/footer.vue` 与 header/app.vue 同一回退链 |

### 7.2 C-03：宿主阅读器 / 白板扩展层归属（方案 ②）

以下文件保留在 `app/`，统一视为**宿主阅读器扩展层**（可复用的阅读器/白板能力，不属于任何具体业务模块）：

- 阅读器 composables：`app/composables/useReaderActions.ts`、`useReaderHeadingCompletion.ts`、`useReaderProgress.ts`、`useDocPlay.ts`、`useDocUi.ts`、`useVideoAvatarPortal.ts`
- 术语高亮：`app/components/base/keyTerm*.vue`、`app/utils/keyTerms.ts`
- 目录/白板通用：`app/utils/tocFollow.ts`、`app/types/whiteboard.ts`、`app/components/chat/WhiteboardPanel.vue`、`app/composables/useRealtimeVoice.ts`

约束：这些文件不得出现具体业务模块名、业务 i18n key 或业务 API 路径（规则 4 守卫）；业务差异只能通过 §7.1 的宿主扩展点或服务端 SDK 扩展注册注入。若未来有第二个消费方接入，再整体迁移到独立扩展包。

### 7.3 其他底座去业务化

- `server/core/whiteboard.ts`：`WhiteboardSourceKind` 由 `'doc' | 'igclass'` 改为 `string`（业务模块自行校验合法 kind；`modules/igclass/server/utils/whiteboardFavorites.ts` 保留自己的白名单）。
- `app/types/whiteboard.ts`：`WhiteboardSource.kind` 改为 `string`，前端面板不再枚举业务来源。
- 新增单测 `test/unit/app/extensionPoints.test.ts` 覆盖菜单/白板/阅读器扩展注册表；浏览器用例新增 `/dashboard/report` 与 `Paper check` 菜单入口回归。
