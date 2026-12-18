# 游戏单文件分片（最新版在这里）

最新多人在线 UI 版（含手机 UI 重排、底部坞收缩、全面自查优化、多人邻居通知） `src/index.html` 约 8MB，超过 GitHub 连接器单次推送上限，拆成 4 片存放在本目录。
**注意：GitHub 上直接看到的 `src/index.html` 是旧版本，不要拿那个试玩。** 先按下面还原，再打开还原后的 `src/index.html`。

## Windows（最简单）

双击本目录的 `restore.bat`，它会把 4 片拼回 `src/index.html`。然后双击 `src/index.html` 即可游玩，不需要开任何服务。

## Mac / Linux

```sh
sh src/parts/restore.sh
```

或手动拼接：

```sh
cat src/parts/index.part1.txt src/parts/index.part2.txt src/parts/index.part3.txt src/parts/index.part4.txt > src/index.html
```

## 校验

还原后文件大小应为 8,062,205 字节，SHA-256：

`ae68dbfc9f4a42dccc56bd74d6c7e6f906309d42d908769d9d3f288ab6af0e09`
