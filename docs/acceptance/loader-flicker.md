# 入口闪屏深挖与修复（2026-12-31）

用户反馈：预览面板进来还是闪屏（ResizeObserver 修复后仍在）。

## 真模拟方法
预览式 iframe 宿主（1240×760 面板、DPR 1.25）+ CDP screencast 逐帧录制 +
帧亮度差分析 + 页内事件日志（error/resize/loader class/canvas 尺寸/longtask/paint）。

## 定位到的闪烁源（按入场顺序）
1. **白帧**：iframe 文档首绘前宿主白底；加载层在 107KB 主样式之后，首绘被样式解析挡住。
2. **加载层冻结后跳变**：13MB 主脚本解析/执行 + 同步建背包/地图 DOM 堵主线程，
   进度长期停在 10% 后跳到 65%/100%（longtask 实测秒级，软件渲染放大）。
3. **同尺寸 canvas 重置**：THREE `renderer.setSize(w,h)` 即使同尺寸也重设
   canvas.width 清空缓冲。`checkPlayable`、进屋/回家、srvBar 显隐、底栏动画每帧
   都调 `resize()`，每次清一帧空白（日志实测 canvas-size 同值 1550x645 重设）。
4. **宿主连续 resize**：预览面板打开动画/高度反馈（ResizeObserver loop 的来源）
   逐帧触发 resize → 逐帧清缓冲 → 闪。
5. **自适应像素比振荡**：入场着色器编译期帧率低 → 3 秒窗降到 1.15 并 dispose
   阴影图；帧率回升 >50 又升回 2。核显上可能每 ~6 秒来回切，每次清缓冲闪一帧。
   滚轮缩放跨 camR 阈值同样逐格切像素比。
6. **加载层淡出时机**：playable 后半速率渲染 + 定时淡出，主线程忙时过渡被饿死，
   实测从 100% 加载层直接切到游戏画面（无淡出帧）。
7. **毛玻璃重绘**：header/moodBar backdrop-filter 在画布逐帧重绘下易闪且费电。

## 修复
- 头部 1.4KB 关键样式（加载层完整布局）+ 加载层移到主样式之前，主样式挪到
  `#app` 前；首绘即暖色加载层，无白帧无无样式文本。进度条加合成器微光动画，
  主线程堵时也 visibly 在动。
- `resize()`：同尺寸直接跳过；连续 resize 防抖 140ms 等停稳再重置缓冲（期间
  CSS 拉伸）；重置后同步补渲一帧，不呈现空白帧。
- 自适应像素比：入场 9 秒宽限、连续 2 窗 <18fps 才降、降过永不再升、20 秒冷却、
  不再 dispose 阴影图；`camQuality` 降质后不再升、滚轮防抖 260ms。
- 加载层：`requestFinish` 等 ≥2 帧真实渲染完才淡出（4 秒兜底），transitionend 移除。
- 背包/地图 DOM 延到可玩后建（底栏预留 min-height 防布局跳），加载期不重渲卡片、
  进度环 DOM 更新节流、每件家具解析后让出一帧给进度绘制。
- html/body 高度 100% + overflow hidden（去 100dvh 与宿主高度反馈环）；
  画布/视图暖色底 + renderer clearColor；去 header/moodBar 毛玻璃。
- 良性错误过滤扩到 Script error./AbortError/无 message 资源错误。

## 验证
- 录帧复测：首绘即加载层、进度 10%→65%→100% 连续动、淡出有半透明过渡帧、
  canvas 尺寸入场后稳定（仅自适应降质一次）。
- `tests/qa-loader-flicker.mjs`：同尺寸 resize×20 零缓冲重置、面板高度振荡×10
  重置合并 ≤2、良性错误不复活加载层、卡片/地图可玩后正常渲染。
- `tests/qa-loader-resizeobserver.mjs` 5/5；`tests/selftest.js` 全过。

## 已知限制
- iframe 文档到达前的宿主白底（约首帧）页面内无法控制，只能靠关键样式把
  文档内首绘压到最早；预览宿主若给 iframe 暖色底可完全消除。
- 软件渲染（swiftshader）帧率不代表真机；真机手感/帧率仍未测。
- 13MB 单文件解析的长任务仍在，进度微光+让帧只是让它不再看起来像卡死/闪屏，
  正式包分包仍是根治方向（大方向待拍板，未动）。
