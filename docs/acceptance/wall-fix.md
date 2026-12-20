# 墙面更换修复验收

## 现象
用户在墙面地板 Tab 点墙面卡反馈「墙面不起作用」（截图为少女模板：大理石地板+樱花粉墙使用中）。

## 根因
1. 模板样式刷新覆盖：套过模板后存档带 `tplStyle`，开机 `applyTplStyle(S.tplStyle)` 无条件把 `S.wall/S.floor` 重置为模板值。手动换墙当下有效，刷新后被打回模板墙面（樱花粉），表现为换了没用/不保持。
2. 进屋（第一/第三人称）前墙+右墙是 `buildDoor()` 里写死的奶油色材质 `wallM`，没接 `applyRoomStyle()`，进屋看墙面永远不变色。
3. 点击无反馈提示，浅色墙（奶油白/樱花粉）变化不明显时像没点中。

注：娃娃屋视角 9 种墙面点击本身一直有效（真实点击逐个验证变色）。

## 修复（src/index.html）
- `applyTplStyle(name, keepRoom)`：开机恢复只应用窗帘/灯光，`keepRoom=true` 不覆盖手动选的墙面/地板；套用模板时仍整套切换。
- 新增全局 `fpWallMat`：`buildDoor()` 前墙/右墙用它（初始色取当前 `WALLS[S.wall]`），`applyRoomStyle()` 同步更新；天花板保持奶油色。
- 墙面/地板卡点击后 toast「墙面已换成X墙 / 地板已换成X」。
- `__maopi.roomStyle()` QA 钩子（wall/floor/材质 hex）。

## 验收（tests/qa-wall-fix.mjs，客户角度真实鼠标点击）
- 墙面地板 Tab 逐个点 9 种墙面：状态、卡片「使用中」、截图逐张变色（wall-fix-wall-0..8）。
- 3 种地板逐个点验证（wall-fix-floor-0..2）。
- 刷新保持：雾霾蓝墙+水泥地刷新后仍在。
- 模板回归：存档带少女模板时点深海蓝墙，刷新后仍深海蓝（wallHex 39536b），不回樱花粉。
- 进屋：真实点开门进屋，fp 墙面 hex 与所选一致，截图 wall-fix-fp-deepblue-wall.jpg。
- QA 30/30，控制台零错误；自测 450/450；接口 41/41。
- 分片 4 片重拆拼接 SHA-256 与单文件一致（见 src/parts/README.md）。

## 已知限制
- 无头软件渲染验收，真机以真机为准。
- 邻居家墙面仍显示自家所选墙色（既有行为，未改）。
