// Mock auth + cloud-save server for local testing. Zero dependencies (Node http only).
// Run: node server/mock-auth-server.js   (PORT env optional, default 8787)
// Data persists to server/data.json (gitignored). NOT for production:
// passwords are salted-hash stored, but there is no rate limiting / TLS / account recovery.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 8787;
const DATA_FILE = path.join(__dirname, 'data.json');
let db = { users: {}, tokens: {} };
try { db = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); } catch (e) { /* fresh */ }
if (!db.users) db.users = {};
if (!db.tokens) db.tokens = {};
function persist() { fs.writeFileSync(DATA_FILE, JSON.stringify(db)); }
function hash(pw, salt) { return crypto.createHash('sha256').update(salt + ':' + pw).digest('hex'); }
function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
  });
  res.end(body);
}
function readBody(req) {
  return new Promise(resolve => {
    let buf = '';
    req.on('data', c => { buf += c; if (buf.length > 5 * 1024 * 1024) req.destroy(); });
    req.on('end', () => { try { resolve(JSON.parse(buf || '{}')); } catch (e) { resolve(null); } });
  });
}
function authUser(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  return m ? db.tokens[m[1]] : null;
}
function issueToken(account) {
  const token = crypto.randomBytes(24).toString('hex');
  db.tokens[token] = account;
  persist();
  return token;
}

const server = http.createServer(async (req, res) => {
  const url = req.url.split('?')[0];
  if (req.method === 'OPTIONS') return send(res, 204, {});
  if (url === '/health' && req.method === 'GET')
    return send(res, 200, { ok: true, users: Object.keys(db.users).length, time: new Date().toISOString() });

  if (url === '/register' && req.method === 'POST') {
    const b = await readBody(req);
    if (!b || !b.account || !b.password) return send(res, 400, { error: '账号和密码不能为空' });
    if (db.users[b.account]) return send(res, 409, { error: '账号已存在，直接登录' });
    const salt = crypto.randomBytes(8).toString('hex');
    db.users[b.account] = { salt, pw: hash(b.password, salt), cloud: null, createdAt: Date.now() };
    persist();
    return send(res, 200, { account: b.account, token: issueToken(b.account) });
  }
  if (url === '/login' && req.method === 'POST') {
    const b = await readBody(req);
    const u = b && db.users[b.account];
    if (!u || u.pw !== hash(b.password || '', u.salt))
      return send(res, 401, { error: '账号或密码不对（没注册先点注册）' });
    return send(res, 200, { account: b.account, token: issueToken(b.account) });
  }
  if (url === '/cloud' && req.method === 'GET') {
    const account = authUser(req);
    if (!account) return send(res, 401, { error: '未登录或登录已失效' });
    const cloud = db.users[account].cloud;
    if (!cloud) return send(res, 200, { save: null, version: 0, updatedAt: null });
    return send(res, 200, cloud);
  }
  if (url === '/cloud' && req.method === 'PUT') {
    const account = authUser(req);
    if (!account) return send(res, 401, { error: '未登录或登录已失效' });
    const b = await readBody(req);
    if (!b || !b.save || typeof b.save !== 'object') return send(res, 400, { error: '存档内容无效' });
    const cur = db.users[account].cloud;
    const curVersion = cur ? cur.version : 0;
    if (!b.force && (b.baseVersion || 0) !== curVersion)
      return send(res, 409, { error: '云存档版本冲突', cloud: cur });
    const cloud = { save: b.save, version: curVersion + 1, updatedAt: new Date().toISOString() };
    db.users[account].cloud = cloud;
    persist();
    return send(res, 200, { version: cloud.version, updatedAt: cloud.updatedAt });
  }
  return send(res, 404, { error: '接口不存在: ' + req.method + ' ' + url });
});
server.listen(PORT, () => console.log('mock-auth-server listening on http://127.0.0.1:' + PORT));
