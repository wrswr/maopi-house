// 服务端全流程自动化测试：起临时服务 → 注册A上传房屋 → 注册B查邻居/打砸结算 → 后台查/封禁
// 运行：node tests/server-api.test.js
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PORT = 18787;
const BASE = 'http://127.0.0.1:' + PORT;
const dataFile = path.join(os.tmpdir(), 'maopi-test-' + Date.now() + '.json');
let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name); } }
async function api(p, opts = {}) {
  const r = await fetch(BASE + p, { method: opts.method || 'GET',
    headers: { 'Content-Type': 'application/json', ...(opts.token ? { Authorization: 'Bearer ' + opts.token } : {}),
      ...(opts.admin ? { 'X-Admin-Token': opts.admin } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined });
  let d = null; try { d = await r.json(); } catch (e) {}
  return { status: r.status, d };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')],
    { env: { ...process.env, PORT: String(PORT), HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin', DATA_FILE: dataFile, TAPTAP_MOCK: '1' },
      stdio: ['ignore', 'pipe', 'pipe'] });
  let srvErr = '';
  srv.stderr.on('data', c => { srvErr += c; });
  try {
    for (let i = 0; i < 50; i++) { try { const r = await api('/health'); if (r.d && r.d.ok) break; } catch (e) {} await sleep(200); }
    ok((await api('/health')).d.ok, 'health');
    ok((await api('/config')).d.config.smashCardRate === 0.15, 'config 下发打砸卡掉率');

    // 注册 A（房主，放防砸金）并上传房屋
    const a = await api('/register', { method: 'POST', body: { account: 'alice', password: '123456', nick: '小爱' } });
    ok(a.status === 200 && a.d.token, '注册 A');
    ok((await api('/register', { method: 'POST', body: { account: 'alice', password: '123456' } })).status === 409, '重复注册 409');
    ok((await api('/login', { method: 'POST', body: { account: 'alice', password: 'wrong' } })).status === 401, '错密码 401');
    const addrA = { prov: '广东', city: '广州', district: '越秀区', town: '洪桥街道', community: '阳光花园', building: 3, unit: 1, room: 502 };
    const layout = [['sofa', -1.9, -2.5, 0, 0, 0, -1], ['coffee_table', -1.9, -1.15, 0, 0, 0, -1]];
    const emptyB = await api('/house', {method:'PUT',token:a.d.token,body:{layout:[],area:135,layoutType:'three2',addr:addrA}});
    ok(emptyB.d.house?.layoutType === 'three2' && emptyB.d.house.area === 135,'三室两厅空户型同步');
    const upA = await api('/house', { method: 'PUT', token: a.d.token, body: { layout, area: 100, floor: 0, wall: 0, value: 1000, deposit: 1000, addr: addrA, intro: '温馨小家，欢迎来做客！', nick: '小爱' } });
    ok(upA.status === 200 && upA.d.house.deposit === 1000, 'A 上传房屋+防砸金');

    // 云存档版本冲突语义保留
    ok((await api('/cloud', { method: 'PUT', token: a.d.token, body: { save: { coin: 5 }, baseVersion: 0 } })).d.version === 1, '云存档上传 v1');
    ok((await api('/cloud', { method: 'PUT', token: a.d.token, body: { save: { coin: 6 }, baseVersion: 0 } })).status === 409, '云存档冲突 409');

    // 注册 B，查邻居/地区/随机匹配
    const b = await api('/register', { method: 'POST', body: { account: 'bob', password: '123456', nick: '大壮' } });
    ok(b.status === 200 && b.d.user.smashCards === 1, '注册 B 带初始打砸卡');
    await api('/house', { method: 'PUT', token: b.d.token, body: { layout, area: 60, value: 500, deposit: 0,
      addr: { prov: '广东', city: '深圳', district: '南山区', town: '粤海街道', community: '海景苑', building: 1, unit: 2, room: 801 }, intro: '海景小窝', nick: '大壮' } });
    const nb = await api('/neighbors?prov=' + encodeURIComponent('广东'), { token: b.d.token });
    ok(nb.d.neighbors.length === 1 && nb.d.neighbors[0].nick === '小爱', 'B 按省查到真人邻居 A');
    ok(nb.d.regions.prov['广东'] === 2 && nb.d.regions.totalPlayers === 2, '地区真实人数聚合');
    const rnd = await api('/neighbors/random', { token: b.d.token });
    ok(rnd.d.neighbor && rnd.d.neighbor.nick === '小爱', '随机匹配邻居排除自己');

    // 互看：详情含布局 + 访问记录；留言功能已下线，接口不存在
    const detail = await api('/houses/' + a.d.user.id, { token: b.d.token });
    ok(detail.d.house.layout.length === 2, 'B 看到 A 的布局清单');
    ok((await api('/houses/' + a.d.user.id + '/visit', { method: 'POST', token: b.d.token })).d.ok, '访问记录');
    ok((await api('/houses/' + a.d.user.id + '/messages', { method: 'POST', token: b.d.token, body: { text: '你好' } })).status === 404, '留言接口已删除 404');
    ok((await api('/houses/' + a.d.user.id + '/messages', { token: a.d.token })).status === 404, '留言读取已删除 404');
    ok(!('messageCount' in detail.d.house), '房屋详情无留言计数');

    // 打砸结算：防砸金须打砸卡，抵扣保留，防重复，保护期
    const raidBody = { targetUserId: a.d.user.id, clientRaidId: 'test-raid-1', type: 'smash', pct: 0.5 };
    const raid = await api('/raids', { method: 'POST', token: b.d.token, body: raidBody });
    ok(raid.status === 200 && raid.d.raid.usedCard && raid.d.raid.lootCoin === 500, '打砸卡突破防砸金抵扣500');
    ok(raid.d.smashCards === 0 && raid.d.targetDeposit === 0, '扣卡且防砸金消耗');
    const dup = await api('/raids', { method: 'POST', token: b.d.token, body: raidBody });
    ok(dup.d.duplicate === true, '防重复结算');
    const again = await api('/raids', { method: 'POST', token: b.d.token, body: { ...raidBody, clientRaidId: 'test-raid-2' } });
    ok(again.status === 409, '保护期内不能再砸 409');

    // TapTap 占位（mock 模式）
    const tt = await api('/auth/taptap', { method: 'POST', body: { code: 'demo-code', nick: 'Tap玩家' } });
    ok(tt.status === 200 && tt.d.user.provider === 'taptap', 'TapTap 登录占位(mock)');

    // 后台：登录/总览/改参数/封禁
    ok((await api('/admin/api/login', { method: 'POST', body: { password: 'nope' } })).status === 401, '后台错口令 401');
    const adm = await api('/admin/api/login', { method: 'POST', body: { password: 'test-admin' } });
    ok(!!adm.d.token, '后台登录');
    const ov = await api('/admin/api/overview', { admin: adm.d.token });
    ok(ov.d.users === 3 && ov.d.raids === 1 && ov.d.visits === 1, '后台总览数据');
    ok((await api('/admin/api/messages', { admin: adm.d.token })).status === 404, '后台留言审核已删除 404');
    ok(!('messages' in ov.d), '后台总览无留言统计');
    const cfg = await api('/admin/api/config', { method: 'PUT', admin: adm.d.token, body: { announcement: '今晚维护', smashCardRate: 0.2 } });
    ok(cfg.d.config.announcement === '今晚维护' && (await api('/config')).d.config.smashCardRate === 0.2, '后台改公告/经济参数并下发');
    ok((await api('/admin/api/users/' + b.d.user.id + '/ban', { method: 'POST', admin: adm.d.token })).d.banned, '后台封禁 B');
    ok((await api('/me', { token: b.d.token })).status === 401, '封禁后 token 失效');
    ok((await api('/admin/api/users/' + b.d.user.id + '/unban', { method: 'POST', admin: adm.d.token })).status === 200, '后台解封');
    ok((await api('/login', { method: 'POST', body: { account: 'bob', password: '123456' } })).status === 200, '解封后可登录');
    ok((await api('/admin/api/overview')).status === 401, '无后台 token 拒绝');
    // 自查优化：参数钳制/防砸金封顶/gzip
    const cfg2 = await api('/admin/api/config', { method: 'PUT', admin: adm.d.token, body: { smashCardRate: 99, raidCooldownSec: -5 } });
    ok(cfg2.d.config.smashCardRate === 1 && cfg2.d.config.raidCooldownSec === 0, '后台参数钳制到合法范围');
    const relogin = await api('/login', { method: 'POST', body: { account: 'alice', password: '123456' } });
    const capped = await api('/house', { method: 'PUT', token: relogin.d.token, body: { layout, area: 100, value: 1000, deposit: 99999999, addr: addrA } });
    ok(capped.d.house.deposit === 1000, '防砸金不得超过房屋等值价');
    const gz = await fetch(BASE + '/game', { headers: { 'Accept-Encoding': 'gzip' } });
    ok(gz.headers.get('content-encoding') === 'gzip' && !!gz.headers.get('etag'), '游戏页 gzip+ETag');
    await gz.text();
    // 玩家悬赏：发布托管/列表/自己不可接/无打砸记录不可领/砸成领赏/防重复/到期退款
    const carol = await api('/register', { method: 'POST', body: { account: 'carol', password: '123456', nick: '阿May' } });
    const dave = await api('/register', { method: 'POST', body: { account: 'dave', password: '123456', nick: '老周' } });
    await api('/house', { method: 'PUT', token: dave.d.token, body: { layout, area: 100, value: 800, deposit: 0,
      addr: { prov: '广东', city: '东莞', district: '南城街道', town: '南城街道', community: '临江苑', building: 2, unit: 1, room: 301 }, intro: '老周家', nick: '老周' } });
    const bobTok = (await api('/login', { method: 'POST', body: { account: 'bob', password: '123456' } })).d.token;
    ok((await api('/bounties', { method: 'POST', token: carol.d.token, body: { targetUserId: carol.d.user.id, reward: 500 } })).status === 400, '悬赏: 不能悬赏自己');
    ok((await api('/bounties', { method: 'POST', token: carol.d.token, body: { targetUserId: dave.d.user.id, reward: 50 } })).status === 400, '悬赏: 赏金低于下限拒绝');
    const pub = await api('/bounties', { method: 'POST', token: carol.d.token, body: { targetUserId: dave.d.user.id, reward: 500 } });
    ok(pub.status === 200 && pub.d.bounty.fee === 50 && pub.d.total === 550 && pub.d.bounty.status === 'open'
      && pub.d.bounty.expiresAt - pub.d.bounty.createdAt >= 23.9 * 3600000, '悬赏: 发布托管 赏金500+手续费50 挂24h');
    const bid = pub.d.bounty.id;
    ok((await api('/bounties', { method: 'POST', token: carol.d.token, body: { targetUserId: dave.d.user.id, reward: 300 } })).status === 409, '悬赏: 同发布者同目标重复挂单拒绝');
    const blist = await api('/bounties', { token: bobTok });
    ok(blist.d.bounties.some(x => x.id === bid && !x.mine && x.targetNick === '老周' && x.reward === 500), '悬赏: 猎人列表可见可接单');
    const mlist = await api('/bounties', { token: carol.d.token });
    ok(mlist.d.bounties.some(x => x.id === bid && x.mine), '悬赏: 发布者列表标记 mine');
    ok((await api('/bounties/' + bid + '/claim', { method: 'POST', token: carol.d.token, body: {} })).status === 403, '悬赏: 自己发的不能自己接单领赏');
    ok((await api('/bounties/' + bid + '/claim', { method: 'POST', token: bobTok, body: {} })).status === 409, '悬赏: 没砸成不能领赏');
    const braid = await api('/raids', { method: 'POST', token: bobTok, body: { targetUserId: dave.d.user.id, clientRaidId: 'bounty-raid-1', type: 'smash', pct: 0.5 } });
    ok(braid.status === 200 && braid.d.raid.pct === 0.5, '悬赏: 猎人砸成目标结算');
    const claim = await api('/bounties/' + bid + '/claim', { method: 'POST', token: bobTok, body: { raidId: braid.d.raid.id } });
    ok(claim.status === 200 && claim.d.reward === 500 && claim.d.bounty.status === 'claimed', '悬赏: 砸成领赏500');
    ok((await api('/bounties/' + bid + '/claim', { method: 'POST', token: bobTok, body: {} })).status === 409, '悬赏: 防重复领取');
    ok((await api('/bounties/' + bid + '/refund', { method: 'POST', token: carol.d.token, body: {} })).status === 409, '悬赏: 已完成不可退款');
    // 到期退款：后台把挂单时长调 0 小时模拟到期
    await api('/admin/api/config', { method: 'PUT', admin: adm.d.token, body: { bountyTtlHours: 0 } });
    const pub2 = await api('/bounties', { method: 'POST', token: carol.d.token, body: { targetUserId: dave.d.user.id, reward: 300 } });
    const bid2 = pub2.d.bounty.id;
    const elist = await api('/bounties', { token: carol.d.token });
    ok(elist.d.bounties.some(x => x.id === bid2 && x.status === 'expired'), '悬赏: 到期自动标记 expired');
    ok((await api('/bounties/' + bid2 + '/claim', { method: 'POST', token: bobTok, body: {} })).status === 409, '悬赏: 到期不可领赏');
    ok((await api('/bounties/' + bid2 + '/refund', { method: 'POST', token: bobTok, body: {} })).status === 403, '悬赏: 非发布者不能领退款');
    const refund = await api('/bounties/' + bid2 + '/refund', { method: 'POST', token: carol.d.token, body: {} });
    ok(refund.status === 200 && refund.d.refund === 300 && refund.d.feeKept === 30, '悬赏: 到期退赏金300 手续费30不退');
    ok((await api('/bounties/' + bid2 + '/refund', { method: 'POST', token: carol.d.token, body: {} })).status === 409, '悬赏: 退款防重复');
    await api('/admin/api/config', { method: 'PUT', admin: adm.d.token, body: { bountyTtlHours: 24 } });
    // 永久ID / 搜索锁定 / 搬家改名通知
    const meCarol = await api('/me', { token: carol.d.token });
    ok(/^MH\d{8}$/.test(meCarol.d.user.publicId), '永久ID: 服务端发放 MH+8位 ' + meCarol.d.user.publicId);
    const davePid = (await api('/players/search?q=' + encodeURIComponent('老周'), { token: carol.d.token })).d.players[0]?.publicId;
    ok(/^MH\d{8}$/.test(davePid || '') && davePid !== meCarol.d.user.publicId, '永久ID: 按昵称搜到目标及ID ' + davePid);
    const byId = await api('/players/search?q=' + encodeURIComponent(davePid.toLowerCase()), { token: carol.d.token });
    ok(byId.d.players[0]?.userId === dave.d.user.id && byId.d.players[0]?.addr?.community === '临江苑', '搜索: 小写永久ID精确命中+当前地址');
    ok((await api('/players/search?q=' + encodeURIComponent(davePid.slice(2)), { token: carol.d.token })).d.players[0]?.publicId === davePid, '搜索: 纯数字也能查永久ID');
    ok((await api('/tracks', { method: 'POST', token: carol.d.token, body: { publicId: meCarol.d.user.publicId } })).status === 400, '锁定: 不能锁定自己');
    const trk = await api('/tracks', { method: 'POST', token: carol.d.token, body: { publicId: davePid } });
    ok(trk.d.ok && trk.d.player.tracked && trk.d.player.publicId === davePid, '锁定: 按永久ID锁定成功');
    ok((await api('/tracks', { method: 'POST', token: carol.d.token, body: { publicId: davePid } })).d.already === true, '锁定: 重复锁定幂等');
    const evtStream = async token => {
      const ctrl = new AbortController();
      const r = await fetch(BASE + '/events/stream?token=' + token, { signal: ctrl.signal });
      const events = []; let buf = '';
      const reader = r.body.getReader(); const dec = new TextDecoder();
      (async () => { try { for (;;) { const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value); let i; while ((i = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (line.startsWith('data: ')) events.push(JSON.parse(line.slice(6))); } } } catch (e) {} })();
      return { events, close: () => ctrl.abort() };
    };
    const es1 = await evtStream(carol.d.token); await sleep(250);
    ok(es1.events.some(e => e.type === 'hello' && e.publicId === meCarol.d.user.publicId), '通知: 个人事件通道连通带自己永久ID');
    const daveAddr2 = { prov: '广东', city: '佛山', district: '禅城区', town: '祖庙街道', community: '新居苑', building: 5, unit: 1, room: 602 };
    await api('/house', { method: 'PUT', token: dave.d.token, body: { layout, area: 100, value: 800, deposit: 0, addr: daveAddr2, intro: '搬新家', nick: '周师傅' } });
    await sleep(350);
    const ev1 = es1.events.find(e => e.type === 'track');
    ok(ev1 && ev1.notification.kind === 'rename_move' && ev1.notification.oldNick === '老周'
      && ev1.notification.newNick === '周师傅' && ev1.notification.newAddr.community === '新居苑'
      && ev1.notification.targetPublicId === davePid, '通知: 搬家+改名实时推送,永久ID不变');
    const trkList = await api('/tracks', { token: carol.d.token });
    ok(trkList.d.tracks[0]?.nick === '周师傅' && trkList.d.tracks[0]?.addr?.city === '佛山'
      && trkList.d.tracks[0]?.publicId === davePid, '锁定列表: 跟住新昵称新地址');
    ok((await api('/players/search?q=' + encodeURIComponent(davePid), { token: carol.d.token })).d.players[0]?.nick === '周师傅', '搜索: 改名后按永久ID仍命中');
    await api('/notifications/ack', { method: 'POST', token: carol.d.token, body: { ids: [ev1.notification.id] } });
    es1.close(); await sleep(250);
    // 离线期间搬家: 下次连上补发未读
    await api('/house', { method: 'PUT', token: dave.d.token, body: { layout, area: 100, value: 800, deposit: 0,
      addr: { ...daveAddr2, community: '又搬苑', room: 701 }, intro: '又搬', nick: '周师傅' } });
    const es2 = await evtStream(carol.d.token); await sleep(300);
    const hello2 = es2.events.find(e => e.type === 'hello');
    ok(hello2 && hello2.notifications.length === 1 && hello2.notifications[0].kind === 'move'
      && hello2.notifications[0].newAddr.community === '又搬苑', '通知: 离线搬家下次登录补发未读');
    await api('/notifications/ack', { method: 'POST', token: carol.d.token, body: {} });
    es2.close(); await sleep(200);
    ok((await api('/tracks/' + davePid, { method: 'DELETE', token: carol.d.token })).d.removed === true, '锁定: 取消锁定');
    await api('/house', { method: 'PUT', token: dave.d.token, body: { layout, area: 100, value: 800, deposit: 0,
      addr: { ...daveAddr2, community: '没人管苑' }, intro: 'x', nick: '周师傅' } });
    const es3 = await evtStream(carol.d.token); await sleep(300);
    ok(es3.events.find(e => e.type === 'hello')?.notifications.length === 0, '通知: 取消锁定后搬家不再通知');
    es3.close();

    // 实时碰面：SSE 房间频道 pos/chat 广播 + 在线状态
    const aTok = relogin.d.token;
    const bLogin = await api('/login', { method: 'POST', body: { account: 'bob', password: '123456' } });
    const stream = async (token, house) => {
      const ctrl = new AbortController();
      const r = await fetch(BASE + '/rt/stream?house=' + house + '&token=' + token, { signal: ctrl.signal });
      const events = []; let buf = '';
      const reader = r.body.getReader(); const dec = new TextDecoder();
      (async () => { try { for (;;) { const { done, value } = await reader.read(); if (done) break;
        buf += dec.decode(value); let i; while ((i = buf.indexOf('\n\n')) >= 0) {
          const line = buf.slice(0, i); buf = buf.slice(i + 2);
          if (line.startsWith('data: ')) events.push(JSON.parse(line.slice(6))); } } } catch (e) {} })();
      return { events, close: () => ctrl.abort() };
    };
    const aId = a.d.user.id;
    const sa = await stream(aTok, aId); await sleep(200);
    const sb = await stream(bLogin.d.token, aId); await sleep(300);
    ok(sa.events.some(e => e.type === 'join'), '实时: 房主收到访客进门');
    ok(sb.events.some(e => e.type === 'roster' && e.peers.length === 1), '实时: 访客看到屋里房主');
    await api('/rt/send', { method: 'POST', token: bLogin.d.token, body: { house: aId, type: 'pos', x: 1.5, z: -2, face: 0, moving: true } });
    await sleep(250);
    ok(sa.events.some(e => e.type === 'pos' && e.x === 1.5 && e.moving), '实时: 位置同步广播');
    const freeChat = await api('/rt/send', { method: 'POST', token: bLogin.d.token, body: { house: aId, type: 'chat', text: '别砸我家 加微信' } });
    ok(freeChat.status === 400, '实时: 自由文本拒绝(只发常用语)');
    const chat = await api('/rt/send', { method: 'POST', token: bLogin.d.token, body: { house: aId, type: 'chat', text: '大哥手下留情，别砸我家！' } });
    await sleep(250);
    ok(chat.d.text === '大哥手下留情，别砸我家！' && sa.events.some(e => e.type === 'chat' && e.text === chat.d.text), '实时: 常用语气泡广播不落盘');
    const dbRaw = fs.readFileSync(dataFile, 'utf8');
    ok(!dbRaw.includes('大哥手下留情') && !dbRaw.includes('"messages"'), '实时: 聊天不存档(数据文件无聊天/留言)');
    const nb2 = await api('/neighbors', { token: bLogin.d.token });
    ok(nb2.d.neighbors.some(n => n.userId === aId && n.online && n.atHome), '实时: 邻居卡在线/在家中');
    sb.close(); await sleep(300);
    ok(sa.events.some(e => e.type === 'leave'), '实时: 离开广播');
    sa.close();
  } catch (e) {
    fail++; console.log('FAIL 异常', e.message, srvErr.slice(0, 500));
  } finally {
    srv.kill('SIGINT');
    await sleep(300);
    try { fs.unlinkSync(dataFile); } catch (e) {}
  }
  console.log(`\nserver-api: ${pass} pass, ${fail} fail`);
  process.exit(fail ? 1 : 0);
})();
