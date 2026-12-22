# UI 复测 A+B 修复验收（2026-12-21）

## 职责
修复 UI 审美与 bug 复测（6.8/10）A 批 P1 遮挡/空状态 + B 批竖屏地图/一致性，用户已选 A+B 一起修。C 批（token/触控/模板 letterbox/顶栏分级）不在本批；公寓 apt20 与角色 GLB 404 需用户补推，不在本批。

## 入口与改动
- 横屏光影条：`#moodBar` 横屏锚右上（原 bottom 与 `#camZoom` 复位列重叠）；横屏家具坞收紧（卡片图 26px、隐藏 small、tab 收紧）。
- 进屋 HUD：根因是旧规则 `body.in-fp #moodBar` 的 `in-fp` 类从未被设置；改为 `#app.fp-on #moodBar{top:58px}` 锚到退出按钮下方，进屋隐藏 header（退出时恢复，`enterFP/exitFP` 已调用 resize）。
- 邻居空状态：`#btnSrv` 不再绕过空状态直达档案+toast，统一走 `openServerNeighbors()`；未开服务器弹完整空状态页，引导按钮 `openProfile('server')` 直达档案服务器 Tab。
- 竖屏地图：我家标记从省名内联 `⌂广东` 改为 `.cnTile.mine::after` 角标，省名不再截断；竖屏 tile 高 28px、字号收紧；探索面板底部留 86px 给底部导航，热度榜滚到底不被遮。
- 挂式空调：嵌入与 HD 资产实测均为黑色室外机（`exterior_aircon_unit_*`），与挂式室内机不符；`spawn` 时替换为原创程序化白色壁挂室内机 `makeAirconIndoor()`（暖白机身/出风口/导风板/显示屏），HD 升级跳过 aircon 防覆盖；缩略图用 `tests/regen-hd-thumbs.mjs` 从实物重渲（aircon/desk/gaming_chair）。
- 价格：`.hcard .price` 不折行 + 字号 11.5px 防溢出卡片。
- 随机串门：去掉弹窗前冗余 toast；弹窗打开时 toast 移到顶部不盖按钮；四按钮改一主（开门参观实心）+ 三次（打砸/换一家/取消描边）。
- 黑色家具：HD 高精模型此前未走 `deblack`，服务端版电竞桌/电竞椅发黑；`upgradeToHdGlb` 先 `deblack(hd,id)` 再叠 tint。

## 规则数值
- 横屏坞高目标 < 屏高 34%（原 47%）；进屋光影条 top 58px；竖屏探索面板底 padding 86px。
- 删除/撤销链补测：买空调×2（默认房已摆 1 台）→ 摆进房间 +1 → 删除 -1 → 撤销 toast → 撤销 +1。

## 验收方法
- `node tests/qa-fix-ab.mjs`：自起服务端，桌面 1280×800 / 竖屏 390×844 / 横屏 844×390 客户真实点击，截图 `fix-ab-*`（docs/store/playtest/），控制台零错误（已知 GLB 404 除外并单列）。
- `node tests/selftest.js`、`node tests/server-api.test.js` 不回归。
- 结果见提交说明与交付汇报。

## 已知限制
- 无头软件渲染，真机帧率/刘海/安全区未测。
- 空调室内机为程序化模型，细节粗于扫描资产；单文件打开与服务端版一致（不再依赖 HD 空调资产）。
- 电竞桌 HD 去黑后为暖棕平色（贴图移除），质感弱于原贴图版，换无纯黑合规。
- 多人真人界面未双账号测；邻居空状态只测单机分支。

## 修改注意点
- 光影条定位改动须同时看三处：默认 inline top/right、横屏媒体查询、`#app.fp-on` 规则；不要再引入未设置的 body 类。
- `makeAirconIndoor` 尺寸按原资产包围盒（宽 1.8×高约 0.93×深 0.38，scale 0.55），改尺寸须同步 PHYS 占地/支撑面与墙面吸附。
- 缩略图重渲走服务端版（HD 模型），`regen-hd-thumbs.mjs --write`；改 DEFAULT_COLORS 后需重渲对应缩略图。
