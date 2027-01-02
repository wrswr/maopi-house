// 《开局一间毛坯房》正式服务端 v1 —— 零依赖 Node（http/crypto/fs 内置模块）
// 本地部署：node server/server.js  或双击 server/start.bat
// 环境变量：PORT(默认8787) HOST(默认0.0.0.0 方便局域网手机测)
//           ADMIN_PASSWORD(后台口令，默认 admin123 仅限本地，公网必须改)
//           DATA_FILE(数据文件，默认 server/game-data.json)
//           TAPTAP_MOCK=1 时 /auth/taptap 用 code 模拟 openid（仅本地联调）
//           AI_RELIEF=0 关闭可选 AI 抠图+深度 worker（默认开，装不上自动降级）
//           AI_PYTHON 指定 Python 命令（默认 python3，Windows 可设 python）
// 数据层：JSON 文件整库读写，表结构按关系库设计（users/houses/raids/visits），
//         迁 PostgreSQL 时把 loadDB/persist 换成 SQL 即可，接口层不动。
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const { spawn } = require('child_process');

const PORT = +(process.env.PORT || 8787);
const HOST = process.env.HOST || '0.0.0.0';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'admin123';
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, 'game-data.json');
const GAME_FILE = path.join(__dirname, '..', 'src', 'index.html');
const ADMIN_FILE = path.join(__dirname, 'admin.html');
const CUSTOM_DIR = path.join(__dirname, '..', 'assets', 'custom');
fs.mkdirSync(CUSTOM_DIR, { recursive: true });
// 读取本地 server/.env（不入 git）
try {
  const envFile = path.join(__dirname, '.env');
  if (fs.existsSync(envFile)) {
    fs.readFileSync(envFile, 'utf8').split(/\r?\n/).forEach(line => {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
    });
  }
} catch (e) {}
const TRIPO_API_KEY = process.env.TRIPO_API_KEY || '';
const TRIPO_API_BASE = (process.env.TRIPO_API_BASE || 'https://api.tripo3d.com/v2/openapi').replace(/\/$/, '');

async function tripoImageToGlb(imgBuf, ext, outGlbPath) {
  if (!TRIPO_API_KEY) throw new Error('服务端未配置 TRIPO_API_KEY（请在 server/.env 中填写）');
  const headers = { Authorization: 'Bearer ' + TRIPO_API_KEY };
  const fd = new FormData();
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg';
  fd.append('file', new Blob([imgBuf], { type: mime }), 'photo.' + ext);
  const upRes = await fetch(TRIPO_API_BASE + '/upload', { method: 'POST', headers, body: fd });
  const upJson = await upRes.json().catch(() => ({}));
  if (!upRes.ok || upJson.code !== 0 || !upJson.data || !upJson.data.image_token) {
    throw new Error('Tripo 上传图片失败：' + (upJson.message || upRes.status));
  }
  const taskRes = await fetch(TRIPO_API_BASE + '/task', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'image_to_model',
      file: { type: ext === 'jpeg' ? 'jpg' : ext, file_token: upJson.data.image_token },
      face_limit: 8000,
      pbr: true
    })
  });
  const taskJson = await taskRes.json().catch(() => ({}));
  if (!taskRes.ok || taskJson.code !== 0 || !taskJson.data || !taskJson.data.task_id) {
    const msg = taskJson.message || String(taskRes.status);
    if (taskJson.code === 2010 || /credit|balance|insufficient|余额/i.test(msg)) {
      throw new Error('Tripo3D 账户余额不足（当前 ¥0.00），请先到 https://developers.tripo3d.com/zh/billing 充值后再试');
    }
    throw new Error('Tripo 创建 3D 任务失败：' + msg);
  }
  const taskId = taskJson.data.task_id;
  for (let i = 0; i < 45; i++) {
    await new Promise(r => setTimeout(r, 2500));
    const pRes = await fetch(TRIPO_API_BASE + '/task/' + encodeURIComponent(taskId), { headers });
    const pJson = await pRes.json().catch(() => ({}));
    const st = pJson.data && pJson.data.status;
    if (st === 'success') {
      const out = pJson.data.output || {};
      const modelUrl = out.pbr_model || out.model || out.base_model;
      if (!modelUrl) throw new Error('Tripo 任务完成但未返回 GLB 链接');
      const gRes = await fetch(modelUrl);
      if (!gRes.ok) throw new Error('下载 GLB 失败：HTTP ' + gRes.status);
      const ab = await gRes.arrayBuffer();
      fs.writeFileSync(outGlbPath, Buffer.from(ab));
      return true;
    }
    if (st === 'failed' || st === 'cancelled' || st === 'banned' || st === 'expired') {
      throw new Error('Tripo 生成失败：' + st);
    }
  }
  throw new Error('Tripo 生成超时，请稍后重试');
}

// ---------- 数据层 ----------
const DEFAULT_CONFIG = {
  announcement: '',
  smashCardRate: 0.15,        // 抽卡出打砸卡概率（下发游戏端）
  raidCooldownSec: 300,       // 同一攻击者对同一目标的冷却
  protectMinutes: 1440,       // 被砸后保护期（24小时）
  lootCoinRate: 0.5,          // 防砸金抵扣比例下限系数（实际按破坏度）
  lootFragBase: 4, lootFragMax: 20,
  starterSmashCards: 1,       // 新账号初始打砸卡（体验突破用，非测试充值）
  bountyFeeRate: 0.1,         // 玩家悬赏手续费率（发布时预付，赏金+手续费）
  bountyTtlHours: 24,         // 玩家悬赏挂单时长（小时）
  bountyMinReward: 100,       // 玩家悬赏赏金下限（金币）
  bountyMaxReward: 100000,    // 玩家悬赏赏金上限（金币）
};
let db = null;
function freshDB() {
  return { version: 1, users: {}, tokens: {}, houses: {}, raids: [], visits: [], bounties: [], tracks: [], notifications: [], meta: { nextPublicSeq: 10000001 }, config: { ...DEFAULT_CONFIG } };
}
// 永久唯一ID: 服务端按注册顺序发放 MH+8位序号, 写进账号记录后终身不变,
// 搬家/改名/换设备登录都不变, 序号只增不复用(注销/封禁也不回收)。
function ensurePublicIds() {
  if (!db.meta || typeof db.meta !== 'object') db.meta = {};
  let next = Math.max(10000001, Math.floor(+db.meta.nextPublicSeq || 0));
  const seen = new Set();
  for (const u of Object.values(db.users)) {
    const m = /^MH(\d+)$/.exec(String(u.publicId || ''));
    if (m && !seen.has(u.publicId)) { seen.add(u.publicId); next = Math.max(next, +m[1] + 1); }
    else if (u.publicId) delete u.publicId; // 格式不对/重复的旧值清掉重发,保证唯一
  }
  const missing = Object.values(db.users).filter(u => !u.publicId)
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id)));
  for (const u of missing) { u.publicId = 'MH' + next++; seen.add(u.publicId); }
  db.meta.nextPublicSeq = next;
}
function loadDB() {
  try { db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
  catch (e) { db = freshDB();
    if (fs.existsSync(DATA_FILE)) { const q = DATA_FILE + '.corrupt-' + Date.now();
      try { fs.renameSync(DATA_FILE, q); console.log('[server] 数据文件损坏，已隔离保留: ' + q); } catch (_) {} }
    if (!process.env.DATA_FILE) importMock(); }
  for (const k of ['users', 'tokens', 'houses']) if (!db[k]) db[k] = {};
  for (const k of ['raids', 'visits', 'bounties', 'tracks', 'notifications']) if (!Array.isArray(db[k])) db[k] = [];
  ensurePublicIds(); // 老账号迁移补发永久ID,已有的保持不变
  delete db.messages; // 留言功能已下线:旧留言数据启动时清除,不再保存
  for (const u of Object.values(db.users)) if (u.cloud && u.cloud.save) delete u.cloud.save.boards;
  db.config = { ...DEFAULT_CONFIG, ...(db.config || {}) }; delete db.config.maxMessagesPerHouse;
  if (db.config.protectMinutes === 30) db.config.protectMinutes = 1440;
}
// 兼容旧 mock：首次启动把 mock-auth-server 的账号/云存档迁进来，不丢测试账号
function importMock() {
  try {
    const mock = JSON.parse(fs.readFileSync(path.join(__dirname, 'data.json'), 'utf8'));
    for (const [account, u] of Object.entries(mock.users || {})) {
      const id = 'u_' + crypto.randomBytes(6).toString('hex');
      db.users[id] = { id, account, salt: u.salt, pw: u.pw, nick: account, banned: false,
        provider: 'password', cloud: u.cloud || null, wallet: { smashCards: db.config.starterSmashCards },
        createdAt: u.createdAt || Date.now(), lastSeenAt: Date.now() };
    }
    if (Object.keys(db.users).length) console.log('[server] 已从 mock data.json 迁移 ' + Object.keys(db.users).length + ' 个账号');
  } catch (e) { /* 没有 mock 数据就全新开始 */ }
}
let persistTimer = null;
function persist() { // 原子写：先写临时文件再改名，断电不损坏整库
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    backupRotate(); const tmp = DATA_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DATA_FILE);
  }, 30);
}
let lastBackupAt = 0;
function backupRotate() { // 每小时留一份 .bak，轮转 3 份，误删/损坏可回滚
  const nowMs = Date.now(); if (nowMs - lastBackupAt < 3600000 || !fs.existsSync(DATA_FILE)) return;
  lastBackupAt = nowMs;
  try { for (let i = 2; i >= 1; i--) if (fs.existsSync(DATA_FILE + '.bak' + i)) fs.renameSync(DATA_FILE + '.bak' + i, DATA_FILE + '.bak' + (i + 1));
    fs.copyFileSync(DATA_FILE, DATA_FILE + '.bak1'); } catch (_) {}
}
function persistNow() { clearTimeout(persistTimer); backupRotate(); const tmp = DATA_FILE + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(db)); fs.renameSync(tmp, DATA_FILE); }
loadDB(); persistNow();

