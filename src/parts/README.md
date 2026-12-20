# 游戏单文件分片

`src/index.html` 约 8MB，超过 GitHub 连接器单次推送上限，拆成 4 片存放在本目录。**最新版在分片里**：远程 main `5192b22` + 在线产出每日上限 + UI 全屏打磨 + 电梯开关/探索修复 + 墙面更换修复 + 写实化去AI味。GitHub 上直接看到的 `src/index.html` 是 `5192b22` 旧版，拉代码后先按下面方式还原分片再启动。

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

还原后文件大小应为 8,240,847 字节，SHA-256：

`4a32dcada8b6084c60a20101a2dec0419d97b4a5d625adc95c3c2bf01a29ec5d`
