# 游戏单文件分片

`src/index.html` 是运行和发布用的完整单文件。TapTap H5 ZIP 根层只放 `index.html`。

当前商城共 314 件商品，含 60 件春节装扮和三室户型用的厨卫模型。模板包含客厅样板房、三室一厅一厨一卫和三室两厅一厨一卫，各三档面积。房屋模型使用真实材质纹理、光影和 AO，包含玄关、飘窗、阳台、吊顶及背景墙。

Windows 双击 `restore.bat`，Mac 或 Linux 运行 `sh src/parts/restore.sh`，即可还原 `src/index.html`。

修改单文件后运行 `node scripts/split_single_html.js` 更新四个分片。

## 还原校验

- 字节数 18,851,276
- SHA-256 `c6bc472b0efb506051fa81c0111f56af45a1d2502d5d8f9e7ec1ce0427d12373`
