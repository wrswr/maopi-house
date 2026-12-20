// Regenerate mall thumbnails for DEFAULT_COLORS items with the in-game renderer.
// Usage: node tests/regen-mall-thumbs.mjs [--write]
// Without --write, writes /tmp/mall-thumbs.json only.
import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const IDS = ['sofa','armchair','bed','rug','floor_lamp','wardrobe','wardrobe2','bookshelf','drawer',
 'dining_table','coffee_table','side_table','rocking_chair','fridge','washer','stove','sideboard',
 'nightstand','shoe_cabinet','shelf_rack','vanity','cat_tree','aircon','mirror','console','laptop',
 'gaming_chair','monitor','exercise_bike','robot_vacuum','air_purifier','floor_fan','ceiling_lamp',
 'eye_lamp','microwave','humidifier','auto_feeder','pillow','cat_bed','dog_bed','wall_clock',
 'photo_frame','vase','cat_statue','desk','tv_console','dining_chair','tv'];
const chromeBin = process.env.HOME + '/.cache/ms-playwright/chromium-1259/chrome-linux64/chrome';
const PORT = 9263;
const chrome = spawn(chromeBin, ['--headless', '--remote-debugging-port=' + PORT,
  '--user-data-dir=/tmp/maopi-thumb-profile-' + Date.now(), '--no-sandbox', '--disable-gpu',
  '--use-angle=swiftshader', '--enable-unsafe-swiftshader', 'about:blank'], { stdio: 'pipe' });
let version = null;
for (let i = 0; i < 60; i++) {
  try { const r = await fetch(`http://127.0.0.1:${PORT}/json/version`); if (r.ok) { version = await r.json(); break; } } catch (e) {}
  await sleep(250);
}
if (!version) throw new Error('chrome CDP not up');
const ws = new WebSocket(version.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let msgId = 0; const pending = new Map(); const errors = [];
ws.onmessage = ev => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { const { res, rej } = pending.get(m.id); pending.delete(m.id);
    m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }
  else if (m.method === 'Runtime.exceptionThrown')
    errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error')
    errors.push('console: ' + m.params.args.map(a => a.value || a.description || '').join(' '));
};
function send(method, params = {}, sessionId) {
  return new Promise((res, rej) => { const id = ++msgId; pending.set(id, { res, rej });
    ws.send(JSON.stringify({ id, method, params, sessionId })); });
}
const { browserContextId } = await send('Target.createBrowserContext');
const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId });
const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
async function evl(expr) {
  const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }, sessionId);
  if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}
await send('Page.enable', {}, sessionId);
await send('Runtime.enable', {}, sessionId);
const seed = {
  frag: 99999, coin: 99999, unlocked: IDS, counts: Object.fromEntries(IDS.map(id => [id, 1])),
  layout: IDS.map((id, i) => [id, -7 + (i % 8) * 2, -4 + Math.floor(i / 8) * 1.6, 0, 0, 0, -1, 0, 1]),
  floor: 0, wall: 0, points: 6, area: 200, testGrant10000: 1, customItems: [],
};
await send('Page.addScriptToEvaluateOnNewDocument', {
  source: `try{localStorage.setItem('maopi_diy',${JSON.stringify(JSON.stringify(seed))})}catch(e){}`,
}, sessionId);
await send('Emulation.setDeviceMetricsOverride', { width: 960, height: 640, deviceScaleFactor: 1, mobile: false }, sessionId);
await send('Page.navigate', { url: 'file://' + ROOT + '/src/index.html' }, sessionId);
for (let i = 0; i < 400; i++) {
  if (await evl('!!(window.__maopi&&window.__ld&&__ld.done)').catch(() => false)) break;
  await sleep(300);
}
const placedCount = await evl('__maopi.placed().length');
console.log('placed', placedCount, 'of', IDS.length);
const thumbs = await evl(`(() => {
  const THREE = __maopi.THREE, renderer = __maopi.renderer;
  const ids = ${JSON.stringify(IDS)};
  const out = {};
  renderer.setPixelRatio(1); renderer.setSize(200, 200, false);
  for (const id of ids) {
    const src = __maopi.placed().find(o => o.userData.id === id);
    if (!src) { out[id] = null; continue; }
    const obj = src.clone(true);
    obj.traverse(o => { if (o.name === 'hitProxy') o.visible = false; });
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf7ecd7);
    scene.add(new THREE.HemisphereLight(0xfff6e6, 0x9a7f68, 0.55));
    const sun = new THREE.DirectionalLight(0xfff1dd, 1.15); sun.position.set(3, 5, 4); scene.add(sun);
    const fill = new THREE.DirectionalLight(0xdfeaf2, 0.25); fill.position.set(-4, 2, 3); scene.add(fill);
    scene.add(obj);
    const box = new THREE.Box3().setFromObject(obj);
    const center = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
    obj.position.sub(center);
    const maxDim = Math.max(size.x, size.y, size.z * 0.7);
    const dist = maxDim / (2 * Math.tan(17.5 * Math.PI / 180)) * 1.28;
    const cam = new THREE.PerspectiveCamera(35, 1, 0.01, 100);
    const dir = id === 'tv' ? new THREE.Vector3(0.42, 0.30, 1) : new THREE.Vector3(0.72, 0.52, 1);
    cam.position.copy(dir.normalize().multiplyScalar(dist));
    cam.lookAt(0, 0, 0);
    renderer.render(scene, cam);
    out[id] = renderer.domElement.toDataURL('image/jpeg', 0.85);
  }
  return out;
})()`);
const missing = IDS.filter(id => !thumbs[id]);
console.log('rendered', IDS.length - missing.length, 'missing', missing.join(','));
const realErrors = errors.filter(e => !/ERR_ABORTED|EventSource/.test(e));
if (realErrors.length) console.log('errors\n' + realErrors.join('\n'));
fs.writeFileSync('/tmp/mall-thumbs.json', JSON.stringify(thumbs));
if (process.argv.includes('--write')) {
  let html = fs.readFileSync(ROOT + '/src/index.html', 'utf8');
  for (const id of IDS) {
    if (!thumbs[id]) continue;
    const re = new RegExp('("' + id + '":\\{"glb":"[^"]+","thumb":")data:image/jpeg;base64,[^"]+(")');
    if (!re.test(html)) throw new Error('thumb slot not found ' + id);
    html = html.replace(re, '$1' + thumbs[id] + '$2');
  }
  fs.writeFileSync(ROOT + '/src/index.html', html);
  console.log('thumbs written into src/index.html', html.length);
}
chrome.kill();
process.exit(missing.length || realErrors.length ? 1 : 0);
