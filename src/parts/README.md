# 游戏单文件分片

`src/index.html` 是运行和发布用的完整单文件。TapTap H5 ZIP 根层只放 `index.html`。

本地版本已合并远程 `8dde6bf` 的地毯、双指缩放、碰撞、恩怨簿及春节活动更新，并保留方案 B 空房和厨卫商品。

Windows 双击 `restore.bat`，Mac 或 Linux 运行 `sh src/parts/restore.sh`，即可还原 `src/index.html`。

修改单文件后运行 `node scripts/split_single_html.js` 更新四个分片。

## 还原校验

- 字节数 14,127,501
- SHA-256 `58112aa3c6db59b2e14a1e9aa22347c404223807088056b38b646853da875b42`
