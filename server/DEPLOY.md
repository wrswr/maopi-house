# 《开局一间毛坯房》服务端本地部署说明

零依赖 Node 服务：一个进程同时提供游戏接口、后台管理、游戏网页。
不用装数据库，不用 `npm install`，数据存一个 JSON 文件。

## 架构一览

```
玩家手机/浏览器 ──HTTP──> server/server.js（零依赖 Node）
                            ├─ /game          游戏网页（src/index.html）
                            ├─ /admin         后台管理网页
                            ├─ /register /login /auth/taptap   账号（密码 scrypt 加盐哈希）
                            ├─ /cloud         云存档（版本号冲突 409，沿用 mock 语义）
                            ├─ /house         上传房屋布局清单（家具坐标小数据）
                            ├─ /neighbors     真人邻居列表 / 随机匹配
                            ├─ /regions       省/市真实玩家人数
                            ├─ /houses/:id    互看布局 / 访问记录 / 留言板
                            ├─ /raids         打砸/夺取结算（服务器校验防砸金/打砸卡/冷却/保护期）
                            ├─ /config        经济参数下发（后台可改）
                            └─ /admin/api/*   后台接口（口令登录）
                          数据 → server/game-data.json（原子写，结构预留迁 PostgreSQL）
```

互看原理：服务器只存布局清单（家具 id + 坐标，几 KB），别人打开你的家时
服务器下发清单，他本地用同一套家具模型渲染——不是服务端渲染。

## Windows 本地启动（推荐）

1. 装 Node.js LTS：https://nodejs.org （装一次即可）
2. 双击 `server/start.bat`
3. 浏览器打开：
   - 游戏：http://127.0.0.1:8787/game
   - 后台：http://127.0.0.1:8787/admin （口令默认 `admin123`）

改端口/口令：启动前在命令行设环境变量再跑，或改 start.bat 里的值：

```bat
set PORT=9000
set ADMIN_PASSWORD=换成你的强口令
server\start.bat
```

Mac / Linux：`node server/server.js`（环境变量同上）。

## 手机局域网测试

1. 电脑和手机连同一个 Wi-Fi
2. 电脑查局域网 IP（Windows 命令行 `ipconfig`，找 IPv4 地址，如 192.168.1.10）
3. 手机浏览器打开 `http://192.168.1.10:8787/game`
4. 游戏里点档案 → 服务器模式，地址填 `http://192.168.1.10:8787`，注册登录
5. 另一台手机/电脑注册第二个账号，点「真人邻居」就能互看、留言、打砸

Windows 防火墙首次可能弹窗，选「允许访问」（专用网络）。

## 游戏端怎么开服务器模式

默认关 = 单机模拟邻居，照常玩。档案页 → 服务器模式：
填服务器地址 → 注册/登录 → 自动上传房屋 → 「真人邻居」列表互看互砸。
连不上服务器会自动降级单机，不黑屏、不丢本地进度。

## 数据文件与备份

- 数据：`server/game-data.json`（账号、房屋、留言、打砸记录、配置）
- 备份：复制这个文件即可；恢复：停服后把备份改回这个名字再启动
- 重置：停服后删掉它再启动（首次启动会自动迁移旧 mock 的 `server/data.json` 账号）
- 已加入 .gitignore，不会误提交到 GitHub

## 安全提醒（重要）

- 后台默认口令 `admin123` **仅限本地测试**。只要服务能被别人访问，
  必须用环境变量 `ADMIN_PASSWORD` 改强口令。
- 本地版是 HTTP 明文，局域网测试没问题；**不要直接把未加 HTTPS 的服务暴露公网**。
  正式上线：云服务器 + 域名备案 + HTTPS 反向代理（Nginx/Caddy）+ 改口令，
  数据层再迁 PostgreSQL（表结构已按关系库预留，接口不用改）。
- 密码已 scrypt 加盐哈希存储，不存明文；但本地版无速率限制、无账号找回，
  公网前要补。

## TapTap 登录（占位）

`POST /auth/taptap {code}` 已预留：正式版用 TapTap SDK 授权 code 在服务器换
openid 建号发 token。本地联调设环境变量 `TAPTAP_MOCK=1` 后 code 直接模拟 openid。

## 测试

```bash
node tests/server-api.test.js   # 接口全流程 32 项（注册→邻居→留言→结算→后台）
node tests/qa-server.mjs        # 游戏端双账号真实游玩验收（需本机 Chromium）
```

## 可选：AI 拍照浮雕（抠图 + 深度）

拍照造家具的深度浮雕优先走服务端 AI：rembg `u2netp` 抠图 +
Depth-Anything-V2-Small 量化深度，CPU 推理约 3–5 秒/张。
主服务仍零依赖，AI 是独立 Python worker，没装也不影响游戏
（自动降级本地启发式浮雕/整图浮雕）。

安装（电脑上做一次）：

```sh
pip install onnxruntime pillow numpy
python3 server/download-ai-models.py   # 模型约 43MB，下载到 server/ai-models/（不入 git）
node server/server.js
```

Windows：`pip install onnxruntime pillow numpy` 后
`python server\download-ai-models.py`，再双击 `server\start.bat`；
若 `python3` 命令不存在，启动前设 `AI_PYTHON=python`。
关闭 AI：设环境变量 `AI_RELIEF=0`。

接口：`POST /api/photo-relief-ai`（body `{imageDataUrl}`，返回 mask/depth
灰度图 data URL）；`GET /api/photo-relief-ai/health` 查模型是否就绪。
模型来源：u2netp 来自 danielgatis/rembg GitHub release（4.6MB）；
Depth-Anything-V2-Small 量化 ONNX 来自 onnx-community Hugging Face
（0.2MB + 38.4MB 外置权重）。公网部署注意：该接口未做账号鉴权，
只有限流，正式上线应加登录校验与图片内容审核。
