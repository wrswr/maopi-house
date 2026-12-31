# 回归修复验收（2026-12-31）

职责：修复回归审查发现的 7 类问题——服务器 HD 模型双重缩放、模板 52 件出界/重叠、
PHYS 占地与模型不符、第三人称相机穿内墙、武打 auto 顶障碍无限推墙、模板卡/横屏底栏
UI 溢出裁切、过期 QA 脚本。入口均为现有系统，无新增玩法。

## 根因与改法

1. **HD 双重缩放（P1）**：`proto[id]` 已带 `root.scale=item.scale`，`spawn()` 克隆后
   `obj.scale` 仍为 catalog scale；`upgradeToHdGlb()` 按 proto 世界尺寸缩放 HD 模型再挂到
   带 scale 的 obj 下，scale 乘两次（tv×1.7、bed×1.25、plant×1.3、wardrobe2×0.72 等
   31 件 scale≠1）。改法：HD 本地缩放与居中/贴地偏移都除以父级 obj.scale，实测尺寸回到
   GLB×catalog scale。连带修：接触阴影按世界尺寸建平面再挂带 scale 的 obj 下同样二次放大，
   改为 obj 本地坐标建影；`spawn/scaleSel` 缩放语义统一为 `obj.scale=baseScale×scaleVal`
   （旧写法 scaleVal≠1 时冲掉 catalog scale）；`fpCollide` 占地封顶只乘用户 scaleVal，
   不再乘 catalog scale。
2. **模板 52 件出界/重叠（P2）**：模板坐标先 ×1.45/×1.38 再按面积同比缩放、固定 0.4m
   边距钳制，家具尺寸不随面积缩小，小面积档必然出界重叠。改法：新增
   `fitLayoutEntries()`——地面件按自身 footprint（PHYS foot×catalog rotY×条目旋转×用户缩放
   的旋转 AABB）钳进房间（边距 0.05m），再迭代分离（目标间隙 0.035m、最多 300 轮、
   沿穿透较小轴推开、大件少动小件多动）；地毯/瑜伽垫/灯带/门垫、宿主堆叠件、y≥0.22
   高处件不参与分离，堆叠件递归跟随宿主总位移。`scaleLayout()` 与 `applyArea()` 共用。
   另修模板坐标：抱枕宿主改沙发、毛绒改坐床上、冰箱/绿植内收、双人床 x 内收。
3. **PHYS/模型**：plant foot 0.36×0.36（花盆底座）→0.78×0.74（叶冠 0.91×0.86 的约
   四分之三，留穿叶余地）；tv foot 宽 0.73（底座）→1.02（模型宽 1.05）；
   floor_lamp 0.30→0.44；shoe_cabinet 深 0.62→0.40；wall_art foot 深 0.06→0.07。
   poster/wall_art 模型深 0.40/0.34 的根因是挂钩圆锥未压扁穿出板面约 18cm：
   资产与内嵌 base64 同步压扁（poster mount 节点 z scale 0.12；wall_art 两圆锥顶点
   z 按 0.02+(z-0.02)×0.12），修复后深约 0.060/0.071m，与 foot 对齐。
   注意：`*.glb` 被 .gitignore 排除（服务器分发），本地 assets 已修，部署服务器时须同步
   poster.glb/wall_art.glb；单文件内嵌版已随 src/index.html 入库。
4. **第三人称相机穿内墙（P2）**：旧代码只钳外墙。新增内墙遮挡：对
   `layoutSegsWorld()` 每段墙 AABB 膨胀 0.18m，对「目标→期望相机位」线段做 slab 求交，
   撞墙沿线缩距到 max(0.12, tHit×0.92)；门洞是墙段缺口，穿门洞不误挡。仅三户型、
   非 enter 阶段生效。
5. **武打 auto 无限推墙（P2）**：新增 `setFpAuto()` 统一目标/计时；进展跟踪（距离改善
   >0.04m 才清零 stuck），stuck>1.4s 或总时长>7s 取消 auto 并清 swingQueue；
   目标家具 ≤1.9m 时提示「够得着了，直接挥锤！」并挥锤，否则提示
   「够不着那件家具，路被挡住了，换个角度再砸」。到达条件放宽为距目标点<0.12m 或
   距家具≤1.75m 且距目标点<0.45m。
