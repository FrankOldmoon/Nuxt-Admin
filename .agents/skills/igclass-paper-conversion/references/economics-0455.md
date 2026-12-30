# IGCSE Economics 0455

从仓库根运行。原卷文件名如 045521_2026_June2026_qp.pdf，按 gen0455.parse_filename 转到 0455_s26_21。MS 横版页面常有 90 度旋转，文字层坐标需乘 page.rotation_matrix 后再截取证据。先预览 refine.py，确认差异后追加 --write，再跑一次应显示零变更。

```sh
python3 modules/igclass/scripts/igcse0455/refine.py
python3 modules/igclass/scripts/igcse0455/check.py
node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/{regression,economics.test}.ts
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0455
IG_AUDIT_SCREENSHOTS=1 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0455_s26_21
```

check.py 核对 PDF 配对、选择题答案键、画图示例交点、题号和分值。生成器优先使用已校订 JSON，临时目录复制后整卷比较，附图脚本保留已有图。此检查验证重导保护，不能证明只凭 PDF 可恢复所有手校内容。新卷缺 MS 或答案键时不写入正式题库。

- 0455_s26_21 封面 QP 1、第 1 题 QP 2–3、MS 7–11。2022–2026 Paper 2 保留五题供练习。考试必答第 1 题，余下四选三，30 + 3 × 20 = 90。选择 2、4、5 后核对导航和提交保留原题号。1(h) 后的 Section B 说明应在卷面显示。整卷交卷逐小问评分，已判小问复用原分数，不能把论述题送入纯规则组合判分。
- 同卷 1(a) MS 7 已划去并明确全员给分，模拟考试自动得 1 分，单独练习才判数值。1(e) MS 8 画水市场需求右移并标两个均衡点。economicsGraph 的 x、y 是轴名，点坐标向右向上递增，Curve 顺序为起点、终点、控制点。答案图在 answerSpec.example 内，学生端只见空画布。未标轴的水平线不能满分。检查教师揭晓、重置与重载。1(g)、1(h) 单边论证最多 4 分。AI 仅抽测，不能承诺过程分与人工相同。
- 0455_m22_22 第 3(c) 见 QP 4、MS 19，TFC 水平、AFC 下降，另须文字分析。0455_w23_22 第 5(c) 见 QP 5、MS 22，PPC 向内移。0455_w25_22 第 1(e) 见 QP 3、MS 9，MS 也接受供给左移，教师示例不能限制其他合法画法。0455_s24_22 第 1(a) 见 QP 3、MS 7，需负号并区分美元和 TND。0455_w24_23 第 1(a) 见 QP 3、MS 8，印出的 0.1065m 与 10650 相差十倍，按 MS 保留接受项并标注异常。
- Paper 1 的 0455_s23_13 第 8 题 QP 4、MS 2，选 C 的 Q₂Q₁。0455_s24_11 第 11 题 QP 5、MS 2，选 D 的 L₁L₂。0455_s24_12 第 19 题 QP 7、MS 2，选 D 的 P₁P₂EF。文本层会把所有下标移到最后一个选项，必须检查选项唯一性和图中符号。
- 0455_m22_12 第 22 题、0455_s25_11 第 10 题及 0455_s26_11 第 26 题均见 MS 2。原卷撤销或不计分，推导选项只供练习。平台模拟考按其余 29 题计分，首卷 MS 的 Marks 列仍印 1，不能据此推定官方换算。其他场次先核对封面，不沿用旧年份策略。
