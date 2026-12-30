---
name: igclass-course-production
description: 统筹 IGCSE 学科制作、单章交付、审核、断点续作和发布前验收。以 0580 的 C1.1New、C1.2New 为首批样章，复用六个专项 Skill。适用于从考纲和真题建立数字学习课程，或恢复某阶段任务。
---

# IGClass 课程制作

从仓库根目录运行。正式流程以 .agents/skills 为准。用户明确限定某阶段时只执行该阶段，记录依赖缺口。盘点和验收不发布课程，不写学生记录，不自动请求模型。执行具体制作、交卷或发布时遵守授权范围，先读对应专项 Skill。

## 从哪里继续

1. 读取 [生产标准](references/standards.md)、[证据格式](references/evidence.md)、课程配置及上次 status.json。示例为 [0580](subjects/0580/course.json)。用户指定单章时，检查全库依赖但只在目标章修复。不要把两个样章的验收外推到全学科。
2. 运行下列命令刷新现状。先报告来源版本、已验证数量、缺口和下一项。缺失服务或文件记 Blocked。运行中断后用同一命令继续，只复用输入和日志均未变化的通过记录。
3. 完整制作从最早未通过阶段推进。先修阻断，再做独立检查。各阶段可提前只读诊断。交接时列明题码、页面、证据、未测项、复测方式。新增案例写入对应学科参考，通用规范只维护一份。旧案例和临时脚本不可覆盖当前规范。
4. 将验收资料分批写入 evidence，每批结束刷新状态。对于长任务按卷或章保存已完成范围、最后成功题码和下一个未处理对象。失败的模型调用保留请求类型及错误码，禁止重复写入真实进度。先复测失败项，再重跑受影响的题目和课程。

~~~sh
D=.agents/skills/igclass-course-production
node "$D/scripts/produce.cjs" 0580 --resume
node "$D/scripts/produce.cjs" 0580 --strict --resume
node --test "$D/scripts/test.cjs"
~~~

默认仅快照。--resume 追加样章 API 静态检测，--refresh 强制重跑。--strict 在未通过时退出 1，脚本或依赖异常退出 2。普通盘点成功退出 0 仅表示生成报告。Node 24、仓库依赖、只读 PostgreSQL 连接 IGCLASS_LOCAL_DB 及本地服务 BASE_URL。默认使用项目本地开发库和 3000 端口，必须指向同一环境。报告在 reports/course-production/学科号/。不要保存凭据、个人信息或真实学生答案。

## 阶段与交接

|顺序|操作|交付|
|---|---|---|
|01 资料|核对官方考纲年份、层级、更新文件、试卷与 MS 来源。区分本地缺卷和漏转。|course.json、papers.json、来源缺口|
|02 转换|[真题转换](../igclass-paper-conversion/SKILL.md) 与 [叠加](../igclass-paper-overlay/SKILL.md)。分题绑定图文、原卷锚点、评分点、能力和交互。|parts.json、每题 source 证据、待修项|
|03 真题审核|[转换审核](../igclass-conversion-audit/SKILL.md)。独立对照原卷，逐题学生操作、评分与界面验证。|grading 证据、AI 队列、错误复测|
|04 教程|[教程编写](../igcse-tutorial-writing/SKILL.md) 及 [海报](../academic-poster/SKILL.md)。先设计未见题，再编排讲解、动态实验和独立练习。|能力矩阵、页面清单、唯一 10 题 Quiz、author 证据|
|05 学生审核|[章节审核](../igclass-chapter-student-audit/SKILL.md)。从零进度学习，逐题追溯已教方法，记录错误原因并返修。|student 证据及无提示作答报告|
|06 发布前|复查前五阶段和真实试学效果。|release 签核与版本，独立发布授权|

新科目复制 [课程模板](templates/course.json)，替换路径、年份、层级和能力。当前适配 Cambridge 数字科号、m/s/w 卷号及项目 JSON 结构。异构卷号、代码结构或仓储需先补适配与单元测试。暂无试制章时先做专项题库盘点，禁止空范围通过。完整发布前将目标范围内所有章加入配置。
