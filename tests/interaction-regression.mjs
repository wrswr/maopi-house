// Ego mouse and responsive UI checks for the isolated playtest page.
export async function interactionRegression(q, outputDir) {
  if (!(await q.url()).endsWith('/blender/festival-playtest.local.html')) {
    throw new Error('Use the isolated Ego playtest page');
  }
  const fs = await import('node:fs/promises');
  await fs.mkdir(outputDir, { recursive: true });
  await q.reload();
  await q.waitForFunction(() => !!window.qa, undefined, { timeout: 30000 });
  const count = await q.evaluate(() => __maopi.catalog().length);
  await q.evaluate(() => qa.loadCatalog());
  await q.waitForFunction(n => { const s = __maopi.loadStats();
    return s.parsed + s.failed >= n && s.queue === 0 && s.inFlight === 0; }, count,
    { timeout: 180000, polling: 500 });
  await q.waitForFunction(() => __maopi.loadStats().finishing === 0, undefined,
    { timeout: 30000, polling: 250 });
  const failures = [];
  const check = (name, ok, data) => {
    if (!ok) failures.push({ name, data });
    console.log(ok ? 'PASS ' : 'FAIL ', name, data ?? '');
  };

  await q.cdp('Emulation.setDeviceMetricsOverride',
    { width: 844, height: 390, deviceScaleFactor: 1, mobile: true });
  await q.evaluate(() => { qa.clear(); qa.focus('kitchen');
    qa.set([['b_counter', 4.2, 3.4, 0, 0, .02, -1], ['toaster', 4.2, 4.2, 0, 0, .02, -1]]); });
  await q.waitForFunction(() => __maopi.roomFocusState().key === 'kitchen', undefined, { timeout: 30000 });
  await new Promise(resolve => setTimeout(resolve, 750));
  const dragPlan = await q.evaluate(() => {
    const start = qa.project(4.2, .18, 4.2), floorHit = qa.floorHit(...start);
    const grab = [floorHit[0] - 4.2, floorHit[2] - 4.2];
    const screen = qa.project(4.945 + grab[0], 0, 3.4 + grab[1]);
    return { start, screen };
  });
  await q.mouse.move(...dragPlan.start, { label: 'Select kitchen toaster' });
  await q.mouse.down();
  for (let step = 1; step <= 8; step++) {
    const t = step / 8;
    await q.mouse.move(dragPlan.start[0] + (dragPlan.screen[0] - dragPlan.start[0]) * t,
      dragPlan.start[1] + (dragPlan.screen[1] - dragPlan.start[1]) * t);
  }
  const during = await q.evaluate(() => ({ dragging: qa.drag(), pos: qa.placed()[1].position.toArray() }));
  await q.screenshot({ path: outputDir + '/kitchen-drop-preview.png' });
  await q.mouse.up();
  const placed = await q.evaluate(() => {
    const [host, item] = qa.placed();
    const fit = qa.fit('toaster', 'b_counter', item.position.x - host.position.x,
      item.position.z - host.position.z, item.rotation.y, host.rotation.y);
    return { host: item.userData.hostRef === host, pos: item.position.toArray(),
      expectedY: __maopi.catalog().find(x => x.id === 'b_counter').fit[2] + .905,
      fit, stateSaved: __maopi.state().layout.some(row => row[0] === 'toaster') };
  });
  await q.screenshot({ path: outputDir + '/kitchen-prep.png' });
  check('mouse drag lands on prep area and saves a stable footprint', during.dragging === 'toaster' &&
    placed.host && placed.fit.fits && placed.fit.stable && placed.fit.inside &&
    Math.abs(placed.pos[1] - .93) < .01 && placed.stateSaved, { during, placed });

  await q.evaluate(() => qa.set([
    ['b_counter', 4.2, 3.4, 0, 0, .02, -1],
    ['toaster', 4.945, 3.4, 0, 0, .93, 0],
    ['toaster', 4.2, 4.2, 0, 0, .02, -1],
  ]));
  const occupiedPlan = await q.evaluate(() => {
    const item = qa.placed()[2], start = qa.project(item.position.x, .18, item.position.z);
    const hit = qa.floorHit(...start), grab = [hit[0] - item.position.x, hit[2] - item.position.z];
    return { start, screen: qa.project(4.945 + grab[0], 0, 3.4 + grab[1]), original: item.position.toArray() };
  });
  await q.mouse.move(...occupiedPlan.start, { label: 'Select second toaster' });
  await q.mouse.down();
  for (let step = 1; step <= 8; step++) {
    const t = step / 8;
    await q.mouse.move(occupiedPlan.start[0] + (occupiedPlan.screen[0] - occupiedPlan.start[0]) * t,
      occupiedPlan.start[1] + (occupiedPlan.screen[1] - occupiedPlan.start[1]) * t);
  }
  const occupiedPreview = await q.evaluate(() => ({ toast: document.getElementById('toast')?.innerText,
    drag: qa.drag(), count: qa.placed().length }));
  await q.screenshot({ path: outputDir + '/kitchen-occupied-preview.png' });
  await q.mouse.up();
  const rejected = await q.evaluate(() => ({ toast: document.getElementById('toast')?.innerText,
    placed: qa.placed().map(o => ({ pos: o.position.toArray(), host: o.userData.hostRef?.userData.id })) }));
  check('occupied prep area rejects and restores the second toaster', occupiedPreview.drag === 'toaster' &&
    rejected.placed.length === 3 && !rejected.placed[2].host &&
    Math.abs(rejected.placed[2].pos[0] - occupiedPlan.original[0]) < .01 &&
    rejected.toast?.includes('已有物品'), { occupiedPreview, rejected });

  const group = await q.evaluate(() => {
    qa.focus('living');
    qa.set([['side_table', -3.35, 1.85, 0, 0, 0, -1], ['mug', -3.35, 1.85, 0, 0, .63, 0]]);
    const [host, item] = qa.placed(), before = [item.position.x - host.position.x, item.position.z - host.position.z];
    __maopi.select(host);
    for (let i = 0; i < 4; i++) document.getElementById('rotL').click();
    const rotated = { angle: host.rotation.y, childAngle: item.rotation.y,
      hostRef: item.userData.hostRef === host,
      rel: [item.position.x - host.position.x, item.position.z - host.position.z] };
    for (let i = 0; i < 5; i++) document.getElementById('mvR').click();
    const moved = { delta: [host.position.x + before[0] - item.position.x,
      host.position.z + before[1] - item.position.z], hostRef: item.userData.hostRef === host };
    document.getElementById('scaleUp').click();
    const scaled = { hostScale: host.userData.scaleVal, childHost: item.userData.hostRef === host,
      rel: [item.position.x - host.position.x, item.position.z - host.position.z] };
    return { rotated, moved, scaled };
  });
  check('four rotations keep a cup attached', Math.abs(group.rotated.angle - Math.PI / 2) < .001 &&
    Math.abs(group.rotated.childAngle - group.rotated.angle) < .001 && group.rotated.hostRef,
    group.rotated);
  check('moving a table carries its child', group.moved.hostRef &&
    Math.hypot(...group.moved.delta) < .01, group.moved);
  check('resizing the table keeps its child attached', group.scaled.hostScale > 1 &&
    group.scaled.childHost, group.scaled);

  const wallItems = [
    { id: 'festival_fu_pendant_diamond', z: -4, height: 1.75 },
    { id: 'festival_fu_pendant_moon', z: -2.5, height: 1.75 },
    { id: 'festival_fu_pendant_octagon', z: .3, height: 1.75 },
    { id: 'festival_fu_pendant_scroll', z: 3.2, height: 1.75 },
    { id: 'festival_fu_pendant_scroll', z: -2.5, height: 1.75 },
  ];
  await q.evaluate(() => qa.focus('all'));
  const walls = await q.evaluate(rows => qa.wall(rows, 'left'), wallItems);
  const wallCollisions = await q.evaluate(() => qa.collisionPairs());
  const wallPassed = walls.slice(0, 4).every(x => x.ok && x.mounted === 'left') &&
    !walls[4].ok && walls[4].returned && wallCollisions.length === 0;
  await q.evaluate(rows => {
    qa.clear();
    qa.focus('living');
    const shown = qa.wall(rows, 'left');
    if (shown.some(x => !x.ok)) throw new Error('Close-up wall placement failed ' + JSON.stringify(shown));
    qa.frameWall(-5.31, 2.45, 1.6);
    document.getElementById('toast').style.opacity = 0;
  }, wallItems.slice(0, 4).map((item, i) => ({ ...item, z: [.3, 1.4, 2.7, 3.9][i] })));
  await new Promise(resolve => setTimeout(resolve, 200));
  await q.screenshot({ path: outputDir + '/four-fu-wall.png' });
  check('four 福字 fit the wall; overlapping fifth is restored and rejected', wallPassed,
    { walls, wallCollisions });

  const ui = {};
  await q.evaluate(() => qa.focus('all'));
  for (const viewport of [{ name: 'landscape', width: 844, height: 390 },
    { name: 'portrait', width: 390, height: 844 }, { name: 'small-portrait', width: 320, height: 568 }]) {
    await q.cdp('Emulation.setDeviceMetricsOverride', { width: viewport.width,
      height: viewport.height, deviceScaleFactor: 1, mobile: true });
    await q.waitForFunction(v => innerWidth === v.width && innerHeight === v.height &&
      document.documentElement.clientWidth === v.width &&
      document.querySelector('canvas').getBoundingClientRect().width === v.width,
    viewport, { timeout: 10000, polling: 100 });
    const state = await q.evaluate(() => {
      const canvas = document.querySelector('canvas').getBoundingClientRect();
      const nav = [...document.querySelectorAll('#roomFocus button')].map(e => {
        const r = e.getBoundingClientRect();
        return { name: e.innerText.trim(), h: r.height, inside: r.left >= 0 && r.top >= 0 &&
          r.right <= innerWidth && r.bottom <= innerHeight };
      });
      const bottom = document.querySelector('#bottomNav')?.getBoundingClientRect();
      return { size: [innerWidth, innerHeight], canvas: [canvas.x, canvas.y, canvas.width, canvas.height],
        nav, overflow: document.documentElement.scrollWidth > innerWidth ||
          document.documentElement.scrollHeight > innerHeight,
        bottom: bottom && [bottom.x, bottom.y, bottom.width, bottom.height] };
    });
    ui[viewport.name] = state;
    await q.screenshot({ path: outputDir + '/' + viewport.name + '.png' });
    check(viewport.name + ' UI fits its viewport', !state.overflow && state.nav.length === 8 &&
      state.nav.every(x => x.inside && x.h >= 31) && state.canvas[2] === viewport.width, state);
  }
  await q.cdp('Emulation.setDeviceMetricsOverride',
    { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await q.waitForFunction(() => innerWidth === 390 && document.documentElement.clientWidth === 390 &&
    document.querySelector('canvas').getBoundingClientRect().width === 390, undefined,
  { timeout: 10000, polling: 100 });
  const wasOpen = await q.evaluate(() => document.getElementById('dockToggle')
    .getAttribute('aria-expanded') === 'true');
  if (wasOpen) {
    await q.evaluate(() => document.getElementById('dockToggle').click());
    await q.waitForFunction(() => document.getElementById('dockToggle')
      .getAttribute('aria-expanded') === 'false', undefined, { timeout: 5000, polling: 100 });
  }
  await q.evaluate(() => document.getElementById('dockToggle').click());
  await q.waitForFunction(() => document.getElementById('dockToggle')
    .getAttribute('aria-expanded') === 'true', undefined, { timeout: 5000, polling: 100 });
  const dock = await q.evaluate(() => {
    const panel = document.getElementById('dock').getBoundingClientRect();
    return { open: document.getElementById('dockToggle').getAttribute('aria-expanded') === 'true',
      panel: [panel.x, panel.y, panel.width, panel.height],
      overflow: document.documentElement.scrollHeight > innerHeight ||
        document.documentElement.scrollWidth > innerWidth };
  });
  await q.screenshot({ path: outputDir + '/portrait-shop-open.png' });
  check('portrait furniture dock opens within the screen', dock.open && !dock.overflow &&
    dock.panel[1] < 844 && dock.panel[3] > 100, dock);

  const result = { checks: failures.length ? 'failed' : 'passed', failures,
    kitchenDrop: placed, occupied: rejected, group, wallItems: walls, wallCollisions, ui };
  await fs.writeFile(outputDir + '/interactions.json', JSON.stringify(result, null, 2));
  if (failures.length) throw new Error('Interaction regression failed ' + JSON.stringify(failures));
  console.log('INTERACTION regression passed');
}
