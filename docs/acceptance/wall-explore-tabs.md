# 墙面地板去重卡 + 寻宝探索横排 Tab（2026-12-24）

## 用户反馈
1. 面积卡 60/80/100㎡ 不用展示，左上角已有下拉。
2. 墙面地板里户型卡（客厅样板房/三室一厅/三室两厅）也去掉，模板里已经有了；墙面地板页只留墙面地板更换。
3. 寻宝探索界面横着放，加 Tab 切换：今日悬赏/玩家悬赏/恩怨簿/春节活动横排，不要竖着堆。

## 改动（src/index.html）
- `renderCards` 墙面地板分支：删除面积三档卡与三户型卡，只剩 3 种地板 + 9 种墙面。
  面积切换唯一入口为左上角 `#areaBadge` 下拉（按当前户型列三档）；户型切换唯一入口为模板页三张卡（点卡选面积套用）。
- 寻宝探索（中国寻宝地图头部）：`bountyCardHTML()` 前加 `.exploreTabs` 横排 Tab
  （🎯今日悬赏/📜玩家悬赏/📕恩怨簿/🧧春节活动，`role=tablist`），四张卡改为
  `data-explore-panel` 面板，只显示当前一张；`exploreTab` 记住本次会话选择，
  `bindBountyCard()` 绑定 Tab 点击切换（选中态橙色、`aria-selected` 同步）。
  卡内原按钮 id 不变（bountyBtn/pbountyBtn/grudgeBtn/springBtn），功能不变。
  手机端四 Tab 等分一排全部可见（flex:1 1 0）。

## 验收
- `tests/qa-no-area-cards.mjs` 真实点击 27/27：墙面地板页恰 12 卡（3 地板+9 墙面）
  无面积/户型卡；模板页仍 3 户型卡；左上角徽章可见、下拉 60/80/100、切 60 生效徽章同步；
  寻宝四 Tab 同一横排（同 top、left 递增）、逐个点击只显示对应面板；
  恩怨簿按钮打开/关闭弹窗；手机竖屏四 Tab 一排；控制台零错误（已知角色 GLB 404 除外）。
  截图 `docs/store/playtest/no-area-cards-*.jpg`（墙面/模板/寻宝桌面+手机）。
  注：无头 swiftshader 慢，QA 中暂停 3D 动画循环只验 UI；真机手感/帧率未测。
- 自测 `tests/selftest.js` 745/745（含新增 explore 横排 Tab 与墙面去重卡检查）。

## 已知限制
- Tab 选择只记本次会话，刷新回到今日悬赏。
- 旧 QA（qa-area/qa-area-dropdown/qa-bounty 等）若直接点墙面面积卡或未切 Tab 点悬赏按钮需先切 Tab，本次未逐个更新。
