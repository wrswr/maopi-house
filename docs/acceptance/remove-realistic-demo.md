# 去掉写实 demo

- 日期：2026-12-22
- 背景：用户拍板去掉写实 demo。`demo/realistic.html` 是独立展示页，不在游戏主流程；其模型 `demo/realistic_furniture.glb` 被 `.gitignore` 的 `*.glb` 挡住从未入库，页面请求一直 404。

## 删除内容

- `demo/realistic.html`（写实样板间展示页）
- `blender/build_realistic_demo.py`（生成 demo 模型的建模脚本）
- 服务端路由：`GET /demo/realistic.html`、`GET /demo/realistic_furniture.glb`（`server/server.js`）
- 测试残留引用：`tests/qa-sync-f5.mjs` 中打开 realistic 页的一段、`tests/qa-fix-ab.mjs` 错误过滤中的 `realistic_furniture` 项

## 保留

- `demo/showcase.html` 全品类展厅及 `GET /demo/showcase.html` 路由，与 realistic 无耦合，保留。
- `tests/qa-realistic.mjs` 是主游戏写实化（去 AI 味）验收脚本，与 demo 无关，保留。
- 游戏单文件 `src/index.html` 本就无 realistic 引用（grep 0 处），主流程零改动，分片与交付文件内容不变。

## 验收方法

- `tests/qa-remove-realistic.mjs`：路由检查（/game 200、两个 realistic 路由 404、showcase 200、文件已删、游戏与服务端无 realistic 字样）+ 桌面真实点击主页（跳过新手、点商城、点背包）截图 `rm-realistic-*`，控制台零真实错误（已知角色/公寓 GLB 404 除外）。
- 自测 `tests/selftest.js`、接口 `tests/server-api.test.js` 不回归。

## 已知限制 / 修改注意

- 20 层公寓 `assets/building/apt20.glb` 与角色 GLB 仍被 gitignore 挡住未入库，与本次删除无关，仍需用户补推。
- 以后若要恢复写实展示，从 git 历史找回 `demo/realistic.html` 与建模脚本即可。
