# 游戏单文件分片

`src/index.html` 是运行和发布用的完整单文件。TapTap H5 ZIP 根层只放 `index.html`。

衣食住行112件新模型版（商城254件：衣物28/餐食28/日用32/出行24）：客厅样板房/三室一厅一厨一卫/三室两厅一厨一卫，各三档面积；房屋模型写实打磨（真实材质纹理/光影对比/AO/玄关飘窗阳台吊顶背景墙），去卡通去糖果色。

Windows 双击 `restore.bat`，Mac 或 Linux 运行 `sh src/parts/restore.sh`，即可还原 `src/index.html`。

修改单文件后运行 `node scripts/split_single_html.js` 更新四个分片。

## 还原校验

- 字节数 19,037,084
- SHA-256 `a127746298666ac8db07d5347a78b9710036e9d4096e4a9e1df7a71e704b0504`
