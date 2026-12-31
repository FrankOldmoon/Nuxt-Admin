# 0606 Additional Mathematics

从仓库根运行以下检查。脚本按卷号配对 QP/MS，检查总分、连续大题号和小问唯一性。临时目录两轮重建逐字节比较手校 JSON。手校卷以 server/data/papers 为源，reviewed0606.py 负责保护，不能用旧的通用提取器从乱码文本层恢复。

```sh
python3 modules/igclass/scripts/igcse0606/check_reviewed.py
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0606
IG_AUDIT_SCREENSHOTS=1 IG_AUDIT_WIDTH=390 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0606_m26_22
```

- 0606_m26_22 Q1(b) 见 QP 3、MS 7。配方后最小值可以取得，严格大于 −1/2 错。Q3 见 QP 5、MS 8，电子版拆出画线和解集。后 3 分依赖画出穿过三处交点的 y=7，只有解集不能直接满分。网格直线按几何近似检查，跨过全部交点仍要复核。Q5 见 QP 7、MS 8，提取徽章前清除无效 data-text 属性，保留字形路径。检查缩放为 0.1 的路径使用 stroke-width，width 会使线条过细。Q6(b) 见 QP 9、MS 9，余弦图要有两周期、中线 1 和振幅 3。曲线相似度不等于 MS 分档。
- 0606_s22_11 Q4(a) 见 QP 6、MS 4，绝对值图的纵截距 24 允许两种符号，不能只接受正首项。Q4(b)(i) 是同页另一个坐标系，四段折线分别作答。坐标由同一作图小问的标注输入评分。0606_w23_12 Q12(b) 见 QP 16、MS 9，版权栏上方仍有商法则证明，分子为 −(5x+11)，只写 A、B 缺过程。
- 0606_s26_23 已正式入库（无 MS，答案来自独立推导）。Q1(b) 见 QP 3，比较直线与 V 形图，完整解为 x < −1 或 x > 1，图内范围另列。Q4 见 QP 6–7，以 x⁴ 为横轴，作答用 scatter_line，后问引用学生自己的图，不得预印标准拟合线。Q5 见 QP 8，速度图须标出 T、3T、60 和 V。Q12 见 QP 16，原式要求 sin(2x) 和 cos(2x) 都非零，改用 cot 时须舍去 x = ±π/4。Q1(b) 的直线与 (b)(ii) 解集分别计分。Q5(a) 在标有 T、3T 和 V 的刻度上作答。全卷为暂行规则，MS 补齐后逐项核分。
- 独立大题导入后会移除单个 (a) 标签。页面审计需先比较题干和题数。学生载荷隐藏答案与示例，符号栏应核对公开的 options.symbols。教师测试要等 Nuxt 完成水合再首次点击。全库组件测试未逐卷证明旧题面和过程分。
- 解析（explanation）已按 0580 分步标准全量重写（2026-12-31：62 卷 1463 小问，`**Step n:** … **Answer:** …`）：`python3 .agents/skills/igclass-paper-conversion/scripts/fill_explanations_steps.py --papers 0606 --write`，审计 `python3 .agents/skills/igclass-conversion-audit/scripts/explanation_standard_audit.py --papers 0606`（errors=0/warnings=0），落库 `node --env-file=.env .agents/skills/igclass-paper-conversion/scripts/sync_explanations_db.mjs 0606 --apply`（含 `igclass_seed_state` 刷新，避免重启按 mtime 重种）。旧解析备份 `tmp/qa-0606/backup-explanations-20261231.json`。同时订正 `0606_s26_12` Q10(b) 的 `officialAnswer`：MS 第 16 页为 `512`，旧值 `k = 171` 是抽取错误（`answerSpec.blanks` 本来就是 `512`）。


## 规则判分与跨问依赖

- 0606_m26_22 Q3（QP 5、MS 8）及 0606_s26_23 Q1（QP 3，无 MS）用 rubric.requiresPart 指定同题前问。前端传原始画线点，服务端用前问私有规则重新判线。单独提交依赖问时缺前问数据不得给分。必须分别测试整题、独立小问、空图、短线、正确线和严格端点。
- 0606_m25_12 Q10（QP 12、MS 11）指数是 2/3，P=(5,9)，Q=(-25,36)，R=(35,-18)。0606_s26_13 Q10（QP 13、MS 15）OB 是对角线，DE 是 AB 的 1/3，不能采用 2/3。0606_m24_22 Q2（QP 4、MS 5）高度系数为 330 和 −130。0606_m25_22 Q3（QP 6、MS 7）两处指数均为 3/5。
- 0606_s26_21 Q1(a)（QP 3、MS 8）仅给截距不算尝试画三次曲线。检查两端延伸、第二及第三象限转折、三根和纵截距。区间内有多个低点时取真正极小值。0606_s25_12 Q9(b)（QP 11、MS 10）值域为全体实数，拒绝 f(x)>0。
- 允许整对换序的坐标及区间使用 rubric.pairs，不能把横纵坐标作为 unordered 组。0606_w25_13 Q12(a) 将组合因子、底数和指数分别核对，避免大数数值抽样吞掉相差 1 的错误。对纯结果题保留单独复核清单，不能从标准样例满分推断过程分已经还原。
- 从项目根运行 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/verify0606.ts，再跑本页的重建及组件测试。390 宽度属于组件布局测试。真实触屏、不同证明路径和 MS 全量逐项验收需另留证据。

## 0606 作图题

- 题干要求 sketch、draw a graph 或 by drawing 时，使用 drawing.grid。按单曲线、多曲线、单线、多线、散点拟合选模式。不要仅保留数值空。多函数用 matchCurveLabels 区分标签，单支反函数与原函数不共用渐近线断点。
- 要求标出截距、渐近线或解集时，用 grid.annotations 的 labels、values 和 marks。相同标签可换序。shape 为图形分，groups 为依赖图形的读数分，independent 单列允许独立评分的步骤。前端只公开标签。已有特征规则可直接核对标在图上的坐标。
- s23_23 Q1(b) 的原图取 QP 第 3 页，必须对齐原网格。解集两端均闭合，按 MS 核对下降段交点的跟随分。s25_23 Q4(b) 的顶点需支持 0.25 步长。s23_13 Q9(b) 的曲线在 t=4 相切。
- 从项目根执行 `node_modules/.bin/tsx modules/igclass/scripts/grading-audit/verify0606Drawing.ts` 并复跑两种宽度。新增卷时同步复查题数基线。
