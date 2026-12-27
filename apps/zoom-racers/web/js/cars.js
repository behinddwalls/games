// The vehicles, built in code from a few measurements each. Every car faces +z, with y up.
// The brands are made up, so the game doesn't use any real car maker's name or logo.
import * as THREE from '../vendor/three.module.js';
import { clamp, mix } from './track.js';

// body: the side outline as [z, y], from the rear bumper over the top to the front bumper.
// cabin: rear base, rear top, front top and front base of the windows and roof, as [z, y].
export const VEHICLES = {
  sport: {
    title: 'Sports car', brand: 'Boltari', badge: 'bolt', width: 1.9, bottom: 0.2, wheel: 0.36, tire: 0.3, axles: [-1.32, 1.38],
    body: [[-2.1, 0.24], [-2.2, 0.6], [-2.14, 0.93], [-1.3, 0.95], [0.9, 0.9], [1.75, 0.82], [2.16, 0.62], [2.22, 0.24]],
    cabin: [[-1.8, 0.88], [-0.6, 1.25], [0.1, 1.27], [1.02, 0.86]], roof: 0.7, pillars: [-0.5],
    grille: [1.1, 0.2, 0.36], lights: [0.62, 0.66, 0.4, 0.1], rear: [0.58, 0.74, 0.5, 0.09], wing: true, badgeAt: 0.57, stripes: true,
  },
  pickup: {
    title: 'Pickup truck', brand: 'Tuskar', badge: 'tusks', width: 1.98, bottom: 0.42, wheel: 0.45, tire: 0.32, axles: [-1.48, 1.5],
    body: [[-2.42, 0.5], [-2.44, 0.8], [-0.66, 0.8], [-0.64, 1.2], [0.9, 1.2], [2.12, 1.14], [2.3, 1], [2.34, 0.46]],
    cabin: [[-0.62, 1.14], [-0.5, 1.8], [0.3, 1.82], [1, 1.14]], roof: 0.8, pillars: [0.0],
    grille: [1.16, 0.34, 0.9], lights: [0.76, 0.93, 0.32, 0.22], rear: [0.88, 0.98, 0.14, 0.34], bed: [-2.44, -0.64, 0.8, 1.2], badgeAt: 0.9,
  },
  suv: {
    title: 'SUV', brand: 'Yondo', badge: 'peaks', width: 1.94, bottom: 0.4, wheel: 0.43, tire: 0.3, axles: [-1.34, 1.36],
    body: [[-2.08, 0.46], [-2.14, 0.8], [-2.1, 1.15], [0.9, 1.15], [1.95, 1.06], [2.12, 0.92], [2.16, 0.44]],
    cabin: [[-2.06, 1.08], [-1.82, 1.8], [0.28, 1.82], [0.98, 1.08]], roof: 0.8, pillars: [-1.1, -0.18],
    grille: [1.05, 0.22, 0.84], lights: [0.72, 0.86, 0.36, 0.2], rear: [0.84, 1, 0.16, 0.32], rails: true, spare: true, badgeAt: 0.84,
  },
  hatch: {
    title: 'Hatchback', brand: 'Pikko', badge: 'smile', width: 1.76, bottom: 0.24, wheel: 0.35, tire: 0.26, axles: [-1.16, 1.2],
    body: [[-1.76, 0.28], [-1.84, 0.6], [-1.78, 0.96], [0.85, 0.96], [1.6, 0.87], [1.84, 0.66], [1.88, 0.26]],
    cabin: [[-1.76, 0.9], [-1.42, 1.48], [0.18, 1.5], [1.04, 0.9]], roof: 0.78, pillars: [-0.98, -0.1],
    grille: [0.9, 0.16, 0.42], lights: [0.62, 0.7, 0.34, 0.2], rear: [0.7, 0.84, 0.24, 0.28], badgeAt: 0.64,
  },
  muscle: {
    title: 'Muscle car', brand: 'Grunter', badge: 'horns', width: 1.96, bottom: 0.26, wheel: 0.39, tire: 0.34, axles: [-1.38, 1.46],
    body: [[-2.26, 0.3], [-2.34, 0.66], [-2.26, 0.98], [-1.5, 1], [0.6, 0.97], [2.16, 0.93], [2.32, 0.8], [2.3, 0.3]],
    cabin: [[-1.86, 0.92], [-0.98, 1.37], [-0.2, 1.39], [0.62, 0.92]], roof: 0.74, pillars: [-0.85],
    grille: [1.1, 0.24, 0.68], lights: [0.72, 0.7, 0.2, 0.2], rear: [0.6, 0.78, 0.56, 0.14], scoop: true, stripes: true, badgeAt: 0.68,
  },
};
// The monster truck is the pickup on huge wheels.
VEHICLES.monster = {
  ...VEHICLES.pickup, title: 'Monster truck', brand: 'Stompa', badge: 'paw', lift: 0.72, wheel: 0.82, tire: 0.62, track: 0.34, monster: true,
};

