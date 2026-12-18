# 游戏单文件分片

最新版 `src/index.html`（远程 b374c01 实时碰面/聊天面板/登录云端恢复/4 套 GLB 角色款式 + 档案四 Tab）约 8.14MB，GitHub 上 `src/index.html` 即最新全量版，可直接用；本目录 4 片是同一文件的分片备份，拼接后与 `src/index.html` 完全一致。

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
