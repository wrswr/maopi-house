# 同步远程 5bb01a7 回归 2026-12-31

基线：远程 `5bb01a7`（合并提交，含春节商城 60 件/商城共 314 件、三室隔墙与春节 GLB 资产），本地原 `2be0862`。用户同意同步并运行。未推远程。

## 同步
- 131 个变更文件同步到本地（含 60 个春节 GLB、隔墙 GLB、Blender 源与 recovery-qa 资料）；大文件（单文件/四分片/festival-collection.blend）按完整字节拉取。
- 同步后单文件 18,827,086 字节，四分片拼接 SHA-256 与单文件一致；本地修复（防闪屏/HD 双重缩放/HUD 结算）经自测断言确认保留。

## 发现并修复（合并残留）
- `</html>` 后拖着约 14.6KB 未执行的重复 PHYS 残片，文档内 PHYS 仍是旧值（plant .36/tv .73），导致模板绿植出界/重叠。已把校正值（plant .78x.74、tv 1.02、floor_lamp .44、shoe_cabinet .95x.4、wall_art .56x.07）写入文档内 PHYS 并删除残片；bed/wardrobe2 保持新模型实测值（1.8x2.08 / 1.23x.56，浏览器 proto 实测）。
- 竖屏模板卡标题「三室一厅一厨一卫」被截断为省略号：模板卡标题/副标题允许换行。
- QA 期望更新：新隔墙门宽 1.05（qa-collision）、相机到门洞面 -1.65（qa-regression-fix）、selftest PHYS 期望。
- 修复后单文件 18,812,407 字节，SHA-256 `4fd7588d…`，四分片拼接一致。

## 已证实通过
- selftest 909/909；festival-assets 60 件；plan-b（308 资产/厨卫/隔墙/分片）；server-api 76/76。
- qa-loader-flicker 6/6（预览 iframe 闪屏）；qa-loader-resizeobserver 5/5；qa-collision 22/22（穿墙/缝隙/门洞）；qa-regression-fix 44/44（HD 尺寸/PHYS/模板三档无出界重叠≤0.043/相机/UI 竖横屏），控制台零错误。

## 未跑完（如实）
四批并行浏览器 QA（25 个脚本）在软件渲染+CPU 争抢下多为 420 秒超时未出 RESULT，超时前除上述已修复项外未见其他产品 FAIL；ego-festival 两脚本依赖 ego 运行时、plain node 不能跑；model/interaction-regression 是导出模块需外部 harness、直接运行零覆盖。串行复跑了闪屏/碰撞/模型模板三条关键线并全过；其余（商城/叠放/武打/结算/小区/手机/悬赏/搬家/实时等）本轮未拿到完整结果，不能算通过。真机手感/帧率未测，闪屏最终仍需用户在预览确认。单文件涨到 18.8MB，首载负担加重，正式包分包仍是根治（大方向等拍板）。

## 批次 C/D 明细（并行超时前断言）
- C：wuxia-topdown 6/0、settle-card 3/0、apt-scene 0/0、mobile-ui 1/0、bounty 16/0（到打砸伤害，未到结算退款）；fresh-play 2 PASS/1 FAIL（`#mBtns button 保存昵称头像` 未找到，该按钮与 data-proftab 在源码中存在，疑阶段时序/争抢，未定案为产品 bug）。
- D：entry-walk-move/track-id 零输出超时；explore-click 推进到选镇街道；fun3 3/0；realtime 1 FAIL（`#srvReg` 未找到，源码存在）；profile-tabs 7 PASS/7 FAIL（4 tabs/overview/look 未找到，源码存在 data-proftab 动态生成）。均在四批并行争抢下超时，未串行复跑定案，不算通过也不定案为产品 bug。
