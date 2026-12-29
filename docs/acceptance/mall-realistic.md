# 商城商品写实打磨验收（2026-12-24）

## 职责与入口
- 商城 142 件（136 件 + 厨卫 6 件）材质/细节写实化：去卡通、去模糊、去糖果色，优先大件高频（沙发/床/冰箱/洗衣机/电视/餐桌/柜类）。入口 `deblack(root,id)`（`finishLoad` 与 HD 升级 `upgradeToHdGlb` 共用，厨卫 fit 件此前跳过、现一并处理）。

## 根因（先查后改）
- 旧 `deblack` 把几乎所有材质 `roughness` 强制 ≥.78、`metalness=0`、`envMapIntensity=.35`：冰箱/洗衣机粉笔哑光、钢件（`steel` 不在豁免正则里）哑光、塑料小件无高光，一眼卡通。
- 贴图 `anisotropy=1`，斜看发糊。
- 918/1129 个面片无 UV，贴不上程序化纹理（强贴会黑），91/136 件无 baseColor 贴图纯平涂。
- 商城缩略图是旧管线预渲染图，材质改了卡面不变。

## 改法
- 材质分类 `mallMatClass(id, name, hasMap)`：玻璃/镜面 rough .07、屏幕 .16、金/铜 metal .8、钢/银 metal .72、陶瓷/石英 .24、布艺/毛绒 .95、木纹 .56、家电搪瓷（冰箱/洗衣机/空调/微波炉等）rough .3 + env .9、沙发/床品布面、柜桌木面 .52、注塑塑料小件 .46；有真实贴图的保留原 PBR 只钳制 .32–.92。
- 去糖果色：无贴图高饱和色降饱和 18–34%（玩具/灯带等保留鲜艳）；`slate/black/dark` 近黑材质抬到暖灰棕（用户不要黑色，屏幕/玻璃除外）；微波炉默认色由深绿改鼠尾草。
- 顶点色 AO `mallVertexAO`：贴地/朝下压暗、朝上放开 + 微变化破平涂（无 UV 也能给体积感）；法线平滑 `mallSmoothNormals` 只平滑 <50° 夹角，箱体 90° 棱角保留，曲面去面片感。
- 贴图去糊：全部 map/normal/roughness/metalness 贴图 `anisotropy` 拉到设备上限（≤16），baseColor 设 sRGB。
- 接触阴影 `addContactShadow`：落地家具贴地一圈柔和暗影（地毯/墙面件除外，射线不拾取），解决"飘在地板上"；HD 模型换装后重加。
- 空调室内机程序化材质改搪瓷光泽 + sRGB 转 linear。
- 缩略图全量重渲 142 件（`tests/regen-mall-thumbs.mjs --write`，现按目录自动取全部 id、用 `spawn` 渲染含接触阴影、带主场景环境贴图、三点布光、176px）；此前厨卫件无缩略图槽的已补。
- 试错记录：第一版把 `DEFAULT_COLORS` 转 linear + 强 AO + 纯金属，沙发/冰箱/微波炉近黑（违反不要黑色），已回退为旧管线调色 + 柔和 AO + 金属度封顶 .72。
- 试错记录 2：法线平滑第一版整面变黑——GLB 法线是 int8/int16 归一化属性，写入 0.x 浮点被截断成 0；已按量程（127/32767）缩放读写，并用原始法线快照避免边读边写污染。改法线代码前先查 `geometry.attributes.normal.array` 类型。

## 验收
- `node tests/qa-mall-realistic.mjs` 真实点击：大件布局房间、点商城、点餐厨分类、回房间、手机竖屏房间+商城；断言接触阴影（沙发/冰箱有、地毯无）、顶点 AO、冰箱搪瓷 rough<.45、电视屏幕 glossy、贴图 anisotropy≥8、控制台零错误（已知角色/公寓 GLB 404 除外）。截图 `docs/store/playtest/mall-realistic-*.jpg`，基线对比 `mall-realistic-before-*.jpg`。
- 自测含 `mall realistic materials vertexAO contact shadow` 检查。
- `__mallPolish()` 可查增强件数/材质数/顶点 AO 面片数/平滑面片数。

## 已知限制（诚实边界）
- 仍是低模 GLB：无 UV 的 918 个面片没有真实纹理细节，靠材质光泽+顶点 AO+接触阴影撑写实感，近看仍是游戏画面，到不了照片级；真写实需换带 PBR 贴图的高模资产管线（HD 30 件服务端按需加载是现有升级路）。
- 双人床是绿色碎花 daybed 模型、体量偏大，与写实方向不完全一致，换模型需新资产。
- 无头 SwiftShader 截图比真机更糊；真机帧率/手感未测。顶点 AO 在加载期逐件计算，低端机首载略增（142 件分批后台加载，核心件优先）。
- 修改注意：新商品材质命名尽量带语义（wood/fabric/steel/glass/screen/ceramic），分类靠名字+id；不要再把 roughness 全局钳到 .78 以上；缩略图改材质后跑 regen 脚本重渲。