6. **UI**：三室模板卡去掉内联 19px 大字，改 `.tplArt` 类（58px 高/15px 字/居中/断行）；
   竖屏卡宽 88px、tplArt 48px/13px、标题允许换行；横屏（高≤520px）dock 不收缩、
   cards 顶对齐隐藏纵向溢出、tplArt 24px/11px，底栏卡片不再裁切。
7. **QA 脚本过期**：qa-collision 按现 UI 重写（三户型空户型真实点击套用、110㎡ 坐标、
   门边/内墙/家具间隙/桌挡/墙挂件）；qa-character 先关欢迎弹窗并点「装扮」Tab 再点色板；
   qa-ui-polish/qa-mobile-ui/qa-fresh-play 关欢迎弹窗（fresh-play 另修装扮 Tab 与
   「三人沙发」现名）；qa-mall-realistic 阈值 enhanced≥130 改 ≥20（按需加载后只解析
   核心件+HD，不再全量增强）。`__maopi.collision().doorWidth` 1.05→0.9（现门宽），
   新增调试 API `phys/segs/setFpAuto`。自测旧断言同步新数值并加 7 项回归断言。

## 验收方法与结果

（数字以本次运行输出为准，见提交信息；截图在 docs/store/playtest/regr-*.jpg 等，
未带入提交。）

- 自测：`node tests/selftest.js` 767 pass 0 fail。
- 回归 QA：`node tests/qa-regression-fix.mjs` 真实点击+几何审计（模型包围盒排除
  contactShadow/hitProxy），全部断言通过（末尾横屏截图一步因无头渲染极慢撞 900s
  外层超时，断言本身已输出 PASS）：HD 六件尺寸与 proto 逐项一致（tv 1.054×0.765×0.299、
  bed 2.466×1.409×1.068、plant 0.911×1.095×0.857、wardrobe2/coffee_table/sofa 同）；
  模板三档各 52 件、无出界，重叠面积 100㎡ 0.026 / 80㎡ 0.032 / 60㎡ 0.027㎡
  （均为床边绿植叶冠 AABB 与床/书架的贴边，修复前含影审计 5.90/8.25/12.26㎡）；
  poster 深 0.060m、wall_art 深 0.071m；内墙相机 z=-1.69 停在玩家侧（墙 z=-1.6），
  门洞方向相机 z=0.55 可穿；auto 卡住取消并提示「够得着了，直接挥锤！」；
  竖屏三张模板卡 art/title 溢出 0、无重叠，横屏 dock bottom=390=视口高、卡片不裁切。
- qa-collision 22 pass 0 fail（真实点击三户型套用、进屋走三道门/内墙挡/0.52m 家具间隙/
  餐桌挡/墙挂件不挡、手机竖屏进屋；控制台零错误，另有既知 pet.glb 404 单列）。
- qa-mall-realistic 14/14（enhanced=32≥20，控制台零错误，既知 GLB 404 除外）。
- qa-mobile-ui：竖屏全程+横屏至地图预览 6 项断言全 PASS、0 FAIL，但无头渲染极慢，
  1200s 外层超时未跑完横屏进屋与桌面段——如实记为未跑完，非断言失败。
- qa-character / qa-ui-polish / qa-fresh-play：脚本已更新（关欢迎弹窗/装扮 Tab/现名），
  本次未运行（单脚本无头耗时 7-20 分钟，优先 collision+mobile+mall+回归+loader）。
- 预览 iframe loader 回归 `tests/qa-loader-resizeobserver.mjs` 5/5。
- 截图目检：桌面模板 60㎡（家具不出界、模板卡文字完整）、内墙相机（不穿墙）、
  手机竖屏模板页（长户型名两行完整显示）、横屏首页底栏（卡片完整不裁切）。

## 已知限制 / 未测

- 未测真机：以上均为无头 Chromium（SwiftShader）+ 设备模拟，手机手感/帧率待真机确认。
- plant foot 取叶冠约四分之三，与模型包围盒仍差约 0.13m（有意：叶尖可穿）。
- 模板 fit 只保证地面件 AABB 不重叠/不出界；旋转件 AABB 比真实轮廓大，个别贴合
  可能留小缝，属保守取向。
- HD 资产 GLB 不入库：服务器部署需同步 poster/wall_art 两个资产文件。
- 本次只本地提交，未 push；远程仍为 2286d4e。