const SMOOTH = Math.cos(0.62);

/** Rounds shading across gentle edges, and keeps sharp edges sharp. */
function smooth(g) {
  const p = g.attributes.position, n = new Float32Array(p.count * 3), at = new Map(), faces = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    const cross = b.clone().cross(c), area = cross.length();
    const face = { normal: cross.divideScalar(area || 1), area };
    faces.push(face);
    for (let k = i; k < i + 3; k++) {
      const key = `${Math.round(p.getX(k) * 500)},${Math.round(p.getY(k) * 500)},${Math.round(p.getZ(k) * 500)}`;
      if (!at.has(key)) at.set(key, []);
      at.get(key).push(face);
      face[k - i] = key;
    }
  }
  for (let i = 0; i < p.count; i++) {
    const face = faces[(i / 3) | 0];
    a.set(0, 0, 0);
    for (const f of at.get(face[i % 3])) if (f.normal.dot(face.normal) > SMOOTH) a.addScaledVector(f.normal, f.area);
    a.normalize().toArray(n, i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

/** Joins geometries, so that a whole car needs only a few draw calls. */
function merge(list) {
  const parts = list.map((g) => (g.index ? g.toNonIndexed() : g)), out = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const data = new Float32Array(parts.reduce((sum, g) => sum + g.attributes[name].count * size, 0));
    let offset = 0;
    for (const g of parts) { data.set(g.attributes[name].array, offset); offset += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(data, size));
  }
  return out;
}

/** A closed outline with rounded corners. Points are [z, y] or [z, y, radius]. */
function outline(points, radius) {
  const shape = new THREE.Shape(), n = points.length;
  points.forEach((p, i) => {
    const toward = (q) => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]), t = Math.min(p[2] ?? radius, d * 0.45) / (d || 1);
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    };
    const before = toward(points[(i + n - 1) % n]), after = toward(points[(i + 1) % n]);
    shape[i ? 'lineTo' : 'moveTo'](...before);
    shape.quadraticCurveTo(p[0], p[1], ...after);
  });
  shape.closePath();
  return shape;
}

const ATLAS = { badge: [0, 0, 256, 256], rim: [256, 0, 256, 256], word: [0, 258, 512, 90], plate: [0, 352, 256, 80], grille: [256, 352, 256, 80], door: [0, 432, 80, 80] };

