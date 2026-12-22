// Regen thumbs from HD GLB (server version) for aircon/desk/gaming_chair.
// Embedded aircon is the old black outdoor unit; HD is white indoor unit.
// Usage: node tests/regen-hd-thumbs.mjs [--write]
import { spawn } from 'child_process';
import fs from 'fs'; import os from 'os'; import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const IDS = ['aircon', 'desk', 'gaming_chair'];
const srv = spawn(process.execPath, [ROOT + '/server/server.js'], {
  env: { ...process.env, PORT: '18789', HOST: '127.0.0.1', ADMIN_PASSWORD: 'test-admin',
    DATA_FILE: path.join(os.tmpdir(), 'maopi-thumb-' + Date.now() + '.json') },
  stdio: ['ignore', 'pipe', 'pipe'] });
for (let i = 0; i < 60; i++) { try { const r = await fetch('http://127.0.0.1:18789/health'); if (r.ok) break; } catch (e) {} await sleep(250); }
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9265;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-hdthumb-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { version = await r.json(); break; } } catch (e) {} await sleep(250); }
if (!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map(); const errors = [];
ws.onmessage = ev => { const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    errors.push(m.params.args.map(a => a.value || a.description || '').join(' ')); };
const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });
const { browserContextId } = await send('Target.createBrowserContext');
const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
const evl = async expr => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
await send('Page.enable', {}, sessionId); await send('Runtime.enable', {}, sessionId);
const seed = { frag: 99999, coin: 99999, unlocked: IDS, counts: Object.fromEntries(IDS.map(id => [id, 1])),
  layout: IDS.map((id, i) => [id, -3 + i * 3, 0, 0, 0, 0, -1, 0, 1]),
  floor: 0, wall: 0, points: 6, area: 100, testGrant10000: 1, customItems: [] };
await send('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('maopi_diy',${JSON.stringify(JSON.stringify(seed))})}catch(e){}` }, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false }, sessionId);
await send('Page.navigate', { url: 'http://127.0.0.1:18789/game' }, sessionId);
for (let i = 0; i < 400; i++) { if (await evl('!!(window.__maopi&&window.__ld&&__ld.done)').catch(() => false)) break; await sleep(300); }
await sleep(5000); // HD GLB on-demand upgrade
const info = await evl(`__maopi.placed().map(o=>{let dark=0,tot=0;o.traverse(m=>{if(m.isMesh&&m.material&&m.material.color){tot++;const c=m.material.color;if(0.2126*c.r+0.7152*c.g+0.0722*c.b<0.07)dark++}});return{id:o.userData.id,meshes:tot,dark}})`);
console.log('HD materials', JSON.stringify(info));
const thumbs = await evl(`(() => {
  const THREE = __maopi.THREE, renderer = __maopi.renderer, out = {};
  renderer.setPixelRatio(1); renderer.setSize(220, 220, false);
  for (const id of ${JSON.stringify(IDS)}) {
    const src = __maopi.placed().find(o => o.userData.id === id);
    if (!src) { out[id] = null; continue; }
    const obj = src.clone(true);
    obj.traverse(o => { if (o.name === 'hitProxy') o.visible = false; });
    const scene = new THREE.Scene(); scene.background = new THREE.Color(0xf7ecd7);
    scene.add(new THREE.HemisphereLight(0xfff6e6, 0x9a7f68, 0.65));
    const sun = new THREE.DirectionalLight(0xfff1dd, 1.25); sun.position.set(3, 5, 4); scene.add(sun);
    const fill = new THREE.DirectionalLight(0xdfeaf2, 0.3); fill.position.set(-4, 2, 3); scene.add(fill);
    scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj);
    const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    obj.position.sub(center);
    const maxDim = Math.max(size.x, size.y, size.z * 0.7);
    const dist = maxDim / (2 * Math.tan(17.5 * Math.PI / 180)) * 1.22;
    const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    const dir = id === 'aircon' ? new THREE.Vector3(0.38, 0.28, 1) : new THREE.Vector3(0.72, 0.52, 1);
    cam.position.copy(dir.normalize().multiplyScalar(dist)); cam.lookAt(0, 0, 0);
    renderer.render(scene, cam);
    out[id] = renderer.domElement.toDataURL('image/jpeg', 0.86);
  }
  return out;
})()`);
for (const id of IDS) {
  if (!thumbs[id]) { console.log('MISSING', id); continue; }
  fs.writeFileSync(ROOT + '/docs/store/playtest/fix-ab-thumb-' + id + '.jpg',
    Buffer.from(thumbs[id].split(',')[1], 'base64'));
  console.log('thumb', id, thumbs[id].length);
}
if (process.argv.includes('--write')) {
  let html = fs.readFileSync(ROOT + '/src/index.html', 'utf8');
  for (const id of IDS) {
    const re = new RegExp('("' + id + '":\\{"glb":"[^"]+","thumb":")data:image/jpeg;base64,[^"]+(")');
    if (!re.test(html)) throw new Error('thumb slot not found ' + id);
    html = html.replace(re, '$1' + thumbs[id] + '$2');
  }
  fs.writeFileSync(ROOT + '/src/index.html', html);
  console.log('written', html.length);
}
const real = errors.filter(e => !/ERR_ABORTED|EventSource|404/.test(e));
console.log('errors', JSON.stringify(real.slice(0, 5)));
chrome.kill(); srv.kill();
process.exit(IDS.some(id => !thumbs[id]) || real.length ? 1 : 0);
