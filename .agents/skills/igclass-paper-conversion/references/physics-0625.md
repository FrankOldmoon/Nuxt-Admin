# 0625 物理卷转换与复核

从仓库根目录运行。2026 的样本在 `modules/igclass/scripts/igcse0625/physics2026.py`，通过 `refine.py` 调用。保留已经校订的 JSON 和插图。只有需要从头生成时才先运行对应的生成器、补图，再做校订。新年份不能直接复用本批坐标、题号和数量。

## 先核对试卷和小问

1. 按完整卷号配对 QP、MS、JSON 和课程目录。分别列出缺 QP、缺 MS 和缺场次。不要用相似变体补成另一份卷。选择题由 `chem_ms.parse_mcq_key` 独立读取 MS 的 A–D，再和零起点索引核对。
2. 核对每个小问的题号、标签、分值及 MS 位置。实验卷 Q4 可能没有标签。搜索 OCR 的 `(il)`、题末下一题数字、错位图号。0625_s26_41 QP 第 9 页的 6(b)(ii) 曾合并到上一问，MS 第 16–17 页给 1 + 3 分，合并前后总分都对。0625_m26_32 的 6–10 题要检查下一题的图有没有留在上一问。
3. 对照原图检查 ρ、Ω、μ、I、l、L、负号、分母和上标。读取屏幕图时在 PDF 原始 SVG 的同一 viewBox 中加毫米参考尺，每厘米为 72 / 2.54 个 PDF 点。先确认原始坐标单位。区分量图值和换算后的实物值。
4. `figureFrom` 只能引用同一大题实际含图的标签。换成作图控件前，检查后问是否依赖被移除的图。要给后问保留数据表、装置图及已知量。

## 按评分标准选控件

- **精度与单位**　明确要求末位时用有首尾锚点的规则和真实示例。0625_s26_62 Q3(a)(ii) 接受 1.9，拒绝 1.90。0625_s26_63 Q1(b)(i) 接受 1.4 cm 或 14 mm。明确读数不要套用 2% 相对误差。数值、单位、有效数字与方法分逐项核对，单输入最终值无法证明过程。
- **分组与部分分**　填空用 `rubric.groups` 或 `thresholds`，下拉用 `select.markGroups`。多选按 MS 检查过选扣分，连线按正确配对数给分。六月 31 卷 Q9(a) 允许只答一端，使用 `allowPartial` 和阈值 1。三月 32 卷 Q7(a)(i) 要求两端都对。六月 31 卷 Q11(a)(i) 用阈值 2、3、4，另以 `misplacedMinimum` 对至少三个不同的目标名称给保底一分。
- **原图作答**　从未标答的 QP 渲染裁图。在宽 344 的页面坐标中记录裁框，PDF 和 SVG 使用相同缩放比例。公开 `answerSpec.sketch` 里的图片、viewBox 和工具。目标点、备选路径、公差、给分条件放在服务端 `blanks` 和 `rubric.sketch`。每笔存一条 JSON，点序体现箭头方向。原图、学生空白状态、教师示例三层分别检查。重点试反向箭头、同一条光线重复两次、不同接线点、错误仪表、临界角扇区、超界点和无效输入。结构化作图只接受已实现的等价画法，新增画法要加独立反例。
- **实验图和后续计算**　`response.plot` 用 line 或 curve。保留横纵坐标名称与单位、上下限、每个点、拟合直线两端或曲线计算过程。画布与输入表双向同步。检查无原点要求、刻度、半小格、点位分布和拟合。题面给的数据须可见，学生自测数据不能预填参考值。保留前序读数供误差延续判分，放在不可信的学生作答区域。仅当 MS 允许时才按前值继续给分。
- **开放题**　使用 `kind: ['ai']`、真实分值、题干和逐点 MS。非空检查只能决定能否提交。独立小问与旧组合题分别验证 `answer.post.ts` 和 `grade.post.ts`。模型不可用要提示重试。不要把模板答案回填、模拟模型或控件测试写成真实评分准确率。

## 复跑

先做只读差异检查。确认修改对象后运行带 `--write` 的命令。最后一次只读检查应显示 0 份变化。

```sh
python3 -B modules/igclass/scripts/igcse0625/refine.py --audit /tmp/0625-review.csv
python3 -B modules/igclass/scripts/igcse0625/refine.py --write
python3 -B modules/igclass/scripts/igcse0625/refine.py --audit reports/0625-review.csv
node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/{regression,legacy0478.test,physics2026.test}.ts
node_modules/.bin/vitest run modules/igclass/test/physics2026-grading.test.ts
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0625
python3 -B modules/igclass/scripts/igcse0625/audit2026.py
```

最后一个脚本依赖完整的 `reports/0625-web-audit.json`，输出本地含答案的 `reports/0625-2026-review.csv`。MS 页码来自文本检索，作图题的 QP 页码来自裁图记录。抽查时用 `IG_AUDIT_SCREENSHOTS=1` 指定单卷并看实际截图。新增原卷时先检查新增题和评分路径，再更新固定库存测试。报告区分浏览器回归、独立 MS 核对、模拟接口、真实模型、登录和数据库同步。
