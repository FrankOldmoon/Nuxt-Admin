# 证据与恢复

所有路径从仓库根解析。报告目录 reports/course-production/0580/ 可随时再生。留存 evidence 及其引用的去标识附件，避免把唯一证据存于系统临时目录。仅在有授权的环境中运行专项测试。

## 输入和输出

- course.json 定义范围。version 为配置格式版本。更改评分提供方、模型版本、提示、未被脚本跟踪的控件或环境时更新 assessmentRevision。priorEvidence 只能填已有审核脚本输出。缺失时历史覆盖数按零计，绝不填当前通过。
- papers.json 对 QP、MS、overlay、源卷建立文件摘要。parts.json 记录题码、题号、小问、锚点页、分数、标签、数据库难度、版本、来源复核和评分状态。单题版本继承本卷文件、题目数据库字段、考纲与评分实现。变更后同卷证据保守过期。AI 队列按满分变化、无历史正反例、有同分历史依次排列。旧模型样本即使分值相同也不代表本版通过。
- status.json 的 lessons 记录目标、能力、教学与实验页、随堂与 Quiz 题码。章节版本包含引用题版本。checks 记录静态命令、运行结果、日志位置、时间与重试次数。实验 actionConfigured 仅检查显式指令，自动演示仍需验收。每个检查前写 Running，完成后原子替换状态。超时 60 秒，瞬时失败重试一次，内容失败直接保留。中断后使用 --resume。--refresh 强制不复用检查。只有上一次通过且指纹、日志一致才能跳过。跨轮回归优先失效项目。
- 进度文件不是生产配置。编号以课程代码、题码、章节 unit 及稳定块 ID 为准，不按数据库自增顺序重建。

## 提交每批审核结果

把去标识的原卷对照、操作日志和期望/实际对照表作为单独附件。将 [模板](../templates/evidence.json) 复制到报告目录下 evidence/ 的分批 JSON 文件，每个文件为数组。该目录只放结果数组，附件放同级 artifacts/。每个 kind、id、version 三元组只保留一个结果，纠正时保留旧附件。每个批次可共享同一附件，但必须能按题码或章节在内定位。实际 SHA-256 用 shasum -a 256 文件路径取得。程序核对清单、范围、版本和附件摘要，内容是否可信依赖独立审阅。

|kind|id 和 version 来自|最低要求|
|---|---|---|
|source|parts.json 的 code 和 version|QP/MS 页码、正文、考纲、评分点、交互与难度复核|
|grading|同上|逐题正反例、边界、触屏、分步和 AI 真实响应|
|author|status.json 的 lessons[].unit 和 version|教学顺序、实验交接、选题、海报和独立证据|
|student|同上|三模式、视口、无泄题、真实独立练习及迁移|
|release|status.json 的 subject 和 version|去标识试学、遗留风险和复核人签核|

准确字段见 [gates.cjs](../scripts/gates.cjs) 及模板。状态 Pending、Running、Passed、Failed、Blocked、Review、Not applicable 分列。缺记录默认为 Pending。Failed 和 Blocked 原样保留。Not applicable 只允许应用到不适用的 partial、boundary、equivalent 子检查，并用 reason 中同名字段解释。成绩错误、漏题、唯一正确选项和 UI 无法操作不能豁免。模板的 Pending 不作为通过。签核只用于验收，不自动发布。