function drawBadge(g, kind) {
  const line = (color, width, points) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.lineJoin = g.lineCap = 'round';
    g.beginPath();
    points.forEach(([x, y]) => g.lineTo(x, y));
    g.stroke();
  };
  const fill = (color, points) => { g.fillStyle = color; g.beginPath(); points.forEach(([x, y]) => g.lineTo(x, y)); g.fill(); };
  const disc = (color, x, y, r) => { g.fillStyle = color; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
  const base = { bolt: '#16181f', tusks: '#7a1616', peaks: '#0f5a4a', smile: '#1c7ed6', horns: '#111111', paw: '#5b21b6' }[kind];
  disc('#dfe3ea', 128, 128, 124);
  disc(base, 128, 128, 106);
  if (kind === 'bolt') fill('#ffd23f', [[150, 38], [76, 142], [120, 142], [100, 218], [184, 108], [136, 108]]);
  if (kind === 'tusks') for (const s of [-1, 1]) { g.strokeStyle = '#fff'; g.lineWidth = 24; g.lineCap = 'round'; g.beginPath(); g.moveTo(128 + s * 20, 66); g.quadraticCurveTo(128 + s * 30, 176, 128 + s * 74, 160); g.stroke(); }
  if (kind === 'peaks') { fill('#ffffff', [[44, 176], [104, 76], [142, 140], [162, 108], [212, 176]]); fill('#8fe3c0', [[104, 76], [84, 110], [104, 122], [124, 110]]); }
  if (kind === 'smile') { disc('#fff', 92, 104, 17); disc('#fff', 164, 104, 17); g.strokeStyle = '#fff'; g.lineWidth = 18; g.lineCap = 'round'; g.beginPath(); g.arc(128, 126, 56, 0.35, Math.PI - 0.35); g.stroke(); }
  if (kind === 'horns') line('#ff5a1f', 24, [[52, 82], [78, 134], [128, 150], [178, 134], [204, 82]]), fill('#ff5a1f', [[98, 150], [158, 150], [128, 208]]);
  if (kind === 'paw') { disc('#fff', 128, 158, 40); for (const [x, y] of [[74, 116], [108, 84], [148, 84], [182, 116]]) disc('#fff', x, y, 20); }
}

/** One picture per brand: badge, wheel rim, name, number plate and grille. */
function brandTexture(spec) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const g = canvas.getContext('2d');
  drawBadge(g, spec.badge);

  g.save();
  g.translate(384, 128);
  const ring = (color, r) => { g.fillStyle = color; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); };
  ring('#c9ced8', 124);
  ring('#22252d', 106);
  const spokes = { sport: 10, muscle: 5, hatch: 7, suv: 6 }[spec.id] || 8;
  for (let i = 0; i < spokes; i++) {
    g.rotate((Math.PI * 2) / spokes);
    g.fillStyle = '#dde1e8';
    g.beginPath();
    g.moveTo(-9 - 40 / spokes, -112);
    g.lineTo(9 + 40 / spokes, -112);
    g.lineTo(9 + 60 / spokes, -20);
    g.lineTo(-9 - 60 / spokes, -20);
    g.fill();
  }
  ring('#aeb4c0', 34);
  ring('#3a3f4a', 20);
  g.restore();

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#f2f4f8';
  g.font = '900 78px system-ui, sans-serif';
  g.fillText(spec.brand.toUpperCase(), 256, 306, 500);
  g.fillStyle = '#ffffff';
  g.fillRect(2, 354, 252, 76);
  g.fillStyle = '#1a2a6c';
  g.font = '800 58px system-ui, sans-serif';
  g.fillText('ZOOM 1', 128, 395, 230);
  g.fillStyle = '#0c0d11';
  g.fillRect(256, 352, 256, 80);
  g.fillStyle = '#6b717d';
  if (['pickup', 'monster', 'suv'].includes(spec.id)) for (let i = 0; i < 3; i++) g.fillRect(256, 362 + i * 25, 256, 9);
  else for (let x = 0; x < 256; x += 16) for (let y = 0; y < 80; y += 16) g.fillRect(256 + x + ((y / 16) % 2) * 8, 352 + y, 5, 5);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const textures = new Map();

