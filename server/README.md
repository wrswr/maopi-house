# 服务端（正式版 v1 + 后台）

正式服务端已上线本地版：双击 `start.bat` 或 `node server/server.js`，
游戏 http://127.0.0.1:8787/game ，后台 http://127.0.0.1:8787/admin 。
完整部署/架构/安全说明见 [DEPLOY.md](DEPLOY.md)，验收见
`docs/acceptance/server-admin.md`。下方 mock 说明保留作历史参考，
新服务兼容 mock 的注册/登录/云存档接口并自动迁移旧账号。

---

# 本地登录/云存档测试（不用发布就能测）

游戏现在是游客模式 + 本机存档。登录留存不用等发布，本地三件套就能测全：

1. **游戏内测试面板**：打开游戏加 `?test=1`（或连点左上角游戏名 5 次）
2. **mock 服务器**：本目录 `mock-auth-server.js`，Node 零依赖
3. **双设备模拟**：测试面板里 A/B 槽位切换，或两个浏览器 profile

## 启动 mock 服务器

```bash
node server/mock-auth-server.js        # 默认 http://127.0.0.1:8787
PORT=9000 node server/mock-auth-server.js
curl http://127.0.0.1:8787/health     # {"ok":true,...} 即通
```

账号与云存档存在 `server/data.json`（已 gitignore，删掉即重置所有测试账号）。

接口（正式版服务器沿用同一套，游戏端不用改）：

| 接口 | 说明 |
|---|---|
| `POST /register` `{account,password}` | 注册并返回 token |
| `POST /login` `{account,password}` | 登录返回 token |
| `GET /cloud`（Bearer token） | 下载云存档 `{save,version,updatedAt}` |
| `PUT /cloud` `{save,baseVersion,force}` | 上传；baseVersion 与云端不一致返回 409 冲突 + 云端存档 |
| `GET /health` | 连通测试 |

## 双设备互测步骤（测试面板 A/B 槽位，最快）

1. 打开 `src/index.html?test=1`，测试面板点「连通测试」确认服务器通
2. 设备槽位保持 **A**，账号填 `testA` 密码 `123456`，点「注册」
3. 关面板，改昵称/摆家具/去邻居家串门，再开面板点「上传」
4. 点「账号B设备」——页面刷新成一台干净设备（本地存档独立）
5. 面板里同账号 `testA` 点「登录」→「下载恢复」，页面刷新
6. 核对：昵称、家具布局、金币都和 A 一致 = 云存档通
7. 点「制造冲突」：用旧版本号上传，游戏弹冲突框，选云端或本机各试一次
8. 时间加速：`+8小时` 后点「结算离线收益」看弹窗；`+1天` 后打开签到领下一天
9. TapTap 模拟：点「登录成功/失败」看档案同步与游客兜底
10. 「清存档重开」只清当前槽位，另一槽位不受影响

## 双浏览器 profile 互测（更接近真机）

Chrome 两个 profile（或普通窗口 + 无痕窗口）各打开游戏 `?test=1`，
一个当设备 A、一个当设备 B，重复上面 2–6 步。localStorage 按 profile 隔离，
和两台手机的行为一致。手机真机测：电脑起服务器后，手机连同一 Wi-Fi，
面板里服务器地址改成 `http://电脑局域网IP:8787`。

## 正式版（二期）怎么接

- TapTap 登录：TapTap SDK 授权拿到 openid，服务器用 openid 建账号发 token，
  游戏端把测试面板的注册/登录换成 SDK 回调，后面云存档接口不变
- 云存档：同一套 `/cloud` 接口上正式服务器（HTTPS + 数据库），
  上传时机：关键操作后防抖上传 + 退出时上传；冲突以版本号判定，弹框让玩家选
- 游客转正：游客本地存档在首次登录时上传绑定账号，不丢进度
- 地区人数：二期服务器按账号存，省份热力换真实数据接口；交流只有在线常用语，不存档
