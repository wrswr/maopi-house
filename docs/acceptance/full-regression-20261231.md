# 全部回归 2026-12-31

基线：远程 `2286d4e` 无新提交，本地 `70db8c9` 起测，未推远程。

## 已证实通过
- selftest 769/769；qa-loader-resizeobserver 5/5；qa-loader-flicker 6/6（预览 iframe 闪屏）。
- qa-collision 22/22（穿墙/缝隙）；qa-regression-fix 44/44（HD 模型尺寸/模板三档/相机）。
- server-api 76/76（悬赏托管/永久 ID/实时常用语/无留言接口）。
- qa-wuxia-topdown 12/12；结算卡最坏情况三视口不滚动；商城 254 件/按需加载 core 47 段落断言通过。
- qa-stack-move 叠放段 15 PASS/0 FAIL（电视孤儿认领/跟随/旋转/三层），贴墙段软件渲染超时未跑完。
- qa-apt-scene 13 PASS/0 FAIL 后超时（直达 1F/昼夜雨/宠物段过）。

## 发现并修复
- 打砸 HUD 长文案（地址+悬赏+房主警觉）把「结算」按钮顶出可视区，悬赏局点不到结算、赏金看似没发。修复：HUD 去地址缩短、settleBtn nowrap。修复后 qa-bounty 复跑因机器负载 900s 无输出超时，未拿到结算发赏的复跑证据，如实未证。
- 过期 QA 脚本更新：qa-bounty 先点玩家悬赏 Tab（横排 Tab 后面板默认隐藏）+pbCost 判空+期望文案+M 作用域；qa-apt-scene __aptScene 守卫；qa-room-focus 三户型卡片/面积弹窗；qa-fresh-play 样板房卡+面积下拉三档；qa-settle-card 重摇 4→10；qa-stack-move 拾取扩网格+方案 B 段跳过（模板已删）。

## 未跑完（如实）
软件渲染单条普遍 200–900s，多条超时未出 RESULT：fresh-play 后段、entry-walk-move 双客户端、explore-click 镇街道后、character 后段、mobile-ui 横屏段、fun3/wuxia-skills 本体段、track/realtime/profile 双客户端段。已跑断言除上述 HUD 外无产品 FAIL 定案；真机手感/帧率未测。
