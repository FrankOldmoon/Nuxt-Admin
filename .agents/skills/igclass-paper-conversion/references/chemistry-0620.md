# 0620 化学真题复核

## 2026 试点基线

源目录有 24 套 2026 QP，共 908 个小问、1279 分。320 个小问的选择题可按 MS 字母核对。其余 588 个小问的旧题库沿用文本判据，不能把非空正则或教师示例当作评分正确性的证明。现状和全量线索见 `reports/0620-conversion-status.md`，逐题改造证据见 `reports/0620-2026-pilot.csv`、`reports/0620_s26_42-pages.json` 和 `reports/0620_s26_42-compare.html`。

本轮完整试点是 `0620_s26_42`，50 个小问、80 分。逐项核对原卷与 MS，已配置 36 个小问、54 分的本地规则，其中 30 个 `fill`、1 个 `lead`、1 个 `haber`、1 个 `ethanol`、1 个 `profile`、1 个 `dots`、1 个 `model`。其余 14 个小问、26 分保存为 `ai`。另清理 `m26_52`、`m26_62`、`s26_51`、`s26_52`、`s26_53`、`s26_61`、`s26_62`、`s26_63` 共八套实验卷末题，每题 6 分仍待开放方案复核。没有把这些 AI 项算作规则通过或模型实测通过。

## 可复现的判分边界

- `s26_42` 1(a)(ii) QP2/MS7 的 `Br` 区分元素大小写。`BROMINE` 作为名称可忽略大小写。`br`、`BR`、`Br2`、`Br-` 不直接得分。1(a)(iii) 可接受 I、I2 或 iodine。含电荷的多空题另用 MS 逐项限定，避免宽泛名称正则吃掉错误离子。
- 3(e)(iv) QP5/MS13 有三个空、两分。`Pb²⁺(aq) + SO₄²⁻(aq) → PbSO₄(s)` 可换反应物顺序。离子式和状态符号分别给分，所以左边都缺状态仍得半分。完整分子式与非常规错误电荷保留人工复核，不能因整串不匹配直接判零。
- 4(b) QP6/MS14 是 `Cu₂O` 与 `Ni(NO₃)₂` 两个独立分子式，接受 Unicode 下标或化学式中的普通数字。元素大小写错误只丢对应一空。4(c) 四个解释题共用原题给出铬酸根、重铬酸根和平衡，化学式不应重复堆入各小问或遗留破损 SVG。
- 5(a)(ii) QP8/MS17 用 `haber` 比较物种和系数比例。`6H2 + 2N2 = 4NH3` 与最小整数式同分。产物正确但未配平只给物种分。额外物种、重复物种和未知键名不得分。6(d) 同样区分两个正确产物与完整配平，并允许用 `CH₃CH₂OH` 表达乙醇。
- 5(a)(iii) QP8/MS17 的压强是连续区间。原题为 20000 kPa，MS 接受 15000 至 25000 kPa。`fill` 的数值规则使用单位 `kPa`、示例 `20000`、容差 `5000`，包含两个端点。`14999`、`25001`、带错单位或多余文字不接受。不要把区间误写成两个离散答案。
- 5(c)(ii) QP9/MS18–19 是反应能量图。保留原 PDF 的 SVG 坐标，前端只画学生选的竖直箭头，评分检查反应物和产物标签、Eₐ 向上区间和 ΔH 向下区间。坐标示例与目标分开保存。只点击一个端点、把 ΔH 画向上、任意涂短线或只填标签都不能拿作满分。端点的 4 个原图单位容差和边界题留给复核。
- 5(c)(iii) QP10/MS20–21 有三步推导、键能表、原结构式和能量图。保留表格与步骤，示例写入 1620、2490、1680、560 及每一步。符号、三位有效数字和误差延续依赖学生前面的计算，保留 `ai`，不用最终一个数字代替过程分。
- 5(d) QP10/MS21 的点叉图保留原图电子排布与固定内层，交互区域包括 N、三个 F 和三个共享对。N 孤对为 `••`，F 孤对为 `××`，共享对允许 `•×` 或 `×•`。漏一个电子并保留共享对给部分分。全用同一种符号可以拿原子内层的相应分，不能拿满分的组合分。
- 6(b)(ii) QP12/MS21 的分子式接受 C、H、O 的任意顺序与允许下标，不接受 C₂H₅OH。6(b)(iii)–(iv) 要求 propan-1-ol 与 propan-2-ol 的位置号，不能把单独 `propanol` 当命名正确。6(e) 的氧化剂必须指出 MS 要求的氧化态，不能仅凭出现 manganate 就给分。
- 6(f)(i) QP13/MS23 的酯结构用 `model` 保存完整显示的原子、单双键和全部氢。评分比较忽略平移旋转后的键连关系与键级，并独立给酯键分。漏氢或缺键不得拿完整结构分，无结构或坏 JSON 不给分。教师示例是隐藏的完整结构，学生端不预放。

## 控件与资源

`types/chemistry.ts` 提供化学专用规则，`IgclassChemistry.vue` 提供点叉、结构式和箭头输入。学生填的安全 JSON 只保存选择结果，图形根据题库布局重建。教师回填从 `answerSpec.example` 取答案。普通数学符号栏不应出现在点叉或结构式化学题。

图形资源必须以实际站点读取路径引用。Nuxt 将模块 `public` 映射到 `/igclass-assets/`，SVG `<image href>` 同样不能漏掉前缀。资源 403 或图片损坏在教师示例能显示时也可能发生，须查看真实浏览器网络响应和截图。

八套实验卷的末题原先把整页“Notes for use in qualitative analysis”和大量点线粘入题干。修正只保留到 apparatus 或 chemicals 的题目正文，将附表另放在试卷页面的可折叠参考区。1–4 卷显示元素周期表，5–6 卷显示定性分析附页。共享材料不能从整卷删除，也不能留在每个小问里。

## 回归与未覆盖

从项目根执行。修正脚本默认只预览，确认后显式写入，再运行必须零变更。

```sh
python3 modules/igclass/scripts/igcse0620/refine2026.py
python3 modules/igclass/scripts/igcse0620/refine2026.py --write --evidence reports
node_modules/.bin/tsx --test modules/igclass/scripts/grading-audit/chemistry2026.test.ts
IG_AUDIT_SCREENSHOTS=1 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0620_s26_42
IG_AUDIT_WIDTH=390 node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0620_s26_42
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0620_s26
node_modules/.bin/tsx modules/igclass/scripts/grading-audit/run.ts 0620_m26
python3 .agents/skills/igclass-paper-conversion/scripts/compare.py 0620_s26_42 reports/0620_s26_42-pages.json
```

真实页面使用独立 QA 数据库和独立端口。`web_render_audit.mjs`、`reveal_audit.mjs` 和 `grade_api_audit.ts` 按脚本头部参数指向临时服务，不打印 cookie。结果写入 `tmp/qa-0620/web/` 与 `reports/0620_s26_42-web-audit.json`。当前验收中，50 条试点记录在桌面与 390 像素均无问题，3月 224 条与 6月 684 条既有内容通过组件装载，真实判分接口的 36 个试点规则项正反例无异常，42 卷真实教师页揭晓 50/50。未调用 AI 模型。

未覆盖的是其余 23 套理论或选择题的逐题精修、14 个试点 AI 小问的模型实测、八套实验卷开放方案的逐点评分、所有真实考生数据与权限回归。5(c)(ii) 的几何细线、描边宽和局部坐标仍是该题专用规则，迁移到其他反应能量图前要重新量取原图并核实端点。其余化学结构、方程和点叉也须先看原卷和 MS，不能只因函数存在就批量套用。
