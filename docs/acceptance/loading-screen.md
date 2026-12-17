# 加载动画与黑屏修复

## 职责
打开游戏立刻有画面反馈，永不黑屏；资产加载进度真实可见，失败有提示和重试。

## 黑屏根因（2026-12-16 排查）
1. 无加载反馈：单文件约 6.1MB（21 件 GLB base64 约 4MB），浏览器解析大脚本、解码贴图、编译着色器期间画面空白/发黑，用户以为卡死。base64 本身解码很快（Node 实测 21 件共约 5ms），慢的是整文件解析与 21 件模型贴图解码叠加，且全程无任何提示。
2. 失败即永挂：旧代码 21 件 GLB 一次性发起解析，`onAllLoaded` 以 `loadedCount===21` 为门槛，任一件解析失败只 `console.error`，家具永远不出现、无恢复路径。
3. 沙箱存档抛错：`localStorage.getItem` 顶层直读，在禁用同源的预览 iframe 里会抛 SecurityError，整个游戏脚本在渲染前就死掉。
4. WebGL 创建失败无提示：`new THREE.WebGLRenderer` 抛错时只剩黑画布。

## 入口
- `src/index.html`：`<body>` 第一个元素 `#loader` 覆盖层 + 紧随其后的小脚本 `window.__ld`（set/mini/finish/error），在 Three.js 与游戏脚本之前执行，首帧即可见。
- 游戏脚本：`loadNext(idx)` 顺序队列、`placeArrived()` 渐进摆放、`loadFailed` 失败收集、`store` 安全存档包装。

## 规则与数值
- 加载屏：奶油家装风，房子开门动画（CSS）、游戏名、进度条、百分比文案「正在加载家具 X（n/21）」；引擎解析阶段为不确定进度动画，12 秒未进游戏脚本提示「文件较大请稍等」。
- 首屏顺序：房间壳体 + UI + 渲染循环先启动，加载屏缩成底部进度胶囊（不挡房间），家具逐件异步解码（每件之间 `setTimeout 0` 让出主线程），到一件摆一件（`desiredLayout` + `placedIdx`），全部完成淡出。
- 失败恢复：单件失败计入 `loadFailed` 继续其余，完成后 toast 点名失败家具；全局 `window.onerror`（加载完成前）与 WebGL 创建失败显示错误框 + 「重新加载」按钮。
- 存档：`store.get/set` 全 try/catch，沙箱无 localStorage 时降级为不存档，游戏照常跑。

## 验收步骤
1. 打开 `src/index.html`：立刻看到加载屏与开门动画，不黑屏。
2. 进度条随家具逐件推进，房间壳体先出现，家具一件件摆进样板间布局，完成后加载屏淡出。
3. 断网/离线打开同样可玩（全内嵌无外部请求）。
4. 模拟失败：控制台改坏一件资产或禁用 WebGL，应看到错误框与重新加载按钮，而非黑屏。
5. `node tests/selftest.js` 全过（含 6 项加载专项）；四段脚本 `node --check` 通过。

## 已知限制
- 未做无头浏览器实机截图（环境无 Chrome/Playwright，下载需审批）；靠语法检查、Node DOM 桩跑加载脚本、自测验收。
- 6.1MB 单文件本身的下载/解析时间无法消除，正式包应资产分包下载；加载屏覆盖的是解析完成后的阶段，极慢网络下浏览器白屏期仍取决于平台。
- 加载期间底部胶囊不拦截点击，玩家可提前点 UI；家具未到齐时点卡片摆放会等模型到达后由渐进摆放补上初始布局，手动新摆的家具若模型未加载则不生成（toast 提示在加载完成后）。

## 修改注意事项
- 新增家具只加 CATALOG/ASSETS，进度总数自动跟随 `CATALOG.length`。
- 不要把加载队列改回一次性并发解析；保持每件让出主线程。
- `__ld` 小脚本必须留在游戏脚本之前，且不依赖任何库。

## 2026-12-16 追加：百分比大数字 + 单文件瘦身
用户截图反馈：预览器先白屏转圈（文件下载/解析阶段，游戏内加载屏还没机会显示），要求加 10%–100% 加载过程。

### 百分比加载
- 加载屏新增醒目大数字 `#ldPct`（56px），初始即 **10%**，进度条同步从 10% 起步。
- 真实进度映射：家具逐件加载映射到 10%→95%（`10+loadedCount/21*85`），全部完成跳 100%；显示值用 rAF 平滑追赶目标值，不跳变；`finish` 等显示值真正到 100% 才淡出。
- 阶段文案随进度切换：正在刷墙（<25%）→ 正在搬家具（<55%）→ 正在摆小物件（<85%）→ 正在开门，后缀带家具名与 n/21。
- 加载屏改为**全程全屏**直到 100%（不再中途缩成底部胶囊），保证 10%–100% 过程完整可见；房间壳体仍在后台先渲染。

