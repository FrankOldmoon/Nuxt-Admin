# 计算机旧卷控件与判分

先对照 QP 和 MS 确认学生要做的动作、评分单位和封顶分。旧题干中的图形描述可能提前给出答案。恢复原图或预印节点后，移除代答提示，保留题设、输入数据和终止条件。以下路径以仓库根目录为准，代码位于 `modules/igclass`。

## 追踪表

- 查看 `scripts/cspapers/legacy_trace.py` 的 `trace()` 和 `types/traceTable.ts`。能按列核对赋值或输出顺序时，用 Markdown 表格，每个可写格放一个 `___`。预印行固定显示。按行展开 `answerSpec.blanks`，保留示例中未填写的空字符串。导入器从 `rubric.trace` 生成学生端 `traceTable` 提示。
- `width` 是每行可写格数量。`marks` 每项一分，`columns` 从 0 开始，同一项内的列共同给分。按列跳过空格后，`from` 含起点，`until` 不含终点。若 MS 要求严格对齐同一行，或逐次记录不变值，先核对该规则能否表达要求。
- 对照 `0478_s23_22` 第 9(a) 题。数组全对得两分，错一处得一分。对同一组列设一条严格规则和一条 `allowOneError` 规则。仅当 MS 明确给分时才这样设置。某组列应保持空白时，可用 `evidence` 指定须有作答的关联列，防止空卷得分。
- 对照 `0478_w25_21` 第 7(a) 题。两张等高表按同列合计给分，用 `rowsPerTable` 分隔。测试只填第一张、两张的同一列都错、留空位置改变、额外输入及全空。教师回填逐格与示例比较，包含空格。

## 连线、传输与纠错

- 符号连线保留 QP 两栏、干扰项和原始索引。每条正确连线一分时，`matching.perPair` 填 MS 的封顶分。例如 `0478_w22_22` 第 2 题有五条线，最多四分。检查打乱顺序、部分连线、重复左端和封顶。
- 传输图用 `answerSpec.transmission` 配合 `IgclassTransmission.vue`。单图的四个答案位依次为线数、方向、时序、每次传输的位数。双图依次记录每幅图的线数和带时序的方向。参照 `0478_m25_12` 第 2(d)(ii) 题按 MS 用 `rubric.groups` 合并两图的线数分。测试反向单工、同时与交替传输、增删连线和教师回填。
- 流程图纠错参照 `0478_w24_23` 第 9 题。保留带错误的原图，直接按原卷顺序写进题干 content（图在表格前）；`figureFirst` 参数已废弃删除。定位编号与修正内容成对提交，`rubric.correctionPairs` 按编号去重。修正模式须匹配去空白、转大写和将 `<-` 换成 `←` 后的值。测试乱序、错配和重复。
- 术语或简答能可靠列举时，按需用锚定正则配合 `rubric.ignoreCase`，无序要点用 `rubric.concepts` 去重。测试否定句和同义表达。无法覆盖的合理表述列入复核。

## 开放绘图与验收

- 需要学生自由组织节点和箭头时，用 `kind: ['ai']` 配合 `answerSpec.diagram`。只提供原卷预印的框，空画布传 `[]`。教师 `example` 是单元素数组，元素为序列化的 `{boxes, arrows}`。箭头的 `from` 和 `to` 从 1 开始。参照 `0478_s25_12` 第 5(c)(i) 题。
- 检查学生首次加载不含答案、示例或评分规则。测试新增、移动、删除节点，检查箭头重编号、标注保存和教师示例重建。用官方评分点检查真实 AI 返回的得分与反馈。未调用模型时注明仅验证组件，不能据此声称 AI 评分准确。
- 以下命令在仓库根目录执行。`legacy_trace.py` 仅处理脚本列出的题目，预览后按任务范围核对差异，再决定是否加 `--write`。已转换的题可能被跳过，复跑零差异不能代替逐题复核。

```sh
python3 modules/igclass/scripts/cspapers/legacy_trace.py
python3 modules/igclass/scripts/cspapers/validate_cs.py
node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/regression.ts modules/igclass/scripts/grading-audit/legacy0478.test.ts
IG_AUDIT_SCREENSHOTS=1 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0478_s23_22
```

按实际目标替换截图命令的卷号。报告可参考 `reports/0478-legacy-grading.csv`，保留原清单并另列 QP/MS 页码、控件、得分方式、验证范围和未决问题。

## 0478 分步判分与后续导入

- 2026-12-29 的 64 套题按卷号、大题号、小问标签定位。用 `python3 modules/igclass/scripts/cspapers/rules_0478.py` 预览。补丁只适用于匹配的源题或已审核版本，源题变化时检查冲突，不能直接换哈希。重建后用 `python3 modules/igclass/scripts/cspapers/status_0478.py` 生成清单。原状态依赖 `reports/0478-rule-review/non-rule.csv`。
- 完整规则按印刷得分点核对分档、去重、封顶及空白。异常输入题不能统一用字母或符号做错答。举例，0478_s25_22 Q3 的异常数据反例可用 −42。0478_s23_22 Q5 和 0478_s25_22 Q10 是官方撤题，保留原印刷分，导入计零，不写进度。
- 简答题的 `answerSpec.rubric.structuredMarks` 配合 `response` 使用。points 的 row 和 col 从零开始，列号包括固定列。开放例子用 open，未命中保留原题复核。同义词用 classes 去重。核对 `server/utils/structuredMarks.ts` 的固定分和剩余分，不得重复计分。仅有模型答案或举例时用 acceptedExamples、identifiedAnswers、programExamples 确认完整正例，失配不判错。这类题均保留 AI 配置。
- 学生接口不可返回答案、评分规则或教师示例。用 `node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/{regression.ts,*0478.test.ts}` 回归，另跑 `run.ts 0478` 默认宽度和 IG_AUDIT_WIDTH=390、真实页面、教师揭晓和只读 grade 接口。分开报告规则得分与模型复核效果。避免同时重启多个共享本地库的 Nitro 进程。
