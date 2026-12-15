# 本地存档/新手引导/音效开关/移动端适配

## 职责
刷新不丢进度；首次进入看懂玩法；音效可关；手机竖屏可玩。

## 入口
`src/index.html`：`SAVE_KEY='maopi-house-save-v1'`、`persist()`、`showGuide/closeGuide`、`toggleSound`、CSS `@media(max-width:760px)`。

## 规则与数值
- 存档字段：fragments、coins、owned（已兑换皮肤）、skin（当前皮肤）、sound、guideSeen、daily（日期/任务数/在线产出计数）、gachaPity、raidCooldownUntil、protectUntil、lastRaidTarget。
- hud() 每次刷新自动 persist；启动时恢复碎片/金币/皮肤/音效。
- 首次进入弹引导（guideSeen 后不再弹），❓玩法按钮可重看。
- 移动端：≤760px 时 UI 顶部全宽、地图底部横排 9 点位、隐藏 tip；canvas touch-action:none 防滚动；点击=打砸、拖动=旋转（位移>6px 或>350ms 不触发打砸）。

## 验收步骤
兑换皮肤后刷新，确认碎片/金币/皮肤保留；清 localStorage 后刷新确认引导弹出；关音效砸家具无声；手机尺寸（375px）确认地图在底部可点随机邻居。

## 已知限制
localStorage 可被清/改，真人版以服务器为准；无云存档。

## 修改注意事项
新增持久字段加进 save 默认对象并兼容旧档（展开合并）；改 SAVE_KEY 会丢旧档，慎改。