### 单文件瘦身 6.40MB → 2.33MB
- 21 件 GLB 用 gltf-transform 处理：dedup/prune + 贴图 WebP 256px（q72）+ 量化（位置14/法线10/UV12bit）+ **EXT_meshopt_compression** 高压缩。GLB 总量 4091KB → 1089KB（-73%）。
- 内嵌 MeshoptDecoder（meshoptimizer MIT，约 29KB）并 `loader.setMeshoptDecoder(MeshoptDecoder)`；Three.js GLTFLoader 原生支持该扩展与 KHR_mesh_quantization。
- 质感平衡：几何面数未减（无 simplify），仅量化+无损式几何压缩；贴图 384→256px WebP，家具在游戏视角下无明显损失（实测截图沙发/书架/单椅正常）。缩略图本就约 2KB/件未动。
- 白屏期随文件体积近似线性缩短；剩余体积大头为 Three.js 引擎（约 600KB）+ GLTFLoader（约 97KB）+ 压缩后资产 base64（约 1.45MB）。

### 实测（Playwright 无头 Chromium，960×640，软件渲染）
- 0.55s 显示 10%，约 6s 到 97%→100%，控制台无错误，21 张家具卡齐全。
- 截图：`docs/store/playtest/load-10pct.jpg`、`load-50pct.jpg`、`load-90pct.jpg`、`load-100pct-done.jpg`。
- 自测 124 项全过（含单文件 <3MB、百分比、meshopt 检查）。

## 2026-12-16 追加：可玩优先 + 右侧补墙 + 房间放大
用户反馈进游戏点沙发仍提示等加载、右侧敞开没墙、面积太小。
- 耗时剖析（Playwright 无头软件渲染）：优化前约 9.9s 加载屏才消失；大头不是解码，而是加载期仍全速渲染 3D（每帧长任务 500-600ms）抢 CPU，且百分比动画追赶慢导致完成后再等约 3.5s。
- 策略：核心家具（当前布局+已解锁）优先并行加载，映射 10%→70%，核心完成即进游戏（加载屏缩底部胶囊），其余 70%→100% 后台分批加载；全屏加载期暂停 3D 渲染，后台期半帧率渲染；点未加载家具自动优先加载并在完成后自动摆放，不再只弹提示。
- 实测：可玩约 0.5-2.3s（无头软件渲染口径，方差大；真机 GPU 渲染更快），全部完成约 5.4s，控制台无错误。
- 右侧补墙：俯视 DIY 为 1.35m 半高剖切墙（踢脚线+剖切压顶，壁炉靠墙，相机绕到墙后自动半透明不挡摆放）；第一视角全高墙带踢脚线石膏线，壁炉上方挂画。
- 房间放大：9.6×6.4m → 12.4×8.4m（宽+29% 深+31%），层高 3.4→3.6m；模板布局坐标摊开、窗户/挂画/壁炉/门位置同步，相机距离 11.2→16.2，第一视角碰撞范围随 RW/RD 自动扩大。
- 截图：docs/store/playtest/big-room-right-wall.jpg、big-room-fp.jpg；自测 128 项全过。

## 家具卡圆环进度（2026-12-16）
未加载完成卡片缩略图叠加 SVG 圆形进度环：排队中虚线转圈、搬运中 stroke-dashoffset 填充+环内百分比、完成 100% 淡出后重渲染无环；点卡优先加载 boosted 高亮且百分比动画加速。截图 docs/store/playtest/card-load-rings.jpg。

## 圆环进度紧急修复（2026-12-16，用户截图反馈）
- 根因：内嵌家具贴图为 WebP（`EXT_texture_webp` 且为 required），用户预览环境不支持 WebP，17 件带贴图家具全部抛 `WebP required by asset but unsupported`；无贴图的地毯/落地灯/电视/猫爬架正常，与截图完全吻合。Playwright Chromium 支持 WebP 故此前未暴露。且旧 `finishLoad` 无条件 `_ls.pct=100`，失败也显示红色 100%。
- 资产修复：21 件 GLB 重新打包，贴图改 JPEG 256px q78（绿植透明叶保留 PNG），量化+meshopt 不变；总量 1089KB→1195KB，单文件 2.37MB。自测新增「内嵌资产无 WebP」检查（解析每件 GLB JSON）。
- 进度状态机：每卡从 1% 起，rAF 按真实 elapsed 插值——排队缓升封顶 12%，加载按资产大小估算时长指数逼近封顶 95%，真实解析成功后以 55%/s 平滑扫到 100% 显示「搬到了」再移除圆环；不同卡因大小/速率/启动时刻进度各异。全局胶囊封顶 99%，等所有圆环走完才 100%。
- 失败：冻结在失败时百分比（≤95%，永不 100%），先自动重试一次（「自动重试中」），再失败显示红色「失败·点重试」，点卡从 1% 手动重试并自动摆放。加载并发降为核心 4 / 后台 2，减少主线程长任务造成的进度跳变。
- 验收（Playwright，禁用 WebP 模拟用户环境 + CPU 节流 3x）：21/21 加载成功、控制台无错误；间隔三帧 `ring-frame1-low.jpg`（5–9% 排队中）/`ring-frame2-mid.jpg`（85%/84%/12%/9% 混合）/`ring-frame3-high.jpg`（100%/100%/50%，全局 99%）。失败路径模拟：42% 失败→自动重试恢复；37% 最终失败冻结显示「37%/失败·点重试」→点卡从 1% 重试恢复（`ring-failed-retry.jpg`）。自测 137 项全过。

