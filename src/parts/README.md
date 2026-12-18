# 游戏单文件分片

最新版 `src/index.html`（远程 b374c01 实时碰面/聊天面板/登录云端恢复/4 套 GLB 角色款式 + 档案四 Tab）约 8.14MB，超过 GitHub 连接器单次推送上限，最新版在本目录 4 片里。**注意：GitHub 上直接看到的 `src/index.html` 是合并前的 b374c01 版（无档案 Tab），不要直接拿那个试玩/部署。** 先按下面还原拼回 `src/index.html`，再打开或启动服务端。

## 还原（Windows）

双击本目录的 `restore.bat`，它会把 4 片拼回 `src/index.html`。

## 还原（Mac / Linux）

```sh
sh src/parts/restore.sh
```

或手动拼接：

```sh
cat src/parts/index.part1.txt src/parts/index.part2.txt src/parts/index.part3.txt src/parts/index.part4.txt > src/index.html
```

## 校验

还原后文件大小应为 8,138,762 字节，SHA-256：

`6eb16ca0d87ac92e8567a969dc6987bc226d5bc800eedf81a1b3df2c40da9138`
