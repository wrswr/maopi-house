# 正式服务端 v1 + 后台管理验收

## 职责
零依赖 Node 单服务（`server/server.js`）：账号、云存档、房屋布局、真人邻居、
地区真实人数、互看访问、留言板、打砸/夺取结算、经济参数下发、后台管理网页。
用户 Windows 本地双击 `server/start.bat` 部署测试，手机局域网可连。

## 入口
- 服务：`server/server.js`（Node 内置 http/crypto/fs，无第三方依赖）
- 后台：`server/admin.html`，浏览器打开 `/admin`
- 游戏页托管：`/game`（即 `src/index.html`）
- 启动：`server/start.bat`（Windows）/ `node server/server.js`
- 部署说明：`server/DEPLOY.md`
- 游戏端：档案页「服务器模式」开关（默认关=单机，失败自动降级）

## 数据
- `server/game-data.json`（gitignore，原子写：临时文件+改名）
- 表结构按关系库设计：users / houses / messages / raids / visits / config，
  迁 PostgreSQL 只换 loadDB/persist，接口层不动
- 首次启动自动迁移旧 mock `server/data.json` 账号（sha256 旧哈希登录时升级 scrypt）

## 接口与规则数值
| 接口 | 规则 |
|---|---|
| POST /register /login | 密码 scrypt 加盐哈希；重复注册 409；封禁 403 |
| POST /auth/taptap | 占位：未接入 501；TAPTAP_MOCK=1 时 code 模拟 openid |
| GET/PUT /cloud | 沿用 mock 语义，baseVersion 冲突 409 |
| PUT /house | 布局清单 ≤300 件；地址至少省市；防砸金/价值/介绍/装扮一并存 |
| GET /neighbors?prov&city | 真人房屋列表（排除自己/封禁），附地区真实人数 |
| GET /neighbors/random | 随机匹配，排除自己与保护期中 |
| GET /regions | 省/市真实户数聚合（与游戏内模拟热度分开标注） |
| GET /houses/:id | 布局清单下发，本地渲染（非服务端渲染） |
| POST /houses/:id/visit | 访问记录 |
| GET/POST /houses/:id/messages | 留言，敏感词过滤，单户上限 200 条 |
| DELETE /messages/:id | 作者或房主可删；后台可删任意 |
| POST /raids | 服务器校验：防砸金须打砸卡（事前放置规则不变）、扣卡、抵扣保留原样；无防砸金默认不赎回受损降级；clientRaidId 防重复；同目标冷却默认 300 秒；被砸保护默认 30 分钟 |
| GET /config | 公告、打砸卡掉率（默认 15%）、冷却/保护/战利品参数下发 |
| /admin/api/* | 口令登录（ADMIN_PASSWORD，默认 admin123 仅本地）；总览/玩家/房屋/留言审核/打砸记录/地区/封禁解封/公告与经济参数 |

新账号初始打砸卡 1 张（后台可改），测试充值不进服务端经济；
金币/碎片仍为本地经济，服务器只管打砸卡与结算战利品发放记录。

## 游戏端接入（最小改动）
- 档案页服务器模式：地址/账号/密码、注册/登录、上传房屋、真人邻居列表
- 邻居参观/打砸用对方真实布局渲染；留言走服务器；结算上报服务器校验
- 摆放/防砸金/搬家/改介绍后防抖自动同步房屋
- 配置下发：公告弹窗、抽卡打砸卡掉率按后台参数
- 默认关：单机模拟邻居照常；连接失败自动关开关降级单机，不黑屏

## 验收方法
```bash
node tests/server-api.test.js   # 接口全流程：注册A上传→B查邻居→留言→结算→后台删留言/封禁
node tests/qa-server.mjs        # 双账号真实游玩：注册→真人邻居→留言→打砸结算→后台核对→关开关回单机
node tests/selftest.js          # 游戏自测不回归
```
截图：`docs/store/playtest/srv-01..06*.jpg`

## 已知限制
- HTTP 明文、无速率限制、无账号找回：仅本地/局域网测试，公网须 HTTPS+改口令
- JSON 整库存储：适合本地与小规模，正式迁 PostgreSQL
- 金币/碎片/抽卡仍本地计算，服务器未做全经济校验（防作弊二期）
- 地图省份热力仍是模拟标注；真实人数在真人邻居页与后台地区统计
- TapTap 登录为占位，正式接入需 SDK 授权 code 换 openid
- 真机帧率/刘海未测（无头浏览器验收）
