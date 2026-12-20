# 游戏单文件分片

`src/index.html` 约 8MB，超过 GitHub 连接器单次推送上限，拆成 4 片存放在本目录。**最新版在分片里**：远程 main `5192b22` + 在线上限 + UI打磨 + 电梯/探索修复 + 墙面修复 + 写实化 + 商城品类补齐51件（125件）+ 随机串门匹配弹窗修复 + 六套模板布置更新v2（新物件入模板/缩略图重拍）+ 拍照造家具单图深度浮雕模式+复杂照片质量门控整图降级+服务端AI抠图深度优先+生活纪念册简化弹窗（模式/样式/厚度默认隐藏/尺寸5档）+ 商城家具默认配色+2026流行色校准（沙发干邑棕/单椅鼠尾草橄榄/冰箱洗衣机云舞卡其/抱枕地毯边酒红/冷灰蓝转暖，48件缩略图同步）+ 电视液晶薄屏 + 品类形态补齐11件（136件）。

## Windows（最简单）

双击本目录的 `restore.bat`，它会把 4 片拼回 `src/index.html`。

## Mac / Linux

```sh
sh src/parts/restore.sh
```

或手动拼接：

```sh
cat src/parts/index.part1.txt src/parts/index.part2.txt src/parts/index.part3.txt src/parts/index.part4.txt > src/index.html
```

## 校验

还原后文件大小应为 9,594,016 字节，SHA-256：

`c8c9fc1043ff865212d6d3c61546ec5783fdd1e4bbdbd4777c287f6fe846f79c`
