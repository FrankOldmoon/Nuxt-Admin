# 0610 生物复核

- 以 0610_w23_31 为回归卷。1(a) QP2/MS6 用 rubric.conceptGroups 限定共享概念的两格。distance 和 diffusion distance 只算一次，其余四格不能换序。4(c) QP11/MS9 白细胞和血小板共用一个得分点。
- 2(c) 和 6(a) QP5、15/MS7、10 的 “4 R each additional line” 等是给分说明。恢复 matching，保留干扰项和标题，重复左端不能重复计分。截图要检查揭晓后线段实际两端和缩放后的定位。
- 6(b)(i) QP16/MS10 设 select.thresholds 为 [1,4]，三格正确仍只给一分。0610_m26_32 3(b) QP8/MS11 则用 markGroups 要求三项全对。部分分题同时验证空格可留空、空答不能提交。
- 3(b) QP7–9/MS7–8 区分预印 g、百分比过程分与在原图预测曲线。比较折线时检查两条边界及学生线的全部拐点。趋势估分单列。0610_m25_42 2(a)(i) QP6/MS7 必须输入 °C，裸 2 不得分。单分水平线用 grid.lines，避免短线拿半分。
- 0610_s24_41 1(b) QP2/MS5 的两个类群任选其一，拒绝带斜线整串。1(f) QP5/MS7 用表内填空。0610_m26_32 3(a) QP8/MS11 用 slots.widthFraction，390 像素复核长标签。正则必需空格要保留，教师示例单独填写。
- 0610_m24_32 Q5 等重号会使前端和评分表键冲突。审计隔离整道大题并保留原始记录，不能按顺序自行补号或报告通过。先查 QP、MS、题号和页界。开放题的本地零分不代表 AI 实测。

从仓库根执行。全库有重号时审计会输出报告并以非零状态结束。

```sh
python3 -B modules/igclass/scripts/igcse0610/audit.py
python3 modules/igclass/scripts/igcse0610/refine.py
node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/biology0610.test.ts
IG_AUDIT_SCREENSHOTS=1 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0610_w23_31
IG_AUDIT_WIDTH=390 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0610_m26_32
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0610
```