export function buildCar(id, color, environment) {
  const spec = { id, ...VEHICLES[id] }, car = new THREE.Group(), body = new THREE.Group();
  if (!textures.has(id)) textures.set(id, brandTexture(spec));
  car.add(body);
  const metal = (options) => new THREE.MeshStandardMaterial({ envMap: environment, ...options });
  const materials = {
    paint: metal({ color, metalness: 0.1, roughness: 0.32, envMapIntensity: 0.5 }),
    glass: metal({ color: 0x0c131d, metalness: 0.6, roughness: 0.08, envMapIntensity: 1.1 }),
    trim: metal({ color: 0x17191f, metalness: 0.1, roughness: 0.7 }),
    chrome: metal({ color: 0xd5dae2, metalness: 0.95, roughness: 0.18 }),
    white: metal({ color: 0xf5f5f5, metalness: 0.2, roughness: 0.35 }),
    decal: new THREE.MeshLambertMaterial({ map: textures.get(id), alphaTest: 0.5, side: THREE.DoubleSide }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfffbe6 }),
    brake: new THREE.MeshBasicMaterial({ color: 0x9c1010 }),
  };
  const parts = {};
  const add = (material, g) => (parts[material] ??= []).push(g);
  const box = (material, w, h, d, x, y, z, tilt = 0) => add(material, new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z));

  const belt = spec.cabin[0][1], top = Math.max(spec.cabin[1][1], spec.cabin[2][1]), half = spec.width / 2;
  const nose = Math.max(...spec.body.map((p) => p[0])), tail = Math.min(...spec.body.map((p) => p[0]));
  /** Half the width of the lower body: narrower at the ends, and slightly at the sills. */
  const bodyHalf = (y, z) => {
    const end = clamp((Math.abs(z) - (z > 0 ? nose : -tail) + 0.75) / 0.75, 0, 1);
    return half * (1 - 0.1 * end * end) * (1 - 0.05 * clamp((belt * 0.75 - y) / belt, 0, 1));
  };
  const cabinHalf = (y) => mix(half * 0.93, half * spec.roof, clamp((y - belt) / (top - belt), 0, 1));
  /** Pushes a side outline out to a solid, then shapes its width. */
  const solid = (shape, bevel, halfAt) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: 2 - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 5 });
    g.translate(0, 0, -(1 - bevel));
    const p = g.attributes.position;
    // Outline x is the car's z, and depth runs across the car.
    for (let i = 0; i < p.count; i++) {
      const z = p.getX(i), y = p.getY(i), side = p.getZ(i), w = halfAt(y, z);
      p.setXYZ(i, -Math.sign(side) * (w - (1 - Math.abs(side))), y, z);
    }
    return smooth(g);
  };

  // Lower body, with an arch cut out over each wheel.
  const arch = spec.monster ? 0.52 : spec.wheel + 0.07, wheelY = spec.monster ? 0.45 : spec.wheel;
  const bottom = [];
  for (const z of [...spec.axles].reverse()) {
    const drop = Math.asin(clamp((wheelY - spec.bottom) / arch, -1, 1));
    for (let k = 0; k <= 12; k++) {
      const a = mix(-drop, Math.PI + drop, k / 12);
      bottom.push([z + Math.cos(a) * arch, wheelY + Math.sin(a) * arch, 0.01]);
    }
  }
  add('paint', solid(outline([...spec.body, ...bottom], 0.12), 0.07, bodyHalf));
  box('trim', spec.width - 0.62, 0.5, -tail + nose - 0.5, 0, spec.bottom + 0.28, (nose + tail) / 2);
  add('paint', solid(outline(spec.cabin, 0.1), 0.05, cabinHalf));

  // Windows. zAt gives the front or rear edge of the cabin at a height.
  const [rb, rt, ft, fb] = spec.cabin, y0 = belt + 0.1, y1 = top - 0.1;
  const zAt = (a, b, y) => mix(a[0], b[0], clamp((y - a[1]) / (b[1] - a[1]), 0, 1));
  const quad = (material, corners, uv = [0, 0, 1, 1]) => {
    const g = new THREE.BufferGeometry(), [a, b, c, d] = corners;
    g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flat(), 3));
    const [u0, v0, u1, v1] = uv;
    g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1], 2));
    g.computeVertexNormals();
    add(material, g);
  };
  const edges = [null, ...spec.pillars, null];
  for (const s of [-1, 1]) for (let i = 0; i < edges.length - 1; i++) {
    const back = (y) => (edges[i] === null ? zAt(rb, rt, y) + 0.16 : edges[i] + 0.04);
    const front = (y) => (edges[i + 1] === null ? zAt(fb, ft, y) - 0.13 : edges[i + 1] - 0.04);
    if (front(y1) - back(y1) < 0.05 && front(y0) - back(y0) < 0.12) continue;
    const at = (y, z) => [s * (cabinHalf(y) + 0.012), y, z];
    const tip = Math.max(front(y1), back(y1));
    const c = [at(y0, back(y0)), at(y0, front(y0)), at(y1, tip), at(y1, back(y1))];
    quad('glass', s > 0 ? [c[1], c[0], c[3], c[2]] : c);
  }
  const screenGlass = (a, b, out) => {
    const at = (t, s) => { const y = mix(a[1], b[1], t); return [s * (cabinHalf(y) - 0.09), y + 0.012, mix(a[0], b[0], t) + out]; };
    const c = [at(0.14, -1), at(0.14, 1), at(0.9, 1), at(0.9, -1)];
    quad('glass', out > 0 ? c : [c[1], c[0], c[3], c[2]]);
  };
  screenGlass(fb, ft, 0.022);
  screenGlass(rb, rt, -0.022);

  // Doors: thin gaps and handles. Mirrors stick out by the windshield.
  const doorTop = belt - 0.02, doorBottom = spec.bottom + 0.12;
  for (const s of [-1, 1]) {
    const lines = [fb[0] - 0.24, ...spec.pillars.slice().reverse()];
    for (const z of lines) box('trim', 0.012, doorTop - doorBottom, 0.018, s * (bodyHalf(belt * 0.8, z) + 0.001), (doorTop + doorBottom) / 2, z);
    for (const z of spec.pillars) box('chrome', 0.03, 0.03, 0.17, s * (bodyHalf(belt, z) + 0.008), belt - 0.15, z + 0.16);
    box('paint', 0.2, 0.13, 0.12, s * (half + 0.06), belt + 0.1, fb[0] - 0.36);
    box('trim', 0.03, 0.09, spec.axles[1] - spec.axles[0] - arch * 2 - 0.08, s * (bodyHalf(spec.bottom, 0) + 0.006), spec.bottom + 0.06, (spec.axles[0] + spec.axles[1]) / 2);
  }

  // Front and rear.
  const frontAt = (y) => edgeAt(spec.body, y, 1), rearAt = (y) => edgeAt(spec.body, y, -1);
  const decal = (name, w, h, y, z, back = false, x = 0) => {
    const [px, py, pw, ph] = ATLAS[name], s = back ? 1 : -1;
    // As seen by someone looking at that end of the car.
    quad('decal', [[x + s * w / 2, y - h / 2, z], [x - s * w / 2, y - h / 2, z], [x - s * w / 2, y + h / 2, z], [x + s * w / 2, y + h / 2, z]],
      [px / 512, 1 - (py + ph) / 512, (px + pw) / 512, 1 - py / 512]);
  };
  const [gw, gh, gy] = spec.grille, truck = Boolean(spec.bed), tall = truck || spec.spare;
  box(tall ? 'chrome' : 'trim', gw + 0.06, gh + 0.06, 0.08, 0, gy, frontAt(gy) - 0.02);
  decal('grille', gw, gh, gy, frontAt(gy) + 0.026);
  decal('badge', 0.2, 0.2, spec.badgeAt, frontAt(spec.badgeAt) + 0.04);
  const [lx, ly, lw, lh] = spec.lights;
  for (const s of [-1, 1]) {
    box('trim', lw + 0.05, lh + 0.05, 0.16, s * lx, ly, frontAt(ly) - 0.07);
    box('lamp', lw, lh, 0.16, s * lx, ly, frontAt(ly) - 0.055);
  }
  const bumperY = spec.bottom + 0.1;
  box(tall ? 'chrome' : 'trim', spec.width * 0.88, tall ? 0.2 : 0.11, 0.18, 0, bumperY, nose - 0.02);
  box(tall ? 'chrome' : 'trim', spec.width * 0.88, tall ? 0.18 : 0.14, 0.16, 0, bumperY, tail + 0.02);
  const [rx, ry, rw, rh] = spec.rear, back = spec.bed ? spec.bed[0] : rearAt(ry);
  for (const s of [-1, 1]) box('brake', rw, rh, 0.1, s * rx, ry, back + 0.03);
  const plateY = truck ? 0.68 : spec.spare ? 0.68 : ry - 0.24;
  decal('plate', 0.44, 0.14, plateY, rearAt(plateY) - 0.03, true);
  if (id === 'hatch') decal('badge', 0.17, 0.17, 0.82, rearAt(0.82) - 0.03, true);
  else if (!spec.spare) {
    decal('word', truck ? 1.15 : 0.56, truck ? 0.22 : 0.12, truck ? 0.98 : ry + (id === 'muscle' ? 0 : -0.08), (truck ? back : rearAt(ry)) - 0.035, true);
  }
  for (const s of [-1, 1]) if (!tall) add('chrome', new THREE.CylinderGeometry(0.055, 0.055, 0.14, 10).rotateX(Math.PI / 2).translate(s * 0.55, spec.bottom + 0.08, tail - 0.05));

  if (spec.bed) {
    const [z0, z1, floor, rim] = spec.bed, length = z1 - z0, w = bodyHalf(1, -1.4);
    for (const s of [-1, 1]) box('paint', 0.12, rim - floor + 0.1, length, s * (w - 0.06), (rim + floor) / 2 - 0.05, (z0 + z1) / 2);
    box('paint', w * 2, rim - floor + 0.1, 0.1, 0, (rim + floor) / 2 - 0.05, z0 + 0.05);
    box('trim', w * 2 - 0.24, 0.04, length - 0.1, 0, floor + 0.02, (z0 + z1) / 2);
    for (const s of [-1, 1]) box('trim', 0.14, 0.04, length, s * (w - 0.06), rim + 0.01, (z0 + z1) / 2);
  }
  if (spec.rails) for (const s of [-1, 1]) box('chrome', 0.05, 0.06, 1.7, s * (half * spec.roof - 0.12), top + 0.05, -0.75);
  if (spec.spare) {
    add('trim', new THREE.CylinderGeometry(0.34, 0.34, 0.2, 20).rotateX(Math.PI / 2).translate(0, 1.13, tail - 0.08));
    decal('badge', 0.4, 0.4, 1.13, tail - 0.19, true);
  }
  if (spec.wing) {
    box('paint', 1.7, 0.05, 0.34, 0, 1.2, -2.02, -0.1);
    for (const s of [-1, 1]) { box('trim', 0.05, 0.28, 0.2, s * 0.6, 1.06, -2); box('paint', 0.04, 0.16, 0.38, s * 0.86, 1.2, -2.02); }
  }
  if (spec.scoop) { box('paint', 0.62, 0.12, 0.7, 0, 1, 1.2); box('trim', 0.5, 0.07, 0.03, 0, 1.01, 1.555); }
  if (spec.stripes) {
    // Stripes follow the hood, the roof and the tail.
    const strip = (points) => {
      for (let i = 0; i < points.length - 1; i++) for (const x of [-0.2, 0.2]) {
        const [za, ya] = points[i], [zb, yb] = points[i + 1], up = 0.014;
        quad('white', [[x - 0.12, ya + up, za], [x - 0.12, yb + up, zb], [x + 0.12, yb + up, zb], [x + 0.12, ya + up, za]]);
      }
    };
    const tops = spec.body.slice(2, -1);
    const front = tops.filter((p) => p[0] >= 0.5), hoodStart = [fb[0] + 0.05, yOn(tops, fb[0] + 0.05)];
    if (!spec.scoop) strip([hoodStart, ...front.filter((p) => p[0] > hoodStart[0]).map(([z, y], i, all) => [z - (i === all.length - 1 ? 0.07 : 0), y])]);
    strip([[rt[0] + 0.08, rt[1]], [ft[0] - 0.08, ft[1]]]);
  }
  if (spec.monster) {
    for (const z of spec.axles) box('trim', 1.7, 0.16, 0.16, 0, -0.02, z);
    for (const s of [-1, 1]) for (const z of spec.axles) box('chrome', 0.08, 0.62, 0.08, s * 0.5, 0.25, z + 0.15, 0.3);
    box('chrome', 1.4, 0.06, 0.06, 0, top + 0.12, -0.42);
    for (const x of [-0.48, -0.16, 0.16, 0.48]) box('lamp', 0.2, 0.14, 0.08, x, top + 0.14, -0.34);
  }

  for (const [name, list] of Object.entries(parts)) {
    const mesh = new THREE.Mesh(merge(list), materials[name]);
    mesh.castShadow = ['paint', 'trim', 'glass'].includes(name);
    body.add(mesh);
  }
  body.position.y = spec.lift || 0;

  // Wheels: a tire with a rim picture on its outer face.
  const r = spec.wheel, w = spec.tire, wheels = [];
  const tire = new THREE.LatheGeometry([[r * 0.62, -w / 2], [r * 0.93, -w / 2], [r, -w * 0.34], [r, w * 0.34], [r * 0.93, w / 2], [r * 0.62, w / 2]].map(([x, y]) => new THREE.Vector2(x, y)), 24).rotateZ(Math.PI / 2);
  const treads = [tire];
  if (spec.monster) for (let i = 0; i < 18; i++) treads.push(new THREE.BoxGeometry(w * 0.9, 0.09, 0.13).translate(0, r, 0).rotateX((i / 18) * Math.PI * 2));
  const rubber = merge(treads), rim = new THREE.CircleGeometry(r * 0.67, 24), uv = rim.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (256 + uv.getX(i) * 256) / 512, 1 - (256 - uv.getY(i) * 256) / 512);
  const rubberMaterial = new THREE.MeshLambertMaterial({ color: 0x191a1f });
  for (const z of [spec.axles[1], spec.axles[0]]) for (const s of [-1, 1]) {
    const steer = new THREE.Group(), spin = new THREE.Group(), tread = new THREE.Mesh(rubber, rubberMaterial), face = new THREE.Mesh(rim, materials.decal);
    tread.castShadow = true;
    face.rotation.y = s * Math.PI / 2;
    face.position.x = s * (w / 2 - 0.035);
    spin.add(tread, face);
    steer.position.set(s * (half - w / 2 + (spec.track || 0.01)), r, z);
    steer.add(spin);
    car.add(steer);
    wheels.push({ steer, spin });
  }
  car.userData = { body, wheels, brakeLamp: materials.brake, wheelRadius: r, rideHeight: spec.lift || 0, tail };
  return car;
}

/** Where the outline's front (side 1) or rear (side -1) is at a height. */
function edgeAt(body, y, side) {
  let best = -Infinity;
  for (let i = 0; i < body.length - 1; i++) {
    const [za, ya] = body[i], [zb, yb] = body[i + 1];
    if (ya === yb || (y - ya) * (y - yb) > 0) continue;
    best = Math.max(best, side * mix(za, zb, (y - ya) / (yb - ya)));
  }
  return side * (best === -Infinity ? Math.max(...body.map((p) => side * p[0])) : best);
}

/** Height of the top of the body at a point along it. */
function yOn(points, z) {
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    if (z >= a[0] && z <= b[0]) return mix(a[1], b[1], (z - a[0]) / (b[0] - a[0]));
  }
  return points[points.length - 1][1];
}

export function disposeCar(car) {
  car.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
}
