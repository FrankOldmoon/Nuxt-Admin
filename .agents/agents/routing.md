---
description: 能力路由表（方案 B）。把「症状/问题」映射到应承接的角色，供任意角色按需定向求助，不必再经 Codex 中转。遇到表里查不到、涉及优先级/范围/越界/授权的，升级到 ceo。
---

# 能力路由表（routing）

> 用法：遇到问题先在「症状 → 角色」表里查，查到就直接派单（工具见文末「怎么发起呼叫」）。
> 只有在「表里没有」「涉及优先级/范围/底座改动/越界/需要用户授权」时才升级 `ceo`。
> 本表由所有角色「交接对象」合并而成，是全项目唯一的路由口径；新角色或新场景请补到这里，不要散落到各角色文档里。

## 一、开发与环境类

| 症状 / 问题 | 承接角色 | 说明 |
| --- | --- | --- |
| 开发服务器挂了 / `:3000` 不通 / `/api/health` 不 ok | `platform-devops` | 重启、看日志；改代码转 `platform-backend`/`learning-backend` |
| CI 流水线失败 / 发布、回滚、环境、备份、监控、密钥基线 | `platform-devops` | 发布提审需 `ceo` 发布许可 |
| 底座前端页面 / 组件 / 登录 / CRUD / 通用组件 / 宿主阅读器扩展层缺陷 | `platform-frontend` | |
| 底座后端 API / 权限 / CRUD / SDK / 模块目录 / 宿主配置 / 支付 / 文件 / 实时 / LLM 网关缺陷 | `platform-backend` | `package.json`、`nuxt.config.ts` 唯一写入方 |
| 学习端页面 / 组件 / 交互 / 小程序端（`modules/igclass-mp/**`）缺陷 | `learning-frontend` | |
| 学习端接口 / 判分 / 学习数据 / 付费门禁 / 模块 manifest 缺陷 | `learning-backend` | |
| 根测试配置 / 底座测试 / 边界守卫（`platformBoundary.test.ts` 等） | `platform-qa` | 独立审核；改测试本身需独立复核 |
| 学习端业务专属测试 / 浏览器 E2E / 小程序核心链路验收 | `learning-qa` | 独立审核 |
| 数据库迁移 / 种子 / 模块表结构问题 | `platform-backend`（宿主 schema）/ `learning-backend`（业务迁移） | |

## 二、设计类

| 症状 / 问题 | 承接角色 | 说明 |
| --- | --- | --- |
| 管理端 / 底座交互流程、信息架构、状态、可访问性 | `platform-ux-designer` | |
| 管理端视觉 / 主题 token / 设计系统 / 组件视觉规格 | `platform-ui-designer` | `app/app.config.ts`、`main.css` 由它维护 |
| 学习端交互闭环 / 移动端体验 / 可访问性 | `learning-ux-designer` | |
| 学习端视觉 / 课件 / 海报风格 | `learning-ui-designer` | |

## 三、教研内容类

| 症状 / 问题 | 承接角色 | 说明 |
| --- | --- | --- |
| 真题 PDF→JSON 转换、图表 / 判分规则修复 | `paper-converter` | |
| 题库转换现状盘点、独立审核与回归报告（只审不改） | `paper-auditor` | |
| QP SVG 页 / 答案叠加 / paper-check 查看器 | `paper-overlay` | |
| 章节教程 / 分页课件 / Learning goals / SVG 海报 | `tutorial-author` | |
| 章节 / 课件学生视角审核（只审不改，分级证据） | `courseware-auditor` | |
| 课程范围 / 验收 / 发布签核 / 课程制作统筹 | `course-producer` | 不替代独立审核 |
| 考纲 / 评分口径 / 教学顺序 / 术语裁定 | `.agents/agents/subjects/` 对应学科专家 | 只出建议，不改代码 |

## 四、技术效果不佳时的深度攻关

| 症状 / 问题 | 承接角色 | 说明 |
| --- | --- | --- |
| 技术实现/效果不佳（反复修不好、根因不明、判分/渲染/性能缺陷难定位、方案有根本问题） | `technical-director`（**固定独立 Codex CLI `codex exec`，不打开桌面端**） | 仅 `ceo` 认定后指派；走独立 Codex CLI `codex exec` 并带 `-c 'model_provider="deepseek"' -c 'model="deepseek-v4-flash"'`（详见 supreme-decision-maker.md「技术总监通道」），**不走 `oc.sh`、不在 `routing-pairs.txt` 白名单**；只诊断/给方案/改任务单允许路径，不拍板、不代替日常 owner、不代替独立审核 |

## 五、需要升级（不要自己找人硬做）

| 情况 | 去向 |
| --- | --- |
| 优先级 / 范围 / 方案取舍 / 跨组边界 / 资源冲突 | `tech-lead` 初审汇证 → `ceo` 拍板 |
| 需要底座通用能力（《底座改动需求单》） | `tech-lead` 初审 → `ceo` 拍板 → `platform-*` |
| 终验 / 发布许可 / 用户授权（生产发布、账号、删数据、密钥、费用、合规） | `ceo`（用户授权必须由用户本人给出） |
| 路由表查不到 / 觉得「该找谁」有争议 | `ceo` |

## 六、怎么发起一次呼叫

```bash
# 例：learning-qa 发现 dev 服务挂了，直接找 platform-devops
bash .agents/agents/dispatch-b.sh \
  --from learning-qa --to platform-devops \
  --task tmp/task-dev-restart.md
```

- `dispatch-b.sh` 会校验「发起角色 → 承接角色」是否在 `routing-pairs.txt` 的授权关系里（查不到会拒绝，并提示升级 `ceo`）。
- 任务单里必须写：目标、允许路径、验收、禁止项、证据格式、原始 sessionID（用于回执追加）。
- 每次呼叫都会在 `.agents/agents/mailbox/INBOX.md` 留一行记录（谁、找谁、为什么、结果），Codex 随时可审计全局。

## 七、边界（什么没变）

1. **不能代替用户授权**：生产发布、删数据、密钥、费用、合规 —— 一律 `ceo` 请示用户。
2. **独立审核角色只审不改**：`paper-auditor` / `courseware-auditor` / `platform-qa` / `learning-qa` 的结论不能被被审者推翻，作者不得自审。
3. **同文件单 Owner**：跨角色的文件改动必须由该文件 owner 执行。
4. **两条铁律不变**：业务不改底座，底座不知道业务；需要底座能力走《底座改动需求单》。
5. **被呼叫方不得再擅自转派**（最多一跳）：@提及另一个角色，由 Codex 或 `tech-lead` 统一受理。呼叫链上限 2 跳，超限自动升级。
