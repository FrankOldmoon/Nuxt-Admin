# 0510 English as a Second Language

- 2022–2023 看封面。0510_s23_12 p1 是 Core 90 分钟，0510_s23_22 p1 是 Extended 120 分钟。前者六项分值 9/8/7/12/12/12，后者 13/10/9/16/16/16。两者 Exercise 4 均为摘要，MS 中遇到 Exercises 5 and 6 就停止。0510_s23_21 缺小标题，按通用指令首句截断。
- 2024 起 Paper 1 为 120 分钟，8/9/7/6/15/15。Paper 2 已改听力，旧制 3/4 也是听力，只有 QP、MS 或 QR 文稿不能当作带音频的试卷。口试 RP/TN 不走读写入口。
- 0510_m26_12 QP pp2–3、6–7 对 MS pp5、7。Exercise 1 逐问给格，Exercise 3 按标题逐条给格，仍由 AI 按整组评分。examples.txt 每组首行按场次与 variant 末位索引，后续各行分别对应笔记标题。Core 从同源 Extended 每个标题取所需条数，不可直接截断整组。以上仅适用于目前核对过的同源卷。旧卷摘要和写作无标准范文，揭示量表时保持输入框空白。
- 0510_m26_12 QP pp4–5、MS p6 的 7(a) 选 C，7(c) 与 7(e) 都可选 A。按印刷选项定范围，0510_s22_12 只有 A–C，0510_s23_22 有 A–E。0510_w23_11 MS p5 的 9d) 对应 9(d)。0510_m26_12 QP pp8–10、MS p8 的 10 选 B，不能把写作评分说明并入第 15 题。0510_w25_13 有三个笔记标题，选择题从 11 开始。
- 0510_w25_12 及 0510_w25_13 QP p12 无正文文本层，按原图录入邮件任务，未复制整页位图。p14 气泡用 COMMENTS 逐条录入。普通邮件配图由仓库技能的 svgcrop 按图框裁切，扫描件两张装饰图仍缺。阅读文章装饰图未全部复刻。
- 0510_s26_12 QP pp2–3 第 2 题在 MS p5 从 1 跳到 3。Scotch bonnet 只由原文推断，须教师复核，不能作为官方评分点。未逐页人工验收全部文章、示例与 AI 给分。

从仓库根临时重建，两次结果用 diff -qr 对照。保留原有手校，确认差异后才写题库。

```sh
out=$(mktemp -d)
IG0510_OUT="$out" python3 modules/igclass/scripts/igcse0510/gen0510.py
IG0510_OUT="$out" python3 modules/igclass/scripts/igcse0510/gen0510_paper2.py
for f in "$out"/*.json; do cmp "$f" "modules/igclass/server/data/papers/$(basename "$f")"; done
node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/english.test.ts
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0510
IG_AUDIT_SCREENSHOTS=1 IG_AUDIT_WIDTH=390 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0510_m26_12
```

真实页面按[网页验收](web-acceptance-audit.md)执行。先检查 API 里第二练习为 composite，等待数据库同步完成。使用 0510_m26_12 的 Show Answer、Reset 和刷新验证首格 42 km 的出现和清空。另验 0510_s23_22 时长 7200 秒。AI 评估走 answer 的 practice 模式。

复查异常短的文章时看原图。0510_w23_12、0510_w25_12 的 QP p2 和 0510_w24_13、0510_w25_13 的 QP p8 印有 “Content removed due to copyright restrictions”。保留头尾并标出缺文，不能凭 MS 或跨卷补写。0510_w23_22 的 QP p2 有更长的同题文章，不能沿用 Core 的缺文标记。两卷 p3 第 6 题都以 How 开头，注意空字形导致的漏字。