// ---------- 工具 ----------
const BAD_WORDS = ['傻逼', '滚蛋', '垃圾人', '加微信', '加QQ', '赌博', '色情', 'http://', 'https://', 'www.'];
const cleanText = s => { let o = String(s || ''); for (const w of BAD_WORDS) o = o.split(w).join('***'); return o.trim().slice(0, 200); };
const esc = s => String(s == null ? '' : s).slice(0, 100);
// 在线聊只发预设常用语(与游戏端 PHRASE_GROUPS 同名单),自由文本一律拒绝;只广播不落盘,退出房屋即无记录
const RT_PHRASES = ['就这？砸得动我家吗？','锤子已就位，你家小心了！','我来了，你的沙发瑟瑟发抖','这装修，不砸一下可惜了','我在门口盯着你家呢',
 '大哥手下留情，别砸我家！','刚装修好，求放过！','我放了防砸金，砸了也不划算','别砸沙发，那是我攒了好久的','交个朋友，今天休战好不好？',
 '你好呀，我来串门！','你家真好看！','欢迎来我家玩'];
function hashPw(pw, salt) { return crypto.scryptSync(String(pw), salt, 32).toString('hex'); }
function verifyPw(pw, u) {
  // 新账号 scrypt；从 mock 迁移的旧账号是 sha256，验证通过后自动升级
  if (u.pwAlgo === 'scrypt') { const h = Buffer.from(hashPw(pw, u.salt)), stored = Buffer.from(String(u.pw || '')); return h.length === stored.length && crypto.timingSafeEqual(h, stored); }
  const legacy = crypto.createHash('sha256').update(u.salt + ':' + pw).digest('hex');
  if (legacy !== u.pw) return false;
  u.salt = crypto.randomBytes(16).toString('hex'); u.pw = hashPw(pw, u.salt); u.pwAlgo = 'scrypt'; persist();
  return true;
}
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Token',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise(resolve => {
    let buf = '', done = false; const finish = v => { if (!done) { done = true; resolve(v); } };
    req.on('data', c => { buf += c; if (buf.length > 2 * 1024 * 1024) { finish(null); req.destroy(); } });
    req.on('end', () => { try { finish(JSON.parse(buf || '{}')); } catch (e) { finish(null); } });
    req.on('error', () => finish(null)); req.on('close', () => finish(null));
  });
}
const now = () => Date.now();
const uid = p => p + crypto.randomBytes(8).toString('hex');
function issueToken(userId) { const t = crypto.randomBytes(24).toString('hex'); db.tokens[t] = userId;
  const mine = Object.keys(db.tokens).filter(k => db.tokens[k] === userId);
  while (mine.length > 5) delete db.tokens[mine.shift()]; // 每账号最多 5 个登录态，防 token 无限膨胀
  persist(); return t; }
const rateBuckets = new Map();
function rateLimited(key, maxPerMin) { const t = Date.now(); const arr = (rateBuckets.get(key) || []).filter(x => t - x < 60000);
  arr.push(t); rateBuckets.set(key, arr); if (rateBuckets.size > 5000) rateBuckets.clear(); return arr.length > maxPerMin; }
function authUser(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  const id = m && db.tokens[m[1]];
  const u = id && db.users[id];
  return u || null;
}
const SMASH_TIERS = [
  { lvl: 1, name: '铜锤卡', icon: '🥉', maxVal: 10000, price: 500 },
  { lvl: 2, name: '银锤卡', icon: '🥈', maxVal: 100000, price: 3000 },
  { lvl: 3, name: '金锤卡', icon: '🥇', maxVal: 1000000, price: 18000 },
  { lvl: 4, name: '钻锤卡', icon: '💎', maxVal: Infinity, price: 80000 }
];
function ensureCardTiers(w) {
  if (!w) return { 1: 0, 2: 0, 3: 0, 4: 0 };
  if (!w.smashCardTiers || typeof w.smashCardTiers !== 'object') {
    w.smashCardTiers = { 1: Math.max(0, w.smashCards || 0), 2: 0, 3: 0, 4: 0 };
  }
  for (const k of [1, 2, 3, 4]) w.smashCardTiers[k] = Math.max(0, Math.floor(+w.smashCardTiers[k] || 0));
  w.smashCards = w.smashCardTiers[1] + w.smashCardTiers[2] + w.smashCardTiers[3] + w.smashCardTiers[4];
  return w.smashCardTiers;
}
function reqSmashTier(val) { const v = +val || 0; return v <= 10000 ? 1 : v <= 100000 ? 2 : v <= 1000000 ? 3 : 4; }
function pickSmashTier(tiers, reqLvl) {
  for (let l = reqLvl; l <= 4; l++) if ((tiers[l] || 0) > 0) return l;
  return 0;
}
function publicUser(u) { const tiers = ensureCardTiers(u.wallet); return { id: u.id, publicId: u.publicId, account: u.account, nick: u.nick, provider: u.provider, smashCards: u.wallet.smashCards, smashCardTiers: tiers, createdAt: u.createdAt }; }
function findByAccount(account) { return Object.values(db.users).find(u => u.account === account); }
// ---------- 实时碰面（SSE 下行 + POST 上行，零依赖） ----------
const rtRooms=new Map(); // houseUserId -> Set<client>
function rtRoom(house){if(!rtRooms.has(house))rtRooms.set(house,new Set());return rtRooms.get(house)}
function rtOnline(userId){for(const set of rtRooms.values())for(const c of set)if(c.userId===userId)return true;return false}
function rtAtHome(userId){const set=rtRooms.get(userId);if(!set)return false;for(const c of set)if(c.userId===userId)return true;return false}
function rtPeer(c){return{userId:c.userId,nick:c.nick,look:c.look,x:c.x,z:c.z,face:c.face,moving:!!c.moving}}
function rtBroadcast(house,evt,except){const set=rtRooms.get(house);if(!set)return;
 const line='data: '+JSON.stringify(evt)+'\n\n';
 for(const c of set){if(c===except)continue;try{c.res.write(line)}catch(e){}}}
