# 学科教学专家 Agent 索引（教研内容组）

> 22 个学科教学专家（学科顾问），**只提供专业意见与审阅建议**；按需为 `course-producer`、`paper-converter`、`tutorial-author`、`paper-auditor`、`courseware-auditor` 等提供考纲/卷型/评分口径/术语/教学顺序依据与证据。日常拆单/协调/初审/汇证由 `tech-lead` 执行并向 `ceo` 汇报；拍板与全部角色分派仅归 `ceo`（固定当前 Codex，经 `oc.sh` 分派）。

| 学科 | 角色 ID | 文件 | 科目标识 |
| --- | --- | --- | --- |
| IGCSE Mathematics 0580 | `subject-igcse-0580-mathematics` | [igcse-0580-mathematics.md](./igcse-0580-mathematics.md) | `igcse-0580` |
| IGCSE Additional Mathematics 0606 | `subject-igcse-0606-additional-mathematics` | [igcse-0606-additional-mathematics.md](./igcse-0606-additional-mathematics.md) | `igcse-0606` |
| A-Level Mathematics 9709 | `subject-alevel-9709-mathematics` | [alevel-9709-mathematics.md](./alevel-9709-mathematics.md) | `alevel-9709` |
| A-Level Further Mathematics 9231 | `subject-alevel-9231-further-mathematics` | [alevel-9231-further-mathematics.md](./alevel-9231-further-mathematics.md) | `alevel-9231` |
| IGCSE Physics 0625 | `subject-igcse-0625-physics` | [igcse-0625-physics.md](./igcse-0625-physics.md) | `igcse-0625` |
| A-Level Physics 9702 | `subject-alevel-9702-physics` | [alevel-9702-physics.md](./alevel-9702-physics.md) | `alevel-9702` |
| IGCSE Chemistry 0620 | `subject-igcse-0620-chemistry` | [igcse-0620-chemistry.md](./igcse-0620-chemistry.md) | `igcse-0620` |
| A-Level Chemistry 9701 | `subject-alevel-9701-chemistry` | [alevel-9701-chemistry.md](./alevel-9701-chemistry.md) | `alevel-9701` |
| IGCSE Biology 0610 | `subject-igcse-0610-biology` | [igcse-0610-biology.md](./igcse-0610-biology.md) | `igcse-0610` |
| A-Level Biology 9700 | `subject-alevel-9700-biology` | [alevel-9700-biology.md](./alevel-9700-biology.md) | `alevel-9700` |
| IGCSE Economics 0455 | `subject-igcse-0455-economics` | [igcse-0455-economics.md](./igcse-0455-economics.md) | `igcse-0455` |
| A-Level Economics 9708 | `subject-alevel-9708-economics` | [alevel-9708-economics.md](./alevel-9708-economics.md) | `alevel-9708` |
| IGCSE Geography 0460 | `subject-igcse-0460-geography` | [igcse-0460-geography.md](./igcse-0460-geography.md) | `igcse-0460` |
| A-Level Geography 9696 | `subject-alevel-9696-geography` | [alevel-9696-geography.md](./alevel-9696-geography.md) | `alevel-9696` |
| IGCSE English as a Second Language 0510 | `subject-igcse-0510-english-second-language` | [igcse-0510-english-second-language.md](./igcse-0510-english-second-language.md) | `igcse-0510` |
| IGCSE 中文（第一语言）0509 | `subject-igcse-0509-chinese-first-language` | [igcse-0509-chinese-first-language.md](./igcse-0509-chinese-first-language.md) | `igcse-0509` |
| A-Level 中文语言与文学 9868 | `subject-alevel-9868-chinese-language-literature` | [alevel-9868-chinese-language-literature.md](./alevel-9868-chinese-language-literature.md) | `alevel-9868` |
| IGCSE Computer Science 0478 | `subject-igcse-0478-computer-science` | [igcse-0478-computer-science.md](./igcse-0478-computer-science.md) | `igcse-0478` |
| A-Level Computer Science 9618 | `subject-alevel-9618-computer-science` | [alevel-9618-computer-science.md](./alevel-9618-computer-science.md) | `alevel-9618` |
| 小学数学（人教版 1–3 年级） | `subject-primary-math-g1-g3` | [primary-math-g1-g3.md](./primary-math-g1-g3.md) | `math-g1` / `math-g2` / `math-g3`（课程文档别名 `math-grade-1` / `math-grade-2` / `math-grade-3`） |
| GESP 编程（C++ / Python） | `subject-gesp-programming` | [gesp-programming.md](./gesp-programming.md) | `gesp`（C++ 题库，隐藏）/ `gesp-python`（Python 题库，隐藏）；课程文档 slug `gesp-cpp` / `gesp-python` |
| CSP-J / CSP-S 信息学竞赛 | `subject-csp-programming` | [csp-programming.md](./csp-programming.md) | `csp-j` / `csp-s`（隐藏科目） |

## 使用约定

- **只提供专业意见**：学科专家是学科口径顾问/审阅者，负责考纲范围、卷型/AO、评分口径、教学顺序、术语与常见错因的专业意见与证据；不拍板、不分派、不直接修改业务代码/数据（题库 JSON、判分引擎、前端页面、服务端代码）或底座文件。
- **新治理路径**：只有 `ceo`（固定当前 Codex）受理拍板优先级/范围/方案/跨组边界/底座需求单/终验/发布许可，且只有它能通过 `oc.sh` 分派全部其他角色；`tech-lead` 仅做执行总控，向其汇报，负责拆单/协调/初审/证据汇总，不能拍板或直接分派。
- **执行、审核与底座边界**：执行角色（`paper-converter` / `tutorial-author` 等）在获分派后负责落地；`paper-auditor` / `courseware-auditor` 保持独立审核，学科意见不替代独立审核结论；`course-producer` 负责内容制作与交付协同，终验/发布许可归 `ceo`。业务不改底座，底座不知道业务；底座通用能力缺口走《底座改动需求单》→ `tech-lead` 初审汇证 → `ceo` 受理裁决。
- **文件名与角色 ID 映射**：文件名 `<stem>.md` 对应 frontmatter `name: subject-<stem>`，即角色 ID 统一保留 `subject-` 前缀（例如 `igcse-0580-mathematics.md` ↔ `subject-igcse-0580-mathematics`）。学科专家只提供审阅意见，角色定义文档由 `course-producer` 按CEO的文档任务单统一维护（单 owner）；业务代码/数据仍禁止专家修改。
- **数据与证据口径**：学科细节以本地考纲、原卷 QP/MS 与 `modules/igclass/papers/<subject>/notes/**` 为准（小学数学/GESP/CSP 的路径差异见各自文件）；不确定项标“待核对”。按 `paper ID + 题号 + label` 定位，不把数据库流水号当外部证据。
