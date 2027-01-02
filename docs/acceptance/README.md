# 模块验收文档索引

规矩：每写完一个小模块，写一份验收文档放这里。以后追加/修改前先读对应模块文档，快速熟悉职责、入口、数值和验收方法。改完模块同步更新文档。

每份文档固定结构：模块职责 / 入口文件与关键函数 / 规则与数值 / 验收步骤 / 已知限制 / 修改注意事项。

| 模块 | 文档 | 状态 |
|---|---|---|
| 寻宝探索地图 | [treasure-map.md](treasure-map.md) | 已实装，截图待补 |
| 分屏地图预览（左图右房） | [split-map-preview.md](split-map-preview.md) | 已实装，截图待补 |
| 两室一厅户型 | [multi-room-layout.md](multi-room-layout.md) | 已实装，截图待补 |
| 小区地图与随机邻居（旧） | [map-neighbors.md](map-neighbors.md) | 已被寻宝地图替代 |
| 打砸与夺取 | [raid-seize.md](raid-seize.md) | V1 完成 |
| 赎回倒计时 | [redemption.md](redemption.md) | V1 完成 |
| 成品皮肤与装饰小物件 | [skins-decor.md](skins-decor.md) | V1 完成 |
| 碎片兑换与抽卡 | [fragments-gacha.md](fragments-gacha.md) | V1 完成 |
| 任务/广告/在线产出 | [tasks-ads-online.md](tasks-ads-online.md) | V1 完成 |
| 皮肤资产管线与压缩 | [skin-asset-pipeline.md](skin-asset-pipeline.md) | 温馨小窝已压缩 |
| 本地存档/引导/音效/移动端 | [save-guide-sound-mobile.md](save-guide-sound-mobile.md) | 上线候选完成 |
| 验证与自测 | [testing.md](testing.md) | 上线候选完成 |
| 上线材料与隐私政策 | [launch-materials.md](launch-materials.md) | 草稿完成，待用户拍板 |
| 界面 UI 设计 | [ui-design.md](ui-design.md) | 奶油家装风重做完成 |
| 3D 视觉升级 | [visual-upgrade.md](visual-upgrade.md) | 细腻化完成，截图待补 |
| 单房间DIY（真实Blender资产） | [diy-room.md](diy-room.md) | 已实装，截图待补 |
| 第一视角开门进屋 | [first-person-door.md](first-person-door.md) | 已实装，截图待补 |
| 样板间视觉基准（目标图构图） | [hero-room-visual.md](hero-room-visual.md) | 已实装，Blender对照图已渲染 |
| 加载动画与黑屏修复 | [loading-screen.md](loading-screen.md) | 已实装，截图待补 |
| 实机游玩测试 | [playtest.md](playtest.md) | Playwright 全流程通过，8 bug 已修 |
| 房屋面积选择 | [room-area.md](room-area.md) | 四档完成 |
| 删除家具与堆叠摆放 | [delete-stack.md](delete-stack.md) | 已实装，游玩验收通过 |
| 家具大厅与模板密度 | [furniture-hall-templates.md](furniture-hall-templates.md) | 已实装，游玩验收通过 |
| 中国省份寻宝地图 | [china-province-map.md](china-province-map.md) | 已实装，游玩验收通过 |
| 小区街区寻宝与自建地址 | [street-block-map.md](street-block-map.md) | 已实装，游玩验收通过 |
| 地图视口缩放/行政下钻到县镇/背包商城 | [map-viewport-drill-bag-mall.md](map-viewport-drill-bag-mall.md) | 已实装，游玩验收通过 |
| 全系统深度QA游玩 | [qa-full-playtest.md](qa-full-playtest.md) | 桌面+手机两轮通过，16类bug已修 |
| 模板收费+卡通街区+留言板 | [template-charge-cartoon-board.md](template-charge-cartoon-board.md) | 缺件自动购买/介绍卡/门口留言 |
| 留存档案/签到/离线/存档码/本地登录测试/删复制/缩放 | [retention-login-local-test.md](retention-login-local-test.md) | 双设备游玩验收通过 |
| 防砸金（提前放置等值价）+打砸卡突破 | [anti-smash-deposit.md](anti-smash-deposit.md) | 已实装，游玩验收通过 |
| 模板差异化+商城小物件22件 | [template-styles-small-items.md](template-styles-small-items.md) | 六模板风格全异/商城70件，游玩验收 |
- [girl-vanity-noblack.md](girl-vanity-noblack.md) — 少女模板吊床/梳妆台/晾衣架/鞋柜 + 全局去黑
- [character-third-person.md](character-third-person.md) — 角色进屋第三人称控制挥锤砸+房主迎客交涉+档案装扮换色
| 正式服务端与后台管理 | [server-admin.md](server-admin.md) | v1 完成，本地部署可测 |
| 多人在线UI双客户端对玩 | [multiplayer-ui.md](multiplayer-ui.md) | 入口/状态/公告条/被砸通知/邻居卡片优化，对玩验收 |
| 真人实时碰面 | [realtime-presence.md](realtime-presence.md) | SSE房间频道/互相走动/气泡交涉/挥锤同步，双客户端对玩验收 |
| 搬到好友附近+省市县补全 | [move-near-friend.md](move-near-friend.md) | 一键搬同小区相邻门牌/391城380城真实区县，双客户端对玩验收 |
| 商城模型真·按需加载 | [ondemand-load.md](ondemand-load.md) | 启动只解析核心件，QA 36/36 |