function houseSummary(h) {
  const u = db.users[h.userId];
  return { userId: h.userId, publicId: u ? u.publicId : null, nick: u ? u.nick : '已注销', addr: h.addr, intro: h.intro, look: h.look,
    area: h.area, layoutType: h.layoutType || 'single', value: h.value, deposit: h.deposit, damaged: !!h.damaged,
    protectionUntil: h.protectionUntil || 0, updatedAt: h.updatedAt, online: rtOnline(h.userId), atHome: rtAtHome(h.userId) };
}
function regionStats() {
  const prov = {}, city = {};
  for (const h of Object.values(db.houses)) {
    const u = db.users[h.userId]; if (!u || u.banned) continue;
    if (h.addr && h.addr.prov) prov[h.addr.prov] = (prov[h.addr.prov] || 0) + 1;
    if (h.addr && h.addr.prov && h.addr.city) { const k = h.addr.prov + '·' + h.addr.city; city[k] = (city[k] || 0) + 1; }
  }
  return { prov, city, totalPlayers: Object.values(db.users).filter(u => !u.banned).length, totalHouses: Object.keys(db.houses).length };
}

// ---------- 玩家悬赏（赏金托管记录） ----------
// 经济口径边界：金币余额在游戏端本地存档，服务端只有打砸卡钱包、没有金币余额。
// 因此服务端托管的是「悬赏记录」而非金币本身：发布者游戏端预付扣赏金+手续费，
// 接单者结算后凭服务端校验结果在游戏端入账赏金。服务端负责防刷校验：
// 不能悬赏自己/自己接单、到期不可领、同一悬赏只能领一次、领赏必须有悬赏
// 发布之后对目标的真实打砸结算记录（破坏度>0）且同一打砸记录不能重复领多单。
// 全经济上服务器（金币钱包服务端化）后，发布扣款与领赏入账应改到服务端完成。
function bountyLazyExpire() {
  let changed = false;
  for (const b of db.bounties) if (b.status === 'open' && now() >= b.expiresAt) { b.status = 'expired'; changed = true; }
  if (changed) persist();
}
function publicBounty(b, meId) {
  const pub = db.users[b.publisherId], tgt = db.users[b.targetUserId], h = db.houses[b.targetUserId];
  return { id: b.id, publisherId: b.publisherId, publisherPublicId: pub ? pub.publicId : null, publisherNick: pub ? pub.nick : '已注销',
    targetUserId: b.targetUserId, targetPublicId: tgt ? tgt.publicId : null, targetNick: tgt ? tgt.nick : '已注销',
    reward: b.reward, fee: b.fee, status: b.status, mine: b.publisherId === meId,
    createdAt: b.createdAt, expiresAt: b.expiresAt,
    claimedByNick: b.claimedBy && db.users[b.claimedBy] ? db.users[b.claimedBy].nick : null,
    target: h ? { addr: h.addr, value: h.value, deposit: h.deposit, damaged: !!h.damaged,
      protectionUntil: h.protectionUntil || 0, area: h.area, layoutType: h.layoutType || 'single',
      intro: h.intro, look: h.look, online: rtOnline(h.userId), atHome: rtAtHome(h.userId) } : null };
}

// ---------- 永久ID搜索 / 锁定追踪 / 搬家改名通知 ----------
// 锁定关系存服务端(watcherId->targetId),目标搬家改名不影响锁定;
// 事件先落 notifications(离线下次登录弹),在线的经个人 SSE 通道实时推。
const eventClients = new Map(); // userId -> Set<res>
function isTracked(watcherId, targetId) {
  return db.tracks.some(t => t.watcherId === watcherId && t.targetId === targetId);
}
function playerSummary(u, meId) {
  const h = db.houses[u.id];
  return { userId: u.id, publicId: u.publicId, nick: u.nick, isSelf: u.id === meId,
    tracked: meId ? isTracked(meId, u.id) : false, hasHouse: !!h,
    addr: h ? h.addr : null, intro: h ? h.intro : '', look: h ? h.look : null,
    value: h ? h.value : 0, deposit: h ? h.deposit : 0, area: h ? h.area : null,
    layoutType: h ? (h.layoutType || 'single') : null, damaged: h ? !!h.damaged : false,
    protectionUntil: h ? (h.protectionUntil || 0) : 0, updatedAt: h ? h.updatedAt : u.lastSeenAt,
    online: rtOnline(u.id), atHome: rtAtHome(u.id) };
}
function resolvePlayer(ref) { // 内部id / 永久ID(MH10000001,大小写/纯数字都认)
  if (!ref) return null;
  const raw = String(ref).trim();
  if (db.users[raw]) return db.users[raw];
  const norm = raw.toUpperCase().replace(/[\s-]/g, '');
  const pid = /^MH\d+$/.test(norm) ? norm : (/^\d+$/.test(norm) ? 'MH' + norm : null);
  if (!pid) return null;
  return Object.values(db.users).find(u => u.publicId === pid) || null;
}
function emitTrackEvent(target, kind, detail) {
  const watchers = db.tracks.filter(t => t.targetId === target.id);
  if (!watchers.length) return 0;
  for (const t of watchers) {
    const n = { id: uid('n_'), watcherId: t.watcherId, targetId: target.id,
      targetPublicId: target.publicId, kind, ...detail, at: now(), read: false };
    db.notifications.push(n);
    const set = eventClients.get(t.watcherId);
    if (set) { const line = 'data: ' + JSON.stringify({ type: 'track', notification: n }) + '\n\n';
      for (const res of set) { try { res.write(line); } catch (e) {} } }
  }
  if (db.notifications.length > 2000) // 只裁已读旧通知,未读不丢
    db.notifications = db.notifications.filter(n => !n.read)
      .concat(db.notifications.filter(n => n.read).slice(-500));
  persist();
  return watchers.length;
}

// ---------- 可选 AI 拍照浮雕（抠图+深度） ----------
// 主服务保持零依赖；AI 部分是独立 Python worker（server/ai_relief_worker.py，
// rembg u2netp + Depth-Anything-V2-Small 量化，CPU 推理），首次请求懒启动，
// 串行队列。没装 Python/onnxruntime/模型时接口返回 503，游戏端降级本地启发式。
let aiWorker = null, aiSeq = 0, aiQueue = Promise.resolve();
const aiPending = new Map();
function aiReliefCall(payload, timeoutMs) {
  if (process.env.AI_RELIEF === '0') return Promise.reject(new Error('AI_RELIEF=0 已关闭'));
  return new Promise((resolve, reject) => {
    const run = () => new Promise((res2, rej2) => {
      try {
        if (!aiWorker) {
          const py = process.env.AI_PYTHON || 'python3';
          aiWorker = spawn(py, [path.join(__dirname, 'ai_relief_worker.py')],
            { stdio: ['pipe', 'pipe', 'pipe'], env: process.env });
          let buf = '';
          aiWorker.stdout.on('data', c => {
            buf += c; let i;
            while ((i = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, i); buf = buf.slice(i + 1);
              try { const m = JSON.parse(line); const p = aiPending.get(m.id);
                if (p) { aiPending.delete(m.id); m.ok ? p.res(m) : p.rej(new Error(m.error || 'AI worker 失败')); } } catch (e) {}
            }
          });
          aiWorker.stderr.on('data', c => console.error('[ai-relief]', String(c).slice(0, 300)));
          aiWorker.on('error', e => { aiWorker = null;
            aiPending.forEach(p => p.rej(new Error('AI worker 启动失败（需 Python+onnxruntime）：' + e.message)));
            aiPending.clear(); });
          aiWorker.on('exit', () => { aiWorker = null;
            aiPending.forEach(p => p.rej(new Error('AI worker 已退出'))); aiPending.clear(); });
        }
        const id = 'ai' + (++aiSeq);
        const timer = setTimeout(() => { aiPending.delete(id); rej2(new Error('AI 生成超时')); }, timeoutMs || 60000);
        aiPending.set(id, { res: v => { clearTimeout(timer); res2(v); },
                            rej: e => { clearTimeout(timer); rej2(e); } });
        aiWorker.stdin.write(JSON.stringify({ id, ...payload }) + '\n');
      } catch (e) { rej2(e); }
    });
    aiQueue = aiQueue.then(run, run);
    aiQueue.then(resolve, reject);
  });
}

// ---------- 管理员 ----------
const adminTokens = new Set();
function isAdmin(req) { return adminTokens.has(req.headers['x-admin-token'] || ''); }

