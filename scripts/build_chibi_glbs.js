// Generates 4 smooth, animated glTF 2.0 (.glb) chibi characters into assets/characters/
// Styles: pet.glb (D), beanie.glb (A), bucket.glb (B), cap.glb (C)
// Each GLB includes smooth organic lathe/sculpted meshes + 3 native glTF animations: Idle, Walk, Swing.
const fs = require('fs');
const path = require('path');

function hexToRGBA(hex, a = 1) {
  const n = parseInt(hex.replace('#', ''), 16);
  // Convert sRGB to linear for glTF PBR baseColorFactor
  const lin = c => Math.pow(c / 255, 2.2);
  return [lin((n >> 16) & 255), lin((n >> 8) & 255), lin(n & 255), a];
}

// Smooth Lathe (surface of revolution around Y axis) with smooth vertex normals
function makeLathe(profile, segs = 28, sx = 1, sz = 1) {
  const pos = [], norm = [], idx = [];
  const rows = profile.length;
  // Compute 2D profile normals
  const pNorms = profile.map((p, i) => {
    const prev = profile[Math.max(0, i - 1)];
    const next = profile[Math.min(rows - 1, i + 1)];
    const dr = next[0] - prev[0];
    const dy = next[1] - prev[1];
    const len = Math.hypot(dr, dy) || 1;
    return [dy / len, -dr / len];
  });
  for (let i = 0; i < rows; i++) {
    const [r, y] = profile[i];
    const [nr, ny] = pNorms[i];
    for (let j = 0; j <= segs; j++) {
      const a = (j / segs) * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      pos.push(r * ca * sx, y, r * sa * sz);
      const nx = (nr * ca) / sx, nz = (nr * sa) / sz;
      const nl = Math.hypot(nx, ny, nz) || 1;
      norm.push(nx / nl, ny / nl, nz / nl);
    }
  }
  const stride = segs + 1;
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < segs; j++) {
      const a = i * stride + j;
      const b = a + stride;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return { pos, norm, idx };
}

function makeSphere(rx, ry, rz, segs = 24, rings = 16) {
  const prof = [];
  for (let i = 0; i <= rings; i++) {
    const t = (i / rings) * Math.PI;
    prof.push([Math.max(0.0001, Math.sin(t)), -Math.cos(t) * ry]);
  }
  return makeLathe(prof, segs, rx, rz);
}

function makeCapsule(r, h, segs = 20, capRings = 6) {
  const prof = [];
  const half = h / 2;
  for (let i = 0; i <= capRings; i++) {
    const t = (i / capRings) * (Math.PI / 2);
    prof.push([Math.max(0.0001, Math.sin(t) * r), -half - Math.cos(t) * r]);
  }
  for (let i = 0; i <= capRings; i++) {
    const t = (i / capRings) * (Math.PI / 2);
    prof.push([Math.max(0.0001, Math.cos(t) * r), half + Math.sin(t) * r]);
  }
  return makeLathe(prof, segs, 1, 1);
}

function makeTorus(R, r, segs = 28, tube = 14) {
  const pos = [], norm = [], idx = [];
  for (let i = 0; i <= segs; i++) {
    const u = (i / segs) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    for (let j = 0; j <= tube; j++) {
      const v = (j / tube) * Math.PI * 2;
      const cv = Math.cos(v), sv = Math.sin(v);
      const rad = R + r * cv;
      pos.push(rad * cu, r * sv, rad * su);
      norm.push(cv * cu, sv, cv * su);
    }
  }
  const stride = tube + 1;
  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < tube; j++) {
      const a = i * stride + j;
      const b = a + stride;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  return { pos, norm, idx };
}

function transformGeo(geo, { tx = 0, ty = 0, tz = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);
  const rot = (x, y, z) => {
    let y1 = y * cx - z * sxr, z1 = y * sxr + z * cx;
    let x2 = x * cy + z1 * syr, z2 = -x * syr + z1 * cy;
    let x3 = x2 * cz - y1 * szr, y3 = x2 * szr + y1 * cz;
    return [x3, y3, z2];
  };
  const pos = [], norm = [];
  for (let i = 0; i < geo.pos.length; i += 3) {
    const [x, y, z] = rot(geo.pos[i] * sx, geo.pos[i + 1] * sy, geo.pos[i + 2] * sz);
    pos.push(x + tx, y + ty, z + tz);
    const [nx, ny, nz] = rot(geo.norm[i] / sx, geo.norm[i + 1] / sy, geo.norm[i + 2] / sz);
    const nl = Math.hypot(nx, ny, nz) || 1;
    norm.push(nx / nl, ny / nl, nz / nl);
  }
  return { pos, norm, idx: geo.idx.slice() };
}

