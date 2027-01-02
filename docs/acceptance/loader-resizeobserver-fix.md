# 加载 ResizeObserver 报错闪屏修复 + 外景/楼道视觉问题

用户截图：预览面板里加载到 82% 弹「出错了：ResizeObserver loop completed
with undelivered notifications」+ 重新加载按钮，并反馈进去闪屏。
上一轮自测在直开文件环境没复现预览 iframe 的这个错误，是测得不够。

## 根因

- Chrome 把良性警告 `ResizeObserver loop ...` 以 window `error` 事件送达；
  游戏全局 error 处理不分青红皂白当致命加载失败：弹全屏错误框、把加载层
  `mini/done` 类摘掉（闪屏），且之后 `finish()` 的移除被打乱，加载层赖着不走。
- 复现：`tests/qa-loader-resizeobserver.mjs` 把游戏嵌进预览式 iframe，
  加载中派发该 error 事件。旧代码 3/5（报错框+重试按钮可见、加载层不消失，
  截图 `loader-ro-midload.jpg` 与用户截图同款）。

## 修复

- 全局 error 处理：`ResizeObserver loop` 直接忽略（preventDefault），
  不弹错误、不动加载层；其余真错误仍按原样报。
- `__ld.error()` 加 `done` 守卫：加载完成后任何错误都不再把加载层弹回来（防闪）。
- 外景宠物太小：缩放 1.32→1.85、巡逻猫/遛狗移到楼下前景、脚下加影子团，
  遛狗主人同步放大、牵引绳对齐。
- 楼道前景大头：其实是玩家自己角色——出生点离相机被墙钳到只剩 1.2m。
  出生点前移、相机距离 2.1→2.9m 并抬高，相机被墙钳住贴脸时自动藏自己；
  睡觉猫从出生点相机旁挪到尽头窗边。
- 海报镜像：对面墙海报平面转 PI 本来就正对走廊可读，之前加的
  `texture.repeat.x=-1` 反而把字镜像了，删掉。
- 雨天过曝：商铺玻璃辉光 .75→.38、路灯点光 3.2→1.3、亮窗辉光下调、
  广场/路面粗糙度上调；夜晚辉光保持不变。

## 验收

- `tests/qa-loader-resizeobserver.mjs`（预览 iframe + 加载中派发 RO 错误）：
  修复后 5/5——无报错框、加载正常完成、加载层移除、完成后派发不闪回。
- `tests/qa-apt-scene.mjs` 真实点击 18/18（含新增雨天辉光/宠物缩放/睡猫位置断言），
  截图 day/night/rain/corridor 已目检：宠物看得清、雨天商铺不发白、海报字正。
- `tests/qa-lobby-camera.mjs`：楼道相机拉远断言 + 走廊截图。
- 自测 `node tests/selftest.js` 全过（含新增 2 条回归断言）。

## 诚实边界

- RO 错误在无头环境靠派发同款 ErrorEvent 复现（真实预览宿主的 RO 循环
  无法在本地完全模拟）；修复针对的是错误分类逻辑，真机预览仍需用户打开确认。
- 宠物仍是风格化低模，放大后比例偏卡通，是为外景可读性做的取舍。
- 真机帧率/手感未测。
