# IGCSE Geography 0460

## 题号和材料

从仓库根目录运行。先按 QP 的 [Total] 行定大题范围，允许冒号前有空格。不要用地图或图例中的数字判定题号。0460_m26_12 曾将六题合并，0460_s26_22 曾误切图中数字。P1 六题每题 25 分，A、B、C 各选一道，105 分钟。P2 为 20 + 5 × 8，P4 为 2 × 30，均为 90 分钟。QP 分值序列、MS 标签或总分不符时保留整题待核。

核图先查同卷 Insert，再查 QP。inserts.py 会重写附页 SVG 和 inserts.json，仅在补齐或调整原材料时运行。scan-text.json 是扫描页转写，qp-figures.json 是既有 QP 图片的归属。2022–23 的 Insert 和独立地形图缺失，不能据此补造答案。0460_m26_12 Q1 的 QP 第 2 页已由出版方删去 Figure 1.1。

## 已核样题

- 0460_m26_22 Q1，QP 第 2–4 页，MS 第 4 页。六位网格拆为两组三位数，181932、182 933 均可，181934 不可。距离 3.1–3.4 km，3.41 越界。方位角 74–77°。Q1(e) 保留示范行和陆海两种方法的证据。
- 同卷 Q3，QP 第 8–9 页，MS 第 5 页。流量接受 47–49，滞后 10 小时不接受 100。多选第 1、4 项，命中一项得一半，超选扣分。Q3(b)(iv) 用 practice 模式实测 Throughflow. 和 Nothing relevant.，AI 评分需人工复核。
- 0460_m26_42 Q1(a) 与 (d)，QP 第 2–5 页，MS 第 4–5 页。气压计和单位不区分大小写。Figure 1.4 两点用原图坐标，重复同一点只能得一分。Q1(d)(iii) 折线尚需人工核对连线。
- 0460_m25_42 Q2(a)(i–ii)，QP 第 8 页，MS 第 6 页。恢复商店分类表，按顺序选 D、A，颠倒不得分。下一题单选 Comparison。

## 回归

```sh
python3 modules/igclass/scripts/igcse0460/gen0460.py --audit reports/0460-review.csv
node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/{regression,geography.test,economics.test,english.test}.ts
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0460
python3 .agents/skills/igclass-paper-overlay/scripts/verify_overlay.py --subject igcse_0460
```

生成器默认只比较差异。先用 --out 指向临时目录并加 --write 预览，复核后再写正式 JSON。入库后用学生和教师分别验证选题、解析、重置。CSV 的页码为大题范围和评分表起始页，接口验证标记只代表判分样例通过。整题保留、分组 AI、开放绘图、旧图及扫描文字仍需逐题审阅。
