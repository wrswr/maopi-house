# 恢复内容与全量回归验收

## 恢复范围

- 远程 `origin/main` 作为基础，恢复并合并拉取前的单文件 H5、三室户型、春节模型和 Blender 源场景。工作分支 `integrate/remote-main-with-local-recovery` 当前比远程多 5 个本地提交，未推送。
- 完整游戏入口为 `src/index.html`；四个仓库分片已重新生成，与单文件内容完全一致。当前 SHA-256：`76c70186f6e92a9ba411ba542149df44b4b6a1fdadfd911b6564cd972b45be48`。
- Blender 春节源场景 `blender/festival-collection.blend` 含 60 个装饰模型集合；`blender/export_festival_collections.py` 可从该场景重新导出整套 GLB。四款福字挂件的导出与拉取前保存的 GLB 一致。
- 补回了可重建流程：`blender/extract_festival_pendants.py` 从完整场景生成 `blender/festival-pendants-source.blend`；`blender/build_festival_collection.py` 从头生成 56 件，再装回四款福字挂件，现可重新生成完整 60 件及其缩略图。已在 Blender 5.3.1 的临时构建目录完整跑通，输出 `FESTIVAL_COMPLETE 60`；四款挂件的三角面数分别为 2,357、3,011、3,081、2,435。
- 三室模型源场景 `blender/three-room-partitions.blend` 及其游戏内 GLB 已恢复。

## 验收结果

| 验收项 | 结果 |
| --- | --- |
| 单文件语法、自检 | 793 通过，0 失败 |
| 房屋、商城资源、布局和分片 | 308 个已有 GLB、6 件厨卫资源、七个房间边界及四分片校验通过 |
| 春节模型 | 60 件模型、缩略图、GLB 结构与面数校验通过 |
| 商城分类 | “春节”分类筛出 60 件春节商品，60 个 ID 唯一；Ego 实际点击筛选通过 |
| Blender 重建 | 从干净场景重建 60 件，四款福字都能装回并导出 |
| 服务端 API | 76 通过，0 失败 |
| Ego 模型加载 | 314 件目录模型全部加载，尺寸有效，无加载失败 |
| 支撑组合和方向 | 510,816 个物品/支撑物方向组合；167,572 个规则允许组合全部稳定、全部在支撑面范围内 |
| 春节装饰合摆 | 60 件同时入场，0 件失败、0 对碰撞 |
| 房间视角 | 客厅、餐区、三卧、厨房、卫生间共 7 个焦点及全屋复位通过 |
| 实际拖放 | 厨房小家电落在操作台中心并保存；已占位置会回弹并提示；台面物品旋转、移动、缩放后仍跟随支撑物 |
| 墙挂组合 | 四款福字挂件贴墙；重复位置被拒绝，无互相重叠或穿墙 |
| 窄屏 UI | Ego 检查 844×390、390×844、320×568；无溢出，8 个房间按钮均 32px 高且处于视口内 |

## 修复记录

- 修复拖动已选物品时，手指偏移在地面命中与台面命中间切换，导致物品落在桌角的问题。拖动起点和移动过程现在保持在同一地面参考平面，再由支撑面逻辑决定最终高度。
- 手机房间切换按钮的最小高度统一至 32px；三个窄屏视口均复测。
- 同步重新生成 `src/parts/`，避免源码和发布还原分片不一致。

## 可查看的 Ego 截图

- 春节装饰合摆：[festival-grid.png](festival-grid.png)
- 四款福字贴墙：[four-fu-wall.png](four-fu-wall.png)
- 厨房拖放：[kitchen-drag.png](kitchen-drag.png)
- 横屏：[landscape.png](landscape.png)
- 竖屏：[portrait.png](portrait.png)
- 小屏竖屏：[small-portrait.png](small-portrait.png)
- Blender 四视角检查：[pendant-blender-review.png](pendant-blender-review.png)
- 商城“春节”分类：[festival-shop-category.png](festival-shop-category.png)
- 本地运行页面：[festival-shop-running.png](festival-shop-running.png)

JSON 明细在同一目录：`catalog.json`、`stack-rotations.json`、`festival-grid.json`、`room-focus.json`、`interactions.json`。

## 验收边界

本轮用 Ego 的真实交互页和三个模拟视口完成桌面及手机尺寸回归，没有在实体手机 TapTap WebView 上验证设备差异。组合覆盖了全部允许的商城支撑配对与旋转规则，并实测了代表性的拖放、堆叠、移动、缩放和墙挂场景；没有遍历所有商品形成的多件任意排列。

Blender 网格检查器会把福字笔画的独立线段识别为“分离几何”，并提示纸面、描金边与字面附近的少数近共面层。四款模型有意用纸面、描金、字形和坠饰分层构成。已用 Blender 四视角材质图和 Ego 墙面实测复核，未见可见闪烁、穿墙或字形缺损；这些检查器提示按分层装饰结构记录为接受项，没有静默忽略。