// ---------- 路由 ----------
const server = http.createServer(async (req, res) => {
  const [urlPath, qs] = req.url.split('?');
  const q = new URLSearchParams(qs || '');
  const method = req.method;
  try {
    if (method === 'OPTIONS') return send(res, 204, {});
    // 静态：游戏页 + 后台页（局域网手机直接打开 http://电脑IP:8787/game 玩）
    const bldgM = /^\/assets\/building\/([a-z0-9_-]+)\.glb$/i.exec(urlPath);
    if (bldgM && method === 'GET') {
      const fp = path.join(__dirname, '..', 'assets', 'building', bldgM[1] + '.glb');
      if (!fs.existsSync(fp)) return send(res, 404, { error: 'building glb not found' });
      res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Cache-Control': 'public, max-age=86400' });
      return res.end(fs.readFileSync(fp));
    }
    const furnM = /^\/assets\/furniture\/([a-z0-9_-]+)\.glb$/i.exec(urlPath);
    if (furnM && method === 'GET') {
      const fp = path.join(__dirname, '..', 'assets', 'furniture', furnM[1] + '.glb');
      if (!fs.existsSync(fp)) return send(res, 404, { error: 'furniture glb not found' });
      res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Cache-Control': 'public, max-age=86400' });
      return res.end(fs.readFileSync(fp));
    }
    if (urlPath === '/demo/showcase.html' && method === 'GET') {
      const fp = path.join(__dirname, '..', 'demo', 'showcase.html');
      if (!fs.existsSync(fp)) return send(res, 404, { error: 'showcase not found' });
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      return res.end(fs.readFileSync(fp));
    }
    if (urlPath === '/' || urlPath === '/game' || urlPath === '/admin') {
      const file = urlPath === '/admin' ? ADMIN_FILE : GAME_FILE;
      const st = fs.statSync(file), etag = '"' + st.size + '-' + Math.floor(st.mtimeMs) + '"';
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, { ETag: etag }); return res.end(); }
      const head = { 'Content-Type': 'text/html; charset=utf-8', ETag: etag, 'Cache-Control': 'no-cache' };
      if (/\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
        head['Content-Encoding'] = 'gzip'; res.writeHead(200, head);
        return fs.createReadStream(file).pipe(zlib.createGzip()).pipe(res);
      }
      head['Content-Length'] = st.size; res.writeHead(200, head);
      return fs.createReadStream(file).pipe(res);
    }
    if (urlPath === '/favicon.ico') { res.writeHead(204); return res.end(); }
    if (method === 'GET' && /^\/assets\/characters\/[a-z0-9_-]+\.glb$/i.test(urlPath)) {
      const f = path.join(__dirname, '..', urlPath.slice(1));
      if (!fs.existsSync(f)) { res.writeHead(404); return res.end('Not found'); }
      const st = fs.statSync(f);
      res.writeHead(200, { 'Content-Type': 'model/gltf-binary', 'Content-Length': st.size, 'Cache-Control': 'no-cache' });
      return fs.createReadStream(f).pipe(res);
    }
    if (method === 'GET' && /^\/assets\/custom\/[a-z0-9_-]+\.(glb|jpg|jpeg|png|webp)$/i.test(urlPath)) {
      const f = path.join(__dirname, '..', urlPath.slice(1));
      if (!fs.existsSync(f)) { res.writeHead(404); return res.end('Not found'); }
      const st = fs.statSync(f), ext = path.extname(f).toLowerCase();
      const ct = ext === '.glb' ? 'model/gltf-binary' : ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
      res.writeHead(200, { 'Content-Type': ct, 'Content-Length': st.size, 'Cache-Control': 'public, max-age=86400' });
      return fs.createReadStream(f).pipe(res);
    }
    if (urlPath === '/custom-items' && method === 'GET') {
      return send(res, 200, { ok: true, items: db.customItems || [], tripoReady: !!TRIPO_API_KEY });
    }
    if (method === 'DELETE' && /^\/custom-items\/[a-z0-9_-]+$/i.test(urlPath)) {
      const cid = urlPath.slice('/custom-items/'.length);
      db.customItems = (db.customItems || []).filter(x => x.id !== cid);
      persist();
      return send(res, 200, { ok: true });
    }
    if (urlPath === '/custom-items/from-photo' && method === 'POST') {
      const chunks = []; let total = 0;
      await new Promise((resolve, reject) => {
        req.on('data', c => { total += c.length; if (total > 8 * 1024 * 1024) reject(new Error('图片过大（超过 8MB）')); else chunks.push(c); });
        req.on('end', resolve); req.on('error', reject);
      });
      const b = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      const name = String(b.name || '我的自拍物件').trim().slice(0, 14) || '我的自拍物件';
      const sizeCat = ['small', 'medium', 'large'].includes(b.sizeCat) ? b.sizeCat : 'medium';
      const genMode = b.mode === 'tripo' ? 'tripo' : 'standee';
      const dataUrl = String(b.imageDataUrl || '');
      const m = dataUrl.match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
      if (!m) return send(res, 400, { error: '请先拍照或选择一张图片（JPG/PNG/WebP）' });
      const ext = m[1].toLowerCase() === 'jpeg' ? 'jpg' : m[1].toLowerCase();
      const imgBuf = Buffer.from(m[2], 'base64');
      const id = 'cust_' + Date.now().toString(36) + '_' + crypto.randomBytes(2).toString('hex');
      const thumbPath = path.join(CUSTOM_DIR, id + '.' + ext);
      const glbPath = path.join(CUSTOM_DIR, id + '.glb');
      fs.writeFileSync(thumbPath, imgBuf);
      if (genMode === 'tripo') {
        try {
          await tripoImageToGlb(imgBuf, ext, glbPath);
        } catch (err) {
          return send(res, 400, { error: err.message });
        }
      }
      const item = { id, name, sizeCat, mode: genMode, thumb: '/assets/custom/' + id + '.' + ext, glb: genMode === 'tripo' ? '/assets/custom/' + id + '.glb' : '', createdAt: Date.now() };
      db.customItems = db.customItems || [];
      db.customItems.unshift(item);
      persist();
      return send(res, 200, { ok: true, item });
    }
if (urlPath === '/api/photo-relief-ai' && method === 'POST') {
      if (rateLimited('airelief:' + req.socket.remoteAddress, 20))
        return send(res, 429, { ok: false, error: 'AI 生成太频繁，稍后再试' });
      const chunks = []; let total = 0;
      await new Promise((resolve, reject) => {
        req.on('data', c => { total += c.length; if (total > 8 * 1024 * 1024) reject(new Error('图片过大（超过 8MB）')); else chunks.push(c); });
        req.on('end', resolve); req.on('error', reject);
      }).catch(e => { throw e; });
      const b = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
      const dataUrl = String(b.imageDataUrl || '');
      if (!/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(dataUrl))
        return send(res, 400, { ok: false, error: '请先拍照或选择一张图片（JPG/PNG/WebP）' });
      try {
        const r = await aiReliefCall({ imageDataUrl: dataUrl }, 90000);
        return send(res, 200, { ok: true, mask: r.mask, depth: r.depth, cover: r.cover, ms: r.ms, models: r.models });
      } catch (e) {
        return send(res, 503, { ok: false, error: 'AI 抠图深度不可用：' + e.message });
      }
    }
    if (urlPath === '/api/photo-relief-ai/health' && method === 'GET') {
      try { await aiReliefCall({ ping: true }, 15000); return send(res, 200, { ok: true }); }
      catch (e) { return send(res, 503, { ok: false, error: e.message }); }
    }
    if (urlPath === '/health') return send(res, 200, { ok: true, users: Object.keys(db.users).length, houses: Object.keys(db.houses).length, time: new Date().toISOString() });
    if (urlPath === '/config') return send(res, 200, { config: db.config });

    // ----- 账号 -----
    if (urlPath === '/register' && method === 'POST') {
      const b = await readBody(req);
      if (rateLimited('reg:' + req.socket.remoteAddress, 20)) return send(res, 429, { error: '注册太频繁，稍后再试' });
      if (!b || !b.account || !b.password) return send(res, 400, { error: '账号和密码不能为空' });
      b.account = String(b.account).trim().slice(0, 32);
      if (String(b.password).length < 6 || String(b.password).length > 128) return send(res, 400, { error: '密码需 6-128 位' });
      if (findByAccount(b.account)) return send(res, 409, { error: '账号已存在，直接登录' });
      const id = uid('u_'), salt = crypto.randomBytes(16).toString('hex');
      db.users[id] = { id, account: esc(b.account), salt, pw: hashPw(b.password, salt), pwAlgo: 'scrypt',
        nick: esc(b.nick || b.account), banned: false, provider: 'password', cloud: null,
        wallet: { smashCards: db.config.starterSmashCards }, createdAt: now(), lastSeenAt: now() };
      ensurePublicIds(); persist();
      return send(res, 200, { account: b.account, token: issueToken(id), user: publicUser(db.users[id]) });
    }
    if (urlPath === '/login' && method === 'POST') {
      const b = await readBody(req);
      if (b) b.account = String(b.account || '').trim().slice(0, 32);
      if (rateLimited('login:' + req.socket.remoteAddress + ':' + (b && b.account), 15)) return send(res, 429, { error: '登录尝试太频繁，1 分钟后再试' });
      const u = b && findByAccount(b.account);
      if (!u || !verifyPw(b.password || '', u)) return send(res, 401, { error: '账号或密码不对（没注册先点注册）' });
      if (u.banned) return send(res, 403, { error: '账号已被封禁' });
      u.lastSeenAt = now(); persist();
      return send(res, 200, { account: u.account, token: issueToken(u.id), user: publicUser(u) });
    }
    // TapTap 登录占位：正式版用 TapTap SDK 授权 code 换 openid 后建号发 token。
    // 本地联调设 TAPTAP_MOCK=1，code 直接当 openid 模拟。
    if (urlPath === '/auth/taptap' && method === 'POST') {
      if (process.env.TAPTAP_MOCK !== '1')
        return send(res, 501, { error: 'TapTap 登录尚未接入：正式版需 TapTap SDK 授权 code，服务器换 openid 后建号。本地联调可设 TAPTAP_MOCK=1' });
      const b = await readBody(req);
      if (!b || !b.code) return send(res, 400, { error: '缺少授权 code' });
      const openid = 'tt_' + crypto.createHash('sha256').update(String(b.code)).digest('hex').slice(0, 16);
      let u = Object.values(db.users).find(x => x.openid === openid);
      if (!u) {
        const id = uid('u_');
        u = db.users[id] = { id, account: openid, openid, salt: '', pw: '', nick: esc(b.nick || 'TapTap玩家'),
          banned: false, provider: 'taptap', cloud: null, wallet: { smashCards: db.config.starterSmashCards },
          createdAt: now(), lastSeenAt: now() };
        ensurePublicIds();
      }
      if (u.banned) return send(res, 403, { error: '账号已被封禁' });
      persist();
      return send(res, 200, { account: u.account, token: issueToken(u.id), user: publicUser(u) });
    }

    // ----- 后台 -----
    if (urlPath === '/admin/api/login' && method === 'POST') {
      const b = await readBody(req);
      const pwOk = b && crypto.timingSafeEqual(crypto.createHash('sha256').update(String(b.password || '')).digest(),
        crypto.createHash('sha256').update(ADMIN_PASSWORD).digest());
      if (!pwOk) return send(res, 401, { error: '管理员口令不对' });
      const t = crypto.randomBytes(24).toString('hex'); adminTokens.add(t);
      return send(res, 200, { token: t });
    }
    if (urlPath.startsWith('/admin/api/')) {
      if (!isAdmin(req)) return send(res, 401, { error: '后台未登录或已过期' });
      if (urlPath === '/admin/api/overview')
        return send(res, 200, { users: Object.keys(db.users).length, houses: Object.keys(db.houses).length,
          raids: db.raids.length, visits: db.visits.length,
          regions: regionStats(), config: db.config });
      if (urlPath === '/admin/api/users')
        return send(res, 200, { users: Object.values(db.users).map(u => ({ ...publicUser(u), banned: !!u.banned, lastSeenAt: u.lastSeenAt,
          hasHouse: !!db.houses[u.id], addr: db.houses[u.id] ? db.houses[u.id].addr : null })) });
      if (urlPath === '/admin/api/houses')
        return send(res, 200, { houses: Object.values(db.houses).map(h => ({ ...houseSummary(h), layoutCount: (h.layout || []).length, floor: h.floor, wall: h.wall })) });
      if (urlPath === '/admin/api/raids')
        return send(res, 200, { raids: db.raids.slice(-300).reverse() });
      if (urlPath === '/admin/api/regions') return send(res, 200, regionStats());
      const banM = /^\/admin\/api\/users\/([^/]+)\/(ban|unban)$/.exec(urlPath);
      if (banM && method === 'POST') {
        const u = db.users[decodeURIComponent(banM[1])];
        if (!u) return send(res, 404, { error: '玩家不存在' });
        u.banned = banM[2] === 'ban';
        if (u.banned) for (const [t, id] of Object.entries(db.tokens)) if (id === u.id) delete db.tokens[t];
        persist();
        return send(res, 200, { ok: true, banned: u.banned });
      }
      if (urlPath === '/admin/api/config' && method === 'PUT') {
        const b = await readBody(req);
        if (!b) return send(res, 400, { error: '参数无效' });
        const RANGES = { smashCardRate: [0, 1], raidCooldownSec: [0, 86400], protectMinutes: [0, 10080],
          lootCoinRate: [0, 1], lootFragBase: [0, 1000], lootFragMax: [0, 1000], starterSmashCards: [0, 99],
          bountyFeeRate: [0, 0.5], bountyTtlHours: [0, 168], bountyMinReward: [1, 100000], bountyMaxReward: [100, 1000000] };
        for (const k of Object.keys(DEFAULT_CONFIG)) if (b[k] !== undefined) {
          if (k === 'announcement') db.config[k] = String(b[k]).slice(0, 300);
          else if (RANGES[k]) { const v = +b[k]; if (Number.isFinite(v)) db.config[k] = Math.max(RANGES[k][0], Math.min(RANGES[k][1], v)); }
        }
        persist();
        return send(res, 200, { config: db.config });
      }
      return send(res, 404, { error: '后台接口不存在' });
    }

    // ----- 以下需登录 -----
    const me = authUser(req);
    const needAuth = () => { if (!me) send(res, 401, { error: '未登录或登录已失效' }); else if (me.banned) send(res, 403, { error: '账号已被封禁' }); return me && !me.banned; };

    if (urlPath === '/me' && method === 'GET') { if (!needAuth()) return; return send(res, 200, { user: publicUser(me), house: db.houses[me.id] ? houseSummary(db.houses[me.id]) : null, config: db.config }); }

    // 云存档（沿用 mock 语义：baseVersion 冲突 409）
    if (urlPath === '/cloud' && method === 'GET') {
      if (!needAuth()) return;
      return send(res, 200, me.cloud || { save: null, version: 0, updatedAt: null });
    }
    if (urlPath === '/cloud' && method === 'PUT') {
      if (!needAuth()) return;
      const b = await readBody(req);
      if (!b || !b.save || typeof b.save !== 'object') return send(res, 400, { error: '存档内容无效' });
      const cur = me.cloud, curVersion = cur ? cur.version : 0;
      if (!b.force && (b.baseVersion || 0) !== curVersion)
        return send(res, 409, { error: '云存档版本冲突', cloud: cur });
      if (b.save && typeof b.save === 'object') delete b.save.boards;
      me.cloud = { save: b.save, version: curVersion + 1, updatedAt: new Date().toISOString() };
      me.lastSeenAt = now(); persist();
      return send(res, 200, { version: me.cloud.version, updatedAt: me.cloud.updatedAt });
    }

    // 房屋上传/更新（布局清单小数据：[[家具id,x,z,旋转,颜色,y,宿主下标],...]）
    if (urlPath === '/house' && method === 'PUT') {
      if (!needAuth()) return;
      const b = await readBody(req);
      if (!b || !Array.isArray(b.layout) || b.layout.length > 300 ||
          b.layout.some(a => !Array.isArray(a) || a.length > 12 || typeof a[0] !== 'string' || a[0].length > 40 ||
            a.slice(1).some(v => v !== null && typeof v !== 'number' && typeof v !== 'string')))
        return send(res, 400, { error: '布局清单无效' });
      if (!b.addr || !b.addr.prov || !b.addr.city) return send(res, 400, { error: '地址层级不完整（至少省市）' });
      const prev = db.houses[me.id] || {};
      const oldNick = me.nick, oldAddr = prev.addr ? { ...prev.addr } : null;
      if (b.nick) me.nick = esc(b.nick);
      db.houses[me.id] = {
        userId: me.id, layout: b.layout, area: +b.area || 100, layoutType: ['three','three2'].includes(b.layoutType) ? b.layoutType : 'single', floor: +b.floor || 0, wall: +b.wall || 0,
        value: Math.min(200000, Math.max(0, Math.round(+b.value || 0))),
        deposit: Math.min(Math.min(200000, Math.max(0, Math.round(+b.value || 0))), Math.max(0, Math.round(+b.deposit || 0))), // 防砸金不得超过房屋等值价，防伪造数值刷金币
        addr: { prov: esc(b.addr.prov), city: esc(b.addr.city), district: esc(b.addr.district), town: esc(b.addr.town),
          community: esc(b.addr.community), building: +b.addr.building || 1, unit: +b.addr.unit || 1, room: +b.addr.room || 101 },
        intro: cleanText(b.intro || '温馨小家，欢迎来做客！'), look: (b.look && typeof b.look === 'object') ? b.look : null,
        damaged: false, protectionUntil: prev.protectionUntil || 0, updatedAt: now(),
      };
      me.lastSeenAt = now(); persist();
      // 搬家/改名通知锁定我的人(首次上传房屋不算搬家,不打扰)
      if (oldAddr) {
        const renamed = me.nick !== oldNick;
        const moved = JSON.stringify(oldAddr) !== JSON.stringify(db.houses[me.id].addr);
        if (renamed || moved)
          emitTrackEvent(me, renamed && moved ? 'rename_move' : renamed ? 'rename' : 'move',
            { oldNick, newNick: me.nick, oldAddr, newAddr: { ...db.houses[me.id].addr } });
      }
      return send(res, 200, { house: houseSummary(db.houses[me.id]) });
    }
    if (urlPath === '/house' && method === 'GET') {
      if (!needAuth()) return;
      const h = db.houses[me.id];
      return send(res, 200, { house: h ? { ...houseSummary(h), layout: h.layout, layoutType: h.layoutType || 'single', floor: h.floor, wall: h.wall } : null });
    }

    // 邻居：地区列表 / 人数统计 / 随机匹配
    if (urlPath === '/neighbors' && method === 'GET') {
      if (!needAuth()) return;
      const prov = q.get('prov'), city = q.get('city'), limit = Math.min(50, +q.get('limit') || 20);
      let list = Object.values(db.houses).filter(h => h.userId !== me.id && db.users[h.userId] && !db.users[h.userId].banned);
      if (prov) list = list.filter(h => h.addr.prov === prov);
      if (city) list = list.filter(h => h.addr.city === city);
      list.sort((a, b) => b.updatedAt - a.updatedAt);
      return send(res, 200, { neighbors: list.slice(0, limit).map(h => ({ ...houseSummary(h), tracked: isTracked(me.id, h.userId) })), regions: regionStats() });
    }
    if (urlPath === '/neighbors/random' && method === 'GET') {
      if (!needAuth()) return;
      const prov = q.get('prov');
      let pool = Object.values(db.houses).filter(h => h.userId !== me.id && db.users[h.userId] && !db.users[h.userId].banned
        && (h.protectionUntil || 0) < now());
      if (prov && pool.some(h => h.addr.prov === prov)) pool = pool.filter(h => h.addr.prov === prov);
      if (!pool.length) return send(res, 200, { neighbor: null, hint: '暂时没有可匹配的真人邻居，先玩单机寻宝吧' });
      const h = pool[Math.floor(Math.random() * pool.length)];
      return send(res, 200, { neighbor: houseSummary(h) });
    }
    if (urlPath === '/regions' && method === 'GET') return send(res, 200, regionStats());

    // 永久ID/昵称搜索(悬赏里找人锁定): ID精确命中优先,昵称子串匹配
    if (urlPath === '/players/search' && method === 'GET') {
      if (!needAuth()) return;
      if (rateLimited('search:' + me.id, 60)) return send(res, 429, { error: '搜索太频繁，歇一分钟' });
      const query = String(q.get('q') || '').trim().slice(0, 40);
      if (!query) return send(res, 200, { players: [] });
      const exact = resolvePlayer(query);
      let list = Object.values(db.users).filter(u => !u.banned &&
        (u === exact || u.nick.toLowerCase().includes(query.toLowerCase())));
      list.sort((a, b2) => (b2 === exact) - (a === exact)
        || (rtOnline(b2.id) - rtOnline(a.id))
        || ((db.houses[b2.id]?.updatedAt || 0) - (db.houses[a.id]?.updatedAt || 0)));
      return send(res, 200, { players: list.slice(0, 20).map(u => playerSummary(u, me.id)) });
    }
    // 锁定追踪: 列表 / 锁定 / 取消锁定(关系存服务端,目标搬家改名照样跟住)
    if (urlPath === '/tracks' && method === 'GET') {
      if (!needAuth()) return;
      const list = db.tracks.filter(t => t.watcherId === me.id && db.users[t.targetId] && !db.users[t.targetId].banned)
        .map(t => ({ ...playerSummary(db.users[t.targetId], me.id), trackedAt: t.createdAt }));
      return send(res, 200, { tracks: list });
    }
    if (urlPath === '/tracks' && method === 'POST') {
      if (!needAuth()) return;
      const b = await readBody(req);
      const target = b && resolvePlayer(b.targetUserId || b.publicId || b.q);
      if (!target) return send(res, 404, { error: '没找到这个玩家，检查永久ID或昵称' });
      if (target.id === me.id) return send(res, 400, { error: '不能锁定自己' });
      if (target.banned) return send(res, 403, { error: '对方账号已被封禁' });
      if (isTracked(me.id, target.id))
        return send(res, 200, { ok: true, already: true, player: playerSummary(target, me.id) });
      if (db.tracks.filter(t => t.watcherId === me.id).length >= 50)
        return send(res, 409, { error: '最多同时锁定 50 个人，先取消几个再锁' });
      db.tracks.push({ watcherId: me.id, targetId: target.id, createdAt: now() });
      persist();
      return send(res, 200, { ok: true, player: playerSummary(target, me.id) });
    }
    const trackM = /^\/tracks\/([^/]+)$/.exec(urlPath);
    if (trackM && method === 'DELETE') {
      if (!needAuth()) return;
      const target = resolvePlayer(decodeURIComponent(trackM[1]));
      const before = db.tracks.length;
      db.tracks = db.tracks.filter(t => !(t.watcherId === me.id && target && t.targetId === target.id));
      if (db.tracks.length !== before) persist();
      return send(res, 200, { ok: true, removed: db.tracks.length !== before });
    }
    // 个人事件通道: 锁定目标搬家/改名实时推送;连上先补发未读(离线期间的)
    if (urlPath === '/events/stream' && method === 'GET') {
      const uid2 = db.tokens[q.get('token') || ''];
      const u2 = uid2 && db.users[uid2];
      if (!u2 || u2.banned) return send(res, 401, { error: '未登录或登录已失效' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache', Connection: 'keep-alive', 'Access-Control-Allow-Origin': '*' });
      if (!eventClients.has(u2.id)) eventClients.set(u2.id, new Set());
      eventClients.get(u2.id).add(res);
      const unread = db.notifications.filter(n => n.watcherId === u2.id && !n.read).slice(-20);
      res.write('data: ' + JSON.stringify({ type: 'hello', publicId: u2.publicId, notifications: unread }) + '\n\n');
      const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch (e) {} }, 25000);
      req.on('close', () => { clearInterval(hb);
        const set = eventClients.get(u2.id); if (set) { set.delete(res); if (!set.size) eventClients.delete(u2.id); } });
      return;
    }
    if (urlPath === '/notifications/ack' && method === 'POST') {
      if (!needAuth()) return;
      const b = await readBody(req) || {};
      const ids = Array.isArray(b.ids) ? b.ids : null;
      let n = 0;
      for (const x of db.notifications)
        if (x.watcherId === me.id && !x.read && (!ids || ids.includes(x.id))) { x.read = true; n++; }
      if (n) persist();
      return send(res, 200, { ok: true, acked: n });
    }

    // 实时碰面：SSE 订阅房屋频道（EventSource 不能带头，token 走 query）
    if (urlPath === '/rt/stream' && method === 'GET') {
      const uid2 = db.tokens[q.get('token') || ''];
      const u2 = uid2 && db.users[uid2];
      if (!u2 || u2.banned) return send(res, 401, { error: '未登录或登录已失效' });
      const house = q.get('house') || '';
      const isLobby = house.startsWith('lobby_');
      if (!isLobby && !db.houses[house]) return send(res, 404, { error: '这户人家还没上传房屋' });
      const room = rtRoom(house);
      if (room.size >= (isLobby ? 100 : 20)) return send(res, 429, { error: isLobby ? '这层走廊人太多了' : '这间屋里人太多了' });
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache', Connection: 'keep-alive', 'Access-Control-Allow-Origin': '*' });
      const h0 = db.houses[u2.id];
      const client = { res, userId: u2.id, nick: u2.nick, look: h0 ? h0.look : null,
        x: 0, z: 2, face: Math.PI, moving: false, lastPos: 0 };
      // 同账号旧连接踢掉，避免自己看见自己
      for (const c of [...room]) if (c.userId === u2.id) { try { c.res.end(); } catch (e) {} room.delete(c); }
      room.add(client);
      const peers = [...room].filter(c => c !== client).map(rtPeer);
      res.write('data: ' + JSON.stringify({ type: 'roster', house, peers }) + '\n\n');
      rtBroadcast(house, { type: 'join', peer: rtPeer(client) }, client);
      const hb = setInterval(() => { try { res.write(': hb\n\n'); } catch (e) {} }, 25000);
      req.on('close', () => { clearInterval(hb); room.delete(client);
        rtBroadcast(house, { type: 'leave', userId: u2.id }); });
      return;
    }
    if (urlPath === '/rt/send' && method === 'POST') {
      if (!needAuth()) return;
      const b = await readBody(req);
      if (!b || !b.house || !b.type) return send(res, 400, { error: '缺少频道或类型' });
      const room = rtRooms.get(b.house);
      const client = room && [...room].find(c => c.userId === me.id);
      if (!client) return send(res, 200, { ok: false, ignored: true }); // 频道未就绪/已离开，静默忽略不报错
      if (b.type === 'pos') {
        const t = Date.now(); if (t - client.lastPos < 60) return send(res, 200, { ok: true, throttled: true });
        client.lastPos = t;
        client.x = Math.max(-30, Math.min(30, +b.x || 0));
        client.z = Math.max(-30, Math.min(30, +b.z || 0));
        client.face = +b.face || 0; client.moving = !!b.moving;
        if (b.look && typeof b.look === 'object') client.look = b.look;
        if (b.nick) client.nick = esc(b.nick);
        rtBroadcast(b.house, { type: 'pos', userId: me.id, nick: client.nick, look: client.look,
          x: client.x, z: client.z, face: client.face, moving: client.moving }, client);
        return send(res, 200, { ok: true });
      }
      if (b.type === 'chat') {
        if (rateLimited('rtchat:' + me.id, 30)) return send(res, 429, { error: '说话太频繁，歇一分钟' });
        const text = String(b.text || '').trim();
        if (!RT_PHRASES.includes(text)) return send(res, 400, { error: '只能发送常用语' }); // 不落盘:只广播给同屋真人
        rtBroadcast(b.house, { type: 'chat', userId: me.id, nick: client.nick, text, at: Date.now() });
        return send(res, 200, { ok: true, text });
      }
      if (b.type === 'hammer') {
        if (rateLimited('rthammer:' + me.id, 120)) return send(res, 429, { error: '挥锤太频繁' });
        rtBroadcast(b.house, { type: 'hammer', userId: me.id, nick: client.nick,
          idx: Math.max(-1, Math.min(299, Math.floor(+b.idx))), fid: esc(b.fid || '') }, client);
        return send(res, 200, { ok: true });
      }
      return send(res, 400, { error: '未知实时消息类型' });
    }

    // 房屋详情（含布局）/ 访问记录
    const houseM = /^\/houses\/([^/]+)(\/visit)?$/.exec(urlPath);
    if (houseM) {
      if (!needAuth()) return;
      const targetId = decodeURIComponent(houseM[1]), sub = houseM[2] || '';
      const h = db.houses[targetId];
      if (!h) return send(res, 404, { error: '这户人家还没上传房屋' });
      if (sub === '' && method === 'GET')
        return send(res, 200, { house: { ...houseSummary(h), layout: h.layout, floor: h.floor, wall: h.wall } });
      if (sub === '/visit' && method === 'POST') {
        db.visits.push({ id: uid('v_'), visitorId: me.id, houseUserId: targetId, at: now() });
        if (db.visits.length > 5000) db.visits = db.visits.slice(-5000);
        persist();
        return send(res, 200, { ok: true });
      }
    }

    // 打砸/夺取结算：服务器校验防砸金、打砸卡、冷却、保护期、防重复
    if (urlPath === '/shop/smash-card' && method === 'POST') {
      if (!needAuth()) return;
      const b = await readBody(req);
      const lvl = Math.floor(+(b && b.level) || 0);
      const tier = SMASH_TIERS.find(t => t.lvl === lvl);
      if (!tier) return send(res, 400, { error: '无效的打砸卡等级（1~4）' });
      const tiers = ensureCardTiers(me.wallet);
      tiers[lvl] = (tiers[lvl] || 0) + 1;
      ensureCardTiers(me.wallet);
      persist();
      return send(res, 200, { ok: true, level: lvl, price: tier.price, smashCards: me.wallet.smashCards, smashCardTiers: tiers });
    }
    if (urlPath === '/raids' && method === 'POST') {
      if (!needAuth()) return;
      const b = await readBody(req);
      if (!b || !b.targetUserId || !b.clientRaidId) return send(res, 400, { error: '缺少目标或结算单号' });
      const dup = db.raids.find(r => r.attackerId === me.id && r.clientRaidId === b.clientRaidId);
      if (dup) return send(res, 200, { raid: dup, duplicate: true, smashCards: me.wallet.smashCards });
      const target = db.users[b.targetUserId], h = db.houses[b.targetUserId];
      if (!target || !h) return send(res, 404, { error: '目标房屋不存在' });
      if (b.targetUserId === me.id) return send(res, 400, { error: '不能砸自己家' });
      if (target.banned) return send(res, 403, { error: '对方账号已被封禁' });
      if ((h.protectionUntil || 0) > now())
        return send(res, 409, { error: '对方在保护期内，暂时不能砸', protectionUntil: h.protectionUntil });
      const cdMs = db.config.raidCooldownSec * 1000;
      const last = [...db.raids].reverse().find(r => r.attackerId === me.id && r.targetUserId === b.targetUserId);
      if (last && now() - last.at < cdMs)
        return send(res, 409, { error: '对这户人家的冷却还没结束', retryAfterSec: Math.ceil((cdMs - (now() - last.at)) / 1000) });
      const type = b.type === 'seize' ? 'seize' : 'smash';
      const pct = type === 'seize' ? 1 : Math.max(0, Math.min(1, +b.pct || 0));
      if (pct <= 0) return send(res, 400, { error: '破坏度为0，先砸点东西再结算' });
      let lootCoin = 0, lootFrag = 0, usedCard = false;
      if (h.deposit > 0) { // 事前防砸金：须对应等级打砸卡突破，抵扣保留房子原样
        const tiers = ensureCardTiers(me.wallet);
        const reqLvl = reqSmashTier(h.value);
        const useLvl = pickSmashTier(tiers, reqLvl);
        if (!useLvl) {
          const need = SMASH_TIERS[reqLvl - 1];
          return send(res, 403, { error: `对方房屋价值 ${h.value} 金币，需要 ${need.icon}${need.name}（${reqLvl}级）或更高级打砸卡` });
        }
        tiers[useLvl]--; ensureCardTiers(me.wallet); usedCard = true;
        lootCoin = Math.max(10, Math.round(h.deposit * pct));
        h.deposit = 0; h.damaged = false;
      } else { // 没放防砸金 = 默认不赎回，受损降级
        lootFrag = Math.max(2, Math.round((db.config.lootFragBase + pct * (db.config.lootFragMax - db.config.lootFragBase))));
        h.damaged = true;
      }
      h.protectionUntil = now() + db.config.protectMinutes * 60000;
      const raid = { id: uid('r_'), clientRaidId: String(b.clientRaidId), attackerId: me.id, attackerNick: me.nick,
        targetUserId: b.targetUserId, targetNick: target.nick, type, pct: +pct.toFixed(3),
        lootCoin, lootFrag, usedCard, at: now() };
      db.raids.push(raid); persist();
      return send(res, 200, { raid, smashCards: me.wallet.smashCards, smashCardTiers: ensureCardTiers(me.wallet), targetDeposit: h.deposit, protectionUntil: h.protectionUntil });
    }
    if (urlPath === '/raids/mine' && method === 'GET') {
      if (!needAuth()) return;
      return send(res, 200, { raids: db.raids.filter(r => r.attackerId === me.id || r.targetUserId === me.id).slice(-50).reverse() });
    }

    // 玩家悬赏：发布（预付赏金+10%手续费，游戏端扣币、服务端托管记录）/ 列表 / 接单领赏 / 到期退款
    if (urlPath === '/bounties' && method === 'POST') {
      if (!needAuth()) return;
      if (rateLimited('bounty:' + me.id, 10)) return send(res, 429, { error: '发布悬赏太频繁，歇一分钟' });
      const b = await readBody(req);
      if (b && !b.targetUserId && b.targetPublicId) { const tp = resolvePlayer(b.targetPublicId); if (tp) b.targetUserId = tp.id; }
      if (!b || !b.targetUserId) return send(res, 400, { error: '请选择悬赏目标邻居' });
      if (b.targetUserId === me.id) return send(res, 400, { error: '不能悬赏自己家' });
      const target = db.users[b.targetUserId], th = db.houses[b.targetUserId];
      if (!target || !th) return send(res, 404, { error: '目标邻居还没上传房屋' });
      if (target.banned) return send(res, 403, { error: '对方账号已被封禁' });
      const reward = Math.floor(+b.reward || 0);
      if (reward < db.config.bountyMinReward || reward > db.config.bountyMaxReward)
        return send(res, 400, { error: '赏金需在 ' + db.config.bountyMinReward + '–' + db.config.bountyMaxReward + ' 金币之间' });
      bountyLazyExpire();
      const open = db.bounties.filter(x => x.status === 'open');
      if (open.some(x => x.publisherId === me.id && x.targetUserId === b.targetUserId))
        return send(res, 409, { error: '你已经对这户人家挂了悬赏，等它完成或到期再发' });
      if (open.filter(x => x.publisherId === me.id).length >= 5)
        return send(res, 409, { error: '你同时挂着的悬赏已达 5 单上限' });
      if (open.filter(x => x.targetUserId === b.targetUserId).length >= 5)
        return send(res, 409, { error: '这户人家头上的悬赏已经够多了，换个目标吧' });
      const fee = Math.ceil(reward * db.config.bountyFeeRate);
      const bounty = { id: uid('b_'), publisherId: me.id, targetUserId: b.targetUserId,
        reward, fee, status: 'open', createdAt: now(),
        expiresAt: now() + db.config.bountyTtlHours * 3600000,
        claimedBy: null, claimedAt: null, claimRaidId: null, refundedAt: null };
      db.bounties.push(bounty);
      if (db.bounties.length > 2000) db.bounties = db.bounties.slice(-2000);
      persist();
      return send(res, 200, { ok: true, bounty: publicBounty(bounty, me.id), total: reward + fee });
    }
    if (urlPath === '/bounties' && method === 'GET') {
      if (!needAuth()) return;
      bountyLazyExpire();
      const list = db.bounties.filter(x => x.status === 'open'
        || (x.publisherId === me.id && (x.status === 'expired'
          || (x.status === 'claimed' && now() - (x.claimedAt || 0) < 7 * 86400000)
          || (x.status === 'refunded' && now() - (x.refundedAt || 0) < 86400000))));
      list.sort((a, b2) => b2.createdAt - a.createdAt);
      return send(res, 200, { bounties: list.slice(0, 100).map(x => publicBounty(x, me.id)),
        feeRate: db.config.bountyFeeRate, ttlHours: db.config.bountyTtlHours,
        minReward: db.config.bountyMinReward, maxReward: db.config.bountyMaxReward, serverTime: now() });
    }
    const bountyM = /^\/bounties\/([^/]+)\/(claim|refund)$/.exec(urlPath);
    if (bountyM && method === 'POST') {
      if (!needAuth()) return;
      const b = await readBody(req) || {};
      bountyLazyExpire();
      const bounty = db.bounties.find(x => x.id === decodeURIComponent(bountyM[1]));
      if (!bounty) return send(res, 404, { error: '悬赏不存在' });
      if (bountyM[2] === 'refund') { // 到期未完成：赏金退回发布者，手续费不退；只能退一次
        if (bounty.publisherId !== me.id) return send(res, 403, { error: '只有发布者能领到期退款' });
        if (bounty.status === 'refunded') return send(res, 409, { error: '这单悬赏已经退过款了' });
        if (bounty.status === 'claimed') return send(res, 409, { error: '悬赏已被接单完成，赏金已发给猎人' });
        if (bounty.status !== 'expired') return send(res, 409, { error: '悬赏还没到期，不能退款' });
        bounty.status = 'refunded'; bounty.refundedAt = now(); persist();
        return send(res, 200, { ok: true, refund: bounty.reward, feeKept: bounty.fee, bounty: publicBounty(bounty, me.id) });
      }
      // claim：接单砸成领赏。防刷：非发布者/非目标、未过期、未被领、须有发布后真实打砸记录
      if (bounty.publisherId === me.id) return send(res, 403, { error: '自己发的悬赏不能自己接单领赏' });
      if (bounty.targetUserId === me.id) return send(res, 403, { error: '不能领悬赏自己家的赏金' });
      if (bounty.status === 'claimed') return send(res, 409, { error: '这单悬赏已被别人拿下了' });
      if (bounty.status !== 'open') return send(res, 409, { error: '悬赏已到期，赏金退回发布者' });
      const usedRaidIds = new Set(db.bounties.filter(x => x.claimRaidId).map(x => x.claimRaidId));
      const raid = [...db.raids].reverse().find(r => r.attackerId === me.id
        && r.targetUserId === bounty.targetUserId && r.at >= bounty.createdAt && r.pct > 0
        && !usedRaidIds.has(r.id) && (!b.raidId || r.id === b.raidId));
      if (!raid) return send(res, 409, { error: '还没砸成这户人家：先开门打砸并结算（破坏度>0）再来领赏' });
      bounty.status = 'claimed'; bounty.claimedBy = me.id; bounty.claimedAt = now();
      bounty.claimRaidId = raid.id; persist();
      return send(res, 200, { ok: true, reward: bounty.reward, bounty: publicBounty(bounty, me.id) });
    }

    return send(res, 404, { error: '接口不存在: ' + method + ' ' + urlPath });
  } catch (e) {
    console.error('[server]', e);
    return send(res, 500, { error: '服务器内部错误' });
  }
});
server.listen(PORT, HOST, () => {
  console.log('《开局一间毛坯房》服务端已启动');
  console.log('  游戏:  http://127.0.0.1:' + PORT + '/game');
  console.log('  后台:  http://127.0.0.1:' + PORT + '/admin');
  console.log('  数据:  ' + DATA_FILE);
  if (ADMIN_PASSWORD === 'admin123') console.log('  ⚠ 后台口令是默认值 admin123，仅限本地测试；公网部署必须用环境变量 ADMIN_PASSWORD 改掉');
});
process.on('SIGINT', () => { persistNow(); process.exit(0); });
