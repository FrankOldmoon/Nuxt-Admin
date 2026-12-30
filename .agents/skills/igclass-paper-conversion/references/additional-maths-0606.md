# 0606 Additional Mathematics

从仓库根运行以下检查。脚本按卷号配对 QP/MS，检查总分、连续大题号和小问唯一性。临时目录两轮重建逐字节比较手校 JSON。手校卷以 server/data/papers 为源，reviewed0606.py 负责保护，不能用旧的通用提取器从乱码文本层恢复。

```sh
python3 modules/igclass/scripts/igcse0606/check_reviewed.py
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0606
IG_AUDIT_SCREENSHOTS=1 IG_AUDIT_WIDTH=390 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0606_m26_22
```

- 0606_m26_22 Q1(b) 见 QP 3、MS 7。配方后最小值可以取得，严格大于 −1/2 错。Q3 见 QP 5、MS 8，电子版拆出画线和解集。后 3 分依赖画出穿过三处交点的 y=7，只有解集不能直接满分。网格直线按几何近似检查，跨过全部交点仍要复核。Q5 见 QP 7、MS 8，提取徽章前清除无效 data-text 属性，保留字形路径。检查缩放为 0.1 的路径使用 stroke-width，width 会使线条过细。Q6(b) 见 QP 9、MS 9，余弦图要有两周期、中线 1 和振幅 3。曲线相似度不等于 MS 分档。
- 0606_s22_11 Q4(a) 见 QP 6、MS 4，绝对值图的纵截距 24 允许两种符号，不能只接受正首项。Q4(b)(i) 是同页另一个坐标系，四段折线分别作答。坐标标注需人工复核。0606_w23_12 Q12(b) 见 QP 16、MS 9，版权栏上方仍有商法则证明，分子为 −(5x+11)，只写 A、B 缺过程。
- 0606_s26_23 已正式入库（无 MS，答案来自独立推导）。Q1(b) 见 QP 3，比较直线与 V 形图，完整解为 x < −1 或 x > 1，图内范围另列。Q4 见 QP 6–7，以 x⁴ 为横轴，后两问共用散点和拟合直线。Q5 见 QP 8，速度图须标出 T、3T、60 和 V。Q12 见 QP 16，原式要求 sin(2x) 和 cos(2x) 都非零，改用 cot 时须舍去 x = ±π/4。保留原自评及网格控件，作图标注仍需人工核对。
- 独立大题导入后会移除单个 (a) 标签。页面审计需先比较题干和题数。学生载荷隐藏答案与示例，符号栏应核对公开的 options.symbols。教师测试要等 Nuxt 完成水合再首次点击。全库组件测试未逐卷证明旧题面和过程分。