## 彻底兼容修复（2026-12-16，用户环境 JPEG 版仍全失败）
- 现象：贴图换 JPEG 后用户截图仍全部带贴图家具 1%「失败·点重试」，无贴图的地毯/落地灯正常。说明 WebP 不是（唯一）根因。
- 根因判断：失败与「有贴图」严格相关、且瞬间失败（冻结 1%）。新版 GLTFLoader 默认走 ImageBitmapLoader，用 `fetch(blob:)` 读内嵌贴图再 `createImageBitmap`；预览沙箱（opaque origin / CSP）拦截 blob: fetch，带贴图资产全灭，无贴图资产不受影响。meshopt/量化若出问题则无贴图件也会失败，故不是主因，但一并移除以彻底兼容。
- 资产：21 件 GLB 用 `blender/repack_plain_glb.py` 重打包为最朴素 glTF：无 extensionsUsed/extensionsRequired（emissive-strength 烘焙、ior/specular 丢弃）、POSITION float32、NORMAL int8 归一化、TEXCOORD_0 uint16 归一化（核心 accessor 类型，非量化扩展）、索引最小位宽、无贴图图元去 UV、贴图 ≤256px JPEG q72、8mm 保缝顶点聚类+退化三角形剔除。GLB 总量 4.19MB（原始）→2.31MB；单文件 3.90MB（<4MB）。MeshoptDecoder 脚本已从单文件删除。
- 加载路径双保险：GLTFLoader 强制 TextureLoader（禁用 ImageBitmapLoader）；游戏层 `plainGLB()` 把内嵌贴图 bufferView 改写为 data: URI 经 `<img>` 加载（与一直正常的卡片缩略图同路径），不再产生 blob: URL。
- 失败可见：加载失败时页面左下小字红框显示每件家具真实错误信息（`showLoadError`），成功后自动清除，方便用户截图反馈。
- 自测新增：21 件内嵌 GLB 逐件解析 JSON 断言无 extensionsRequired/extensionsUsed、单文件 <4MB、无 meshopt 解码器、data URI 改写与错误显示代码存在。141 项全过。
- 圆环百分比加每帧涨幅封顶：长解析任务饿死 rAF 后百分比不再跳变，始终肉眼可见地 1%→100% 扫过。
- 完整游玩通关验收（Playwright，禁用 WebP + 封 blob: 图片/fetch 模拟预览沙箱 + 无 meshopt 解码器，CPU 节流）：圆环采样 12–35%→53–76%→90–100% 动态递增，21/21 家具加载全出现；点沙发摆放/拖动/旋转、切 200㎡、开门第一视角 WASD 走动退出、寻宝挖到邻居、俯视打砸破坏度 6%、结算赎回倒计时与赎金到账、刷新后面积/布局/碎片金币完整恢复，全程控制台零错误。截图序列 `docs/store/playtest/plain-ring-{low,mid,high}.jpg` + `plain-01..11-*.jpg`。
- 游玩中发现并修复刷新丢布局 bug：面积非 100㎡ 刷新时 `applyArea` 在家具加载前 `persistLayout()` 把存档布局写成空数组；改为 placed 非空才持久化、desiredLayout 先于 applyArea 初始化、空布局回退默认模板。自测 142 项全过。

## 脚本二次注入防重入（2026-12-16，用户报错截图）
- 现象：加载停 10%，`Uncaught SyntaxError: Failed to execute 'replaceWith' on 'Element': Identifier 'floor' has already been declared`。源码中 `floor` 只声明一次，系预览环境以 replaceWith 在同一全局作用域二次执行脚本，顶层 const/let 重复声明。
- 修复：四段脚本全部 IIFE 块作用域隔离。加载器以 loader DOM 元素身份为 guard（同 DOM 二次注入跳过、DOM 被替换则重建）；Three.js/GLTFLoader 已存在则跳过；游戏主脚本以 bootEl（loader 元素）身份 guard，同 DOM 不重复初始化、DOM 替换后可在新作用域重新初始化，顶层声明不再冲突。
- 验收：Playwright 加载 100% 后将全部 4 段脚本同页二次注入两轮（appendChild + replaceWith 各一轮），`__ld.done=true/shown=100`、canvas 仅 1 个不重复初始化；随后背包、商城、寻宝探索中国地图、去我家省份下钻到广东选城市均正常，控制台零错误。截图 `docs/store/playtest/reinject-01-loaded.jpg`、`reinject-02-背包.jpg`、`reinject-02-商城.jpg`、`reinject-03-map.jpg`、`reinject-04-drill.jpg`。自测 286 项全过。
