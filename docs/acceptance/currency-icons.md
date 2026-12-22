# 顶栏货币图标

- 碎片/金币文字改为原创 SVG 图标：鼠尾草绿菱形碎片、金色金币（¥ 纹），保留数字，title/aria-label 保留语义。
- 图标 18px，pill 内联对齐，手机不溢出（文字去掉后更窄）。
- 代码随并行合并提交 e23fda8 入库，自测新增 currency icons not text，731/731。
- 验收脚本 tests/qa-currency-icon.mjs（三尺寸查图标/无文字/数字/视口）；本次运行因四路并行 QA 抢 CPU 多次超时未跑完，截图段待低负载复跑，如实标注。
