# 皮肤资产管线与压缩

## 职责
Blender 成品房间导出 GLB 并压缩到手机可运行预算。

## 入口
`blender/build_room.py` 建模脚本；资产登记 `assets/README.md`；温馨小窝源 GLB `assets/skins/cozy_home.glb`，手机版产物 `assets/skins/cozy_home_mobile.glb`（`*.glb` 被 `.gitignore` 忽略，走服务器分发，不进 git）。

## 规则与数值
- 源文件保留高模与高清贴图，后续可升级照片级；出包压缩。
- 预算：单套 GLB 5–8MB、可见面≤30万、贴图 1K 为主。
- 温馨小窝 V10 原始 GLB 52MB/65万面；Blender 减面规则与贴图规则见 `docs/TECHNICAL_PLAN.md` 第10节（叶片/石子保留7%、大件分档保留30%/40%/55%、小物件不动；大面积贴图1024、小物件颜色图512、法线/粗糙度/ARM 256），产物 `room-v10-mobile.glb` 9.4MB/约18.7万面。注意仓库内 `cozy_home.glb` 与该文件不是同一文件：13,937,304 B（13.94MB）、319,390 三角面（按节点计）、87 张贴图全为 512×512（贴图字节 3,092,386 B）。
- 2026-12-15 用 gltf-transform 4.5.1 进一步压缩（本机无 Blender CLI，未走 Blender 二次减面）。定版命令：

  ```bash
  npx -y @gltf-transform/cli optimize assets/skins/cozy_home.glb assets/skins/cozy_home_mobile.glb \
    --compress quantize --texture-compress webp --texture-size 512 \
    --flatten false --join false --instance false --palette false \
    --simplify true --simplify-ratio 0.85 --simplify-error 0.001
  ```

  `--flatten/--join/--instance/--palette false` 是硬约束：不合并节点/网格/材质调色板，保住可破坏部件的节点命名与逐节点打砸/夺取。
- 定版结果：5,911,108 B（5.91MB / 5.64MiB，-57.6%），277,307 三角面（-13.2%，已进≤30万预算）；节点 160 个、网格节点 137 个、节点名与源文件逐一一致；存储网格 137→79、材质 77→43（dedup/prune 合并重复与纯色贴图）；贴图 86 张 WebP 512×512、1,841,842 B（-40.4%）；场景包围盒与源文件一致（量化误差内）。`gltf-transform validate` 无 error，仅剩源文件既有的切线空间 warning（79 处，源文件同类 146 处）。
- 同设置对照（均 `--texture-compress webp --texture-size 512`、不 flatten/join/instance/palette）：不减面 quantize+WebP 6,415,152 B / 319,390 面；meshopt+WebP 3,672,264 B；Draco+WebP 2,968,244 B。后两者更小，但需加载端额外接 MeshoptDecoder / DRACOLoader（及 wasm），当前未接，故定版选无需额外解码器的 quantize+WebP；KTX2 本次未采用/未验证（需 transcoder，且 WebP 已达预算）。
- 皮肤服务器按需下载，首包只带毛坯房与温馨小窝。

## 验收步骤
Blender 打开源文件渲染核对；导出 GLB 查体积与面数；引擎加载测帧率。本次已做：体积/面数/节点名/包围盒核对与 `gltf-transform validate`。未做：引擎实际加载、真机帧率、与源文件并排视觉对比——接入加载器后补做，不得以本次数字代替。

## 已知限制
- 定版产物 `extensionsRequired` 含 `EXT_texture_webp`、`KHR_mesh_quantization`、`KHR_texture_transform`，加载器须支持这三项（接入时确认版本）。`src/index.html` 现未检出 GLTFLoader/DRACOLoader/MeshoptDecoder/KTX2Loader 字样，即当前页面尚未加载任何 GLB，换文件本身不会生效，须先接加载器。
- 画质取舍：simplify ratio 0.85、error 0.001（网格尺寸的0.1%）为统一误差上限，没有 V10 Blender 规则里“小物件不动”的逐件豁免，叶片/石子/小物件同样参与减面；位置/法线量化为 i16，3 处 TEXCOORD_0 因超出 [0,1] 跳过量化保留 f32；贴图由 JPEG/PNG 二次有损转 WebP（分辨率不变，法线/粗糙度图同样转码），细看可能有轻微色带/法线误差。源 GLB 与高模源文件保留，不满意可改 ratio/error 或换 Draco 版重出。
- GLB 二进制不进 git 快照推送，资产走服务器分发；`cozy_home_mobile.glb` 只存在于本地/服务器，克隆仓库拿不到。

## 修改注意事项
可破坏部件命名固定；换高清版只换资源包，皮肤 id 与碎片记录不变。重跑压缩时不得去掉 `--flatten false --join false --instance false --palette false`，否则节点合并会破坏逐部件打砸；改 simplify/量化/WebP 参数后须重测体积、面数、节点名与 validate，并补视觉对比。