function mergeGeos(list) {
  const pos = [], norm = [], idx = [];
  let offset = 0;
  for (const g of list) {
    pos.push(...g.pos);
    norm.push(...g.norm);
    for (const k of g.idx) idx.push(k + offset);
    offset += g.pos.length / 3;
  }
  return { pos, norm, idx };
}

function quatFromEuler(rx, ry, rz) {
  const cx = Math.cos(rx / 2), sx = Math.sin(rx / 2);
  const cy = Math.cos(ry / 2), sy = Math.sin(ry / 2);
  const cz = Math.cos(rz / 2), sz = Math.sin(rz / 2);
  return [
    sx * cy * cz - cx * sy * sz,
    cx * sy * cz + sx * cy * sz,
    cx * cy * sz - sx * sy * cz,
    cx * cy * cz + sx * sy * sz
  ];
}

function buildGLB(style) {
  const palettes = {
    pet:    { skin: '#ffe3c6', hair: '#d89b52', top: '#e2a354', accent: '#fff4df', pants: '#d89b52', shoes: '#fff6e8', pink: '#f6a2a8', eye: '#241812', wood: '#c98a4b', wood2: '#8f592a' },
    beanie: { skin: '#ffe3c6', hair: '#4a3426', top: '#6d9b7b', accent: '#f6d169', pants: '#4d6578', shoes: '#fffaf0', pink: '#f5a5aa', eye: '#241812', wood: '#c98a4b', wood2: '#8f592a' },
    bucket: { skin: '#ffe3c6', hair: '#6b4226', top: '#e8b95b', accent: '#7c9c6b', pants: '#627c92', shoes: '#8a5a3a', pink: '#f4a4a6', eye: '#241812', wood: '#c98a4b', wood2: '#8f592a' },
    cap:    { skin: '#ffe3c6', hair: '#523828', top: '#d66e46', accent: '#f5e8cf', pants: '#4b6175', shoes: '#fffaf2', pink: '#f5a5aa', eye: '#241812', wood: '#c98a4b', wood2: '#8f592a' }
  };
  const pal = palettes[style];

  const materials = [];
  const matIdx = {};
  const addMat = (name, hex, roughness = 0.68, metallic = 0.0) => {
    matIdx[name] = materials.length;
    materials.push({
      name,
      pbrMetallicRoughness: { baseColorFactor: hexToRGBA(hex), metallicFactor: metallic, roughnessFactor: roughness }
    });
  };
  addMat('skin', pal.skin, 0.72);
  addMat('hair', pal.hair, 0.72);
  addMat('top', pal.top, 0.75);
  addMat('accent', pal.accent, 0.72);
  addMat('pants', pal.pants, 0.78);
  addMat('shoes', pal.shoes, 0.70);
  addMat('pink', pal.pink, 0.75);
  addMat('eye', pal.eye, 0.12);
  addMat('gloss', '#ffffff', 0.05);
  addMat('wood', pal.wood, 0.65);
  addMat('wood2', pal.wood2, 0.68);

  const buffers = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];

  function pushData(typedArr, target) {
    const raw = Buffer.from(typedArr.buffer, typedArr.byteOffset, typedArr.byteLength);
    const pad = (4 - (raw.length % 4)) % 4;
    const padded = pad ? Buffer.concat([raw, Buffer.alloc(pad)]) : raw;
    const byteOffset = buffers.reduce((s, b) => s + b.length, 0);
    buffers.push(padded);
    const bv = { buffer: 0, byteOffset, byteLength: raw.length };
    if (target) bv.target = target;
    bufferViews.push(bv);
    return bufferViews.length - 1;
  }

  function addAccessor(typedArr, componentType, type, target, computeMinMax = false) {
    const bv = pushData(typedArr, target);
    const count = typedArr.length / ({ SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[type]);
    const acc = { bufferView: bv, componentType, count, type };
    if (computeMinMax) {
      const dim = { SCALAR: 1, VEC3: 3, VEC4: 4 }[type];
      const min = new Array(dim).fill(Infinity), max = new Array(dim).fill(-Infinity);
      for (let i = 0; i < typedArr.length; i += dim) {
        for (let k = 0; k < dim; k++) {
          if (typedArr[i + k] < min[k]) min[k] = typedArr[i + k];
          if (typedArr[i + k] > max[k]) max[k] = typedArr[i + k];
        }
      }
      acc.min = min; acc.max = max;
    }
    accessors.push(acc);
    return accessors.length - 1;
  }

  function addMesh(name, primSpecs) {
    const primitives = primSpecs.map(({ geo, mat }) => {
      const pAcc = addAccessor(new Float32Array(geo.pos), 5126, 'VEC3', 34962, true);
      const nAcc = addAccessor(new Float32Array(geo.norm), 5126, 'VEC3', 34962, false);
      const iAcc = addAccessor(new Uint16Array(geo.idx), 5123, 'SCALAR', 34963, false);
      return { attributes: { POSITION: pAcc, NORMAL: nAcc }, indices: iAcc, material: matIdx[mat] };
    });
    meshes.push({ name, primitives });
    return meshes.length - 1;
  }

  // --- 1. Torso (smooth pear-shaped cozy hoodie + collar + pocket + optional backpack/tail) ---
  const torsoProf = [
    [0.001, 0.00], [0.16, 0.01], [0.23, 0.06], [0.26, 0.14],
    [0.255, 0.25], [0.23, 0.36], [0.19, 0.44], [0.14, 0.49], [0.001, 0.50]
  ];
  const torsoPrims = [
    { geo: makeLathe(torsoProf, 28, 1.04, 0.92), mat: 'top' },
    { geo: transformGeo(makeTorus(0.155, 0.042, 24, 12), { ty: 0.47 }), mat: 'accent' },
    { geo: transformGeo(makeSphere(0.11, 0.075, 0.045, 18, 12), { ty: 0.15, tz: 0.23 }), mat: 'accent' },
    // Hoodie drawstrings
    { geo: mergeGeos([
      transformGeo(makeCapsule(0.011, 0.11, 10, 4), { tx: -0.055, ty: 0.36, tz: 0.215 }),
      transformGeo(makeCapsule(0.011, 0.11, 10, 4), { tx: 0.055, ty: 0.36, tz: 0.215 }),
      transformGeo(makeSphere(0.018, 0.018, 0.018, 10, 8), { tx: -0.055, ty: 0.295, tz: 0.215 }),
      transformGeo(makeSphere(0.018, 0.018, 0.018, 10, 8), { tx: 0.055, ty: 0.295, tz: 0.215 }),
    ]), mat: 'shoes' }
  ];
  if (style === 'pet') {
    torsoPrims.push({ geo: transformGeo(makeSphere(0.075, 0.075, 0.075, 14, 10), { ty: 0.11, tz: -0.25 }), mat: 'accent' });
  } else if (style === 'cap') {
    torsoPrims.push(
      { geo: transformGeo(makeSphere(0.155, 0.18, 0.095, 20, 14), { ty: 0.25, tz: -0.24 }), mat: 'accent' },
      { geo: transformGeo(makeSphere(0.11, 0.075, 0.045, 16, 10), { ty: 0.19, tz: -0.32 }), mat: 'top' }
    );
  } else if (style === 'bucket') {
    torsoPrims.push({
      geo: mergeGeos([
        transformGeo(makeSphere(0.024, 0.024, 0.016, 10, 8), { tx: -0.09, ty: 0.28, tz: 0.23 }),
        transformGeo(makeSphere(0.024, 0.024, 0.016, 10, 8), { tx: 0.09, ty: 0.28, tz: 0.23 }),
      ]),
      mat: 'shoes'
    });
  }
  const torsoMesh = addMesh('Torso', torsoPrims);

  // --- 2. Head (big adorable vinyl-toy chibi head + style hat/ears + glossy eyes + smile) ---
  const hasHat = style !== 'pet';
  const headPrims = [
    { geo: makeSphere(0.30, 0.275, 0.285, 28, 20), mat: 'skin' },
    { geo: transformGeo(makeSphere(hasHat ? 0.305 : 0.325, hasHat ? 0.265 : 0.30, hasHat ? 0.29 : 0.305, 28, 20), { ty: hasHat ? 0.01 : 0.04, tz: -0.035 }), mat: 'hair' },
    // Soft puffy bangs
    { geo: mergeGeos([
      transformGeo(makeSphere(0.095, 0.065, 0.06, 14, 10), { tx: -0.115, ty: 0.18, tz: 0.215 }),
      transformGeo(makeSphere(0.105, 0.072, 0.065, 14, 10), { tx: 0, ty: 0.195, tz: 0.235 }),
      transformGeo(makeSphere(0.095, 0.065, 0.06, 14, 10), { tx: 0.115, ty: 0.18, tz: 0.215 }),
    ]), mat: 'hair' },
    // Glossy eyes
    { geo: mergeGeos([
      transformGeo(makeSphere(0.042, 0.05, 0.028, 16, 12), { tx: -0.105, ty: -0.01, tz: 0.268 }),
      transformGeo(makeSphere(0.042, 0.05, 0.028, 16, 12), { tx: 0.105, ty: -0.01, tz: 0.268 }),
    ]), mat: 'eye' },
    // Specular eye catchlights
    { geo: mergeGeos([
      transformGeo(makeSphere(0.016, 0.016, 0.012, 10, 8), { tx: -0.092, ty: 0.008, tz: 0.292 }),
      transformGeo(makeSphere(0.016, 0.016, 0.012, 10, 8), { tx: 0.118, ty: 0.008, tz: 0.292 }),
    ]), mat: 'gloss' },
    // Rosy blush cheeks
    { geo: mergeGeos([
      transformGeo(makeSphere(0.058, 0.036, 0.02, 14, 10), { tx: -0.175, ty: -0.075, tz: 0.235 }),
      transformGeo(makeSphere(0.058, 0.036, 0.02, 14, 10), { tx: 0.175, ty: -0.075, tz: 0.235 }),
    ]), mat: 'pink' },
    // Tiny cute smile
    { geo: transformGeo(makeSphere(0.026, 0.014, 0.014, 12, 8), { ty: -0.082, tz: 0.275 }), mat: 'eye' }
  ];

  if (style === 'pet') {
    const earProf = [[0.001, 0], [0.095, 0.02], [0.085, 0.09], [0.055, 0.16], [0.02, 0.20], [0.001, 0.21]];
    headPrims.push(
      { geo: mergeGeos([
        transformGeo(makeLathe(earProf, 18), { tx: -0.19, ty: 0.24, tz: -0.02, rz: 0.34, rx: 0.08 }),
        transformGeo(makeLathe(earProf, 18), { tx: 0.19, ty: 0.24, tz: -0.02, rz: -0.34, rx: 0.08 }),
      ]), mat: 'top' },
      { geo: mergeGeos([
        transformGeo(makeLathe(earProf, 14, 0.58, 0.45), { tx: -0.19, ty: 0.24, tz: 0.03, rz: 0.34, rx: 0.08 }),
        transformGeo(makeLathe(earProf, 14, 0.58, 0.45), { tx: 0.19, ty: 0.24, tz: 0.03, rz: -0.34, rx: 0.08 }),
      ]), mat: 'pink' }
    );
  } else if (style === 'beanie') {
    headPrims.push(
      { geo: transformGeo(makeSphere(0.335, 0.26, 0.32, 26, 18), { ty: 0.13, tz: -0.02 }), mat: 'top' },
      { geo: transformGeo(makeTorus(0.305, 0.058, 28, 12), { ty: 0.09, tz: -0.01, rx: 0.12 }), mat: 'accent' },
      { geo: transformGeo(makeSphere(0.088, 0.088, 0.088, 16, 12), { ty: 0.40, tz: -0.03 }), mat: 'accent' }
    );
  } else if (style === 'bucket') {
    const hatProf = [
      [0.44, 0.00], [0.43, 0.03], [0.33, 0.06], [0.29, 0.10],
      [0.27, 0.21], [0.23, 0.27], [0.14, 0.30], [0.001, 0.31]
    ];
    headPrims.push(
      { geo: transformGeo(makeLathe(hatProf, 28), { ty: 0.14, tz: -0.02, rx: -0.06 }), mat: 'accent' },
      { geo: transformGeo(makeTorus(0.285, 0.028, 26, 10), { ty: 0.23, tz: -0.02, rx: -0.06 }), mat: 'top' }
    );
  } else if (style === 'cap') {
    headPrims.push(
      { geo: transformGeo(makeSphere(0.33, 0.24, 0.32, 26, 16), { ty: 0.13, tz: -0.02 }), mat: 'top' },
      { geo: transformGeo(makeSphere(0.22, 0.03, 0.22, 20, 10), { ty: 0.11, tz: -0.26, rx: 0.08 }), mat: 'accent' }
    );
  }
  const headMesh = addMesh('Head', headPrims);

  // --- 3. Limbs (chubby rounded capsules + plush slippers + wooden toy mallet) ---
  const legMesh = addMesh('Leg', [
    { geo: transformGeo(makeCapsule(0.068, 0.16, 16, 5), { ty: -0.10 }), mat: 'pants' },
    { geo: transformGeo(makeSphere(0.092, 0.062, 0.125, 18, 12), { ty: -0.24, tz: 0.038 }), mat: 'shoes' }
  ]);
  const armLMesh = addMesh('ArmL', [
    { geo: transformGeo(makeCapsule(0.068, 0.16, 16, 5), { ty: -0.11 }), mat: 'top' },
    { geo: transformGeo(makeSphere(0.066, 0.066, 0.066, 14, 10), { ty: -0.24 }), mat: 'skin' }
  ]);
  const armRMesh = addMesh('ArmR', [
    { geo: transformGeo(makeCapsule(0.068, 0.16, 16, 5), { ty: -0.11 }), mat: 'top' },
    { geo: transformGeo(makeSphere(0.066, 0.066, 0.066, 14, 10), { ty: -0.24 }), mat: 'skin' },
    // Cute chubby wooden toy hammer attached to right hand
    { geo: transformGeo(makeCapsule(0.024, 0.34, 12, 4), { ty: -0.28, tz: 0.15, rx: 1.15 }), mat: 'wood' },
    { geo: transformGeo(makeCapsule(0.088, 0.12, 18, 5), { ty: -0.21, tz: 0.33, rz: Math.PI / 2 }), mat: 'wood' },
    { geo: mergeGeos([
      transformGeo(makeTorus(0.086, 0.016, 18, 8), { tx: -0.09, ty: -0.21, tz: 0.33, rz: Math.PI / 2 }),
      transformGeo(makeTorus(0.086, 0.016, 18, 8), { tx: 0.09, ty: -0.21, tz: 0.33, rz: Math.PI / 2 }),
    ]), mat: 'wood2' }
  ]);

  // Node hierarchy:
  // 0: Root
  // 1: Body (animated bob & sway) -> children: [2: Head, 3: ArmL, 4: ArmR, 5: LegL, 6: LegR]
  const nodes = [
    { name: 'Root', children: [1] },
    { name: 'Body', mesh: torsoMesh, translation: [0, 0.30, 0], children: [2, 3, 4, 5, 6] },
    { name: 'Head', mesh: headMesh, translation: [0, 0.74, 0] },
    { name: 'ArmL', mesh: armLMesh, translation: [-0.26, 0.42, 0] },
    { name: 'ArmR', mesh: armRMesh, translation: [0.26, 0.42, 0] },
    { name: 'LegL', mesh: legMesh, translation: [-0.10, 0.00, 0] },
    { name: 'LegR', mesh: legMesh, translation: [0.10, 0.00, 0] }
  ];

  // --- Animations: Idle, Walk, Swing ---
  function makeAnim(name, tracks) {
    const samplers = [], channels = [];
    for (const tr of tracks) {
      const tAcc = addAccessor(new Float32Array(tr.times), 5126, 'SCALAR', 0, true);
      const vAcc = addAccessor(new Float32Array(tr.values), 5126, tr.type, 0, false);
      const sIdx = samplers.length;
      samplers.push({ input: tAcc, output: vAcc, interpolation: 'LINEAR' });
      channels.push({ sampler: sIdx, target: { node: tr.node, path: tr.path } });
    }
    return { name, samplers, channels };
  }

  // Idle: gentle 2.0s breathing bob + head tilt + soft arm sway
  const idleT = [0, 0.5, 1.0, 1.5, 2.0];
  const idleAnim = makeAnim('Idle', [
    { node: 1, path: 'translation', type: 'VEC3', times: idleT, values: [0,0.30,0, 0,0.325,0, 0,0.30,0, 0,0.325,0, 0,0.30,0] },
    { node: 2, path: 'rotation', type: 'VEC4', times: idleT, values: [
      ...quatFromEuler(0, 0, 0.04), ...quatFromEuler(0.03, 0.04, 0), ...quatFromEuler(0, 0, -0.04), ...quatFromEuler(-0.02, -0.04, 0), ...quatFromEuler(0, 0, 0.04)
    ] },
    { node: 3, path: 'rotation', type: 'VEC4', times: idleT, values: [
      ...quatFromEuler(0, 0, 0.10), ...quatFromEuler(0, 0, 0.16), ...quatFromEuler(0, 0, 0.10), ...quatFromEuler(0, 0, 0.16), ...quatFromEuler(0, 0, 0.10)
    ] },
    { node: 4, path: 'rotation', type: 'VEC4', times: idleT, values: [
      ...quatFromEuler(0, 0, -0.10), ...quatFromEuler(0, 0, -0.16), ...quatFromEuler(0, 0, -0.10), ...quatFromEuler(0, 0, -0.16), ...quatFromEuler(0, 0, -0.10)
    ] }
  ]);

  // Walk: 0.6s cute bouncy waddle
  const walkT = [0, 0.15, 0.30, 0.45, 0.60];
  const walkAnim = makeAnim('Walk', [
    { node: 1, path: 'translation', type: 'VEC3', times: walkT, values: [0,0.30,0, 0,0.36,0, 0,0.30,0, 0,0.36,0, 0,0.30,0] },
    { node: 1, path: 'rotation', type: 'VEC4', times: walkT, values: [
      ...quatFromEuler(0.06, 0, -0.07), ...quatFromEuler(0.06, 0, 0), ...quatFromEuler(0.06, 0, 0.07), ...quatFromEuler(0.06, 0, 0), ...quatFromEuler(0.06, 0, -0.07)
    ] },
    { node: 5, path: 'rotation', type: 'VEC4', times: walkT, values: [
      ...quatFromEuler(0.55, 0, 0), ...quatFromEuler(0, 0, 0), ...quatFromEuler(-0.55, 0, 0), ...quatFromEuler(0, 0, 0), ...quatFromEuler(0.55, 0, 0)
    ] },
    { node: 6, path: 'rotation', type: 'VEC4', times: walkT, values: [
      ...quatFromEuler(-0.55, 0, 0), ...quatFromEuler(0, 0, 0), ...quatFromEuler(0.55, 0, 0), ...quatFromEuler(0, 0, 0), ...quatFromEuler(-0.55, 0, 0)
    ] },
    { node: 3, path: 'rotation', type: 'VEC4', times: walkT, values: [
      ...quatFromEuler(-0.5, 0, 0.12), ...quatFromEuler(0, 0, 0.12), ...quatFromEuler(0.5, 0, 0.12), ...quatFromEuler(0, 0, 0.12), ...quatFromEuler(-0.5, 0, 0.12)
    ] },
    { node: 4, path: 'rotation', type: 'VEC4', times: walkT, values: [
      ...quatFromEuler(0.5, 0, -0.12), ...quatFromEuler(0, 0, -0.12), ...quatFromEuler(-0.5, 0, -0.12), ...quatFromEuler(0, 0, -0.12), ...quatFromEuler(0.5, 0, -0.12)
    ] }
  ]);

  // Swing: 0.45s snappy hammer smash
  const swingT = [0, 0.16, 0.28, 0.45];
  const swingAnim = makeAnim('Swing', [
    { node: 4, path: 'rotation', type: 'VEC4', times: swingT, values: [
      ...quatFromEuler(0, 0, -0.12), ...quatFromEuler(-2.3, 0, -0.2), ...quatFromEuler(0.75, 0, -0.1), ...quatFromEuler(0, 0, -0.12)
    ] },
    { node: 1, path: 'rotation', type: 'VEC4', times: swingT, values: [
      ...quatFromEuler(0, 0, 0), ...quatFromEuler(-0.18, -0.15, 0), ...quatFromEuler(0.22, 0.12, 0), ...quatFromEuler(0, 0, 0)
    ] }
  ]);

  const binBuf = Buffer.concat(buffers);
  const gltf = {
    asset: { version: '2.0', generator: 'maopi-chibi-glb' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes,
    meshes,
    materials,
    animations: [idleAnim, walkAnim, swingAnim],
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.length }]
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonChunk = Buffer.alloc(8);
  jsonChunk.writeUInt32LE(jsonBuf.length, 0);
  jsonChunk.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binChunk = Buffer.alloc(8);
  binChunk.writeUInt32LE(binBuf.length, 0);
  binChunk.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return Buffer.concat([header, jsonChunk, jsonBuf, binChunk, binBuf]);
}

const outDir = path.join(__dirname, '..', 'assets', 'characters');
fs.mkdirSync(outDir, { recursive: true });
for (const style of ['pet', 'beanie', 'bucket', 'cap']) {
  const glb = buildGLB(style);
  const outPath = path.join(outDir, style + '.glb');
  fs.writeFileSync(outPath, glb);
  console.log(`Generated ${outPath} (${(glb.length / 1024).toFixed(1)} KB)`);
}
