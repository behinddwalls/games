// Everything that is drawn: the world, the cars, effects and the camera.
import * as THREE from '../vendor/three.module.js';
import { clamp, mix, wrapAngle, HALF_WIDTH, WALL } from './track.js';
import { speedOf } from './sim.js';

const THEMES = {
  meadow: {
    skyTop: 0x2f8fe8, horizon: 0xcdeeff, ground: ['#6cc24a', '#62b843', '#78cc55'], verge: 0x8fd468,
    mountain: 0x6fa58a, wall: ['#ffffff', '#e8423f'], sun: 0xfff2d6, sunPower: 2.6, sky: 0xcfe8ff, bounce: 0x6fae50,
  },
  desert: {
    skyTop: 0x3f9bd8, horizon: 0xffe3b8, ground: ['#e8b96a', '#e2b05e', '#eec47a'], verge: 0xf2cf90,
    mountain: 0xc9764a, wall: ['#ffffff', '#f08a24'], sun: 0xffe2b0, sunPower: 2.8, sky: 0xffeccc, bounce: 0xc99a58,
  },
  snow: {
    skyTop: 0x5b8fd0, horizon: 0xe6f1fb, ground: ['#eef5fb', '#e4eef7', '#f7fbff'], verge: 0xdbe8f4,
    mountain: 0x93acc9, wall: ['#ffffff', '#2f6fd6'], sun: 0xfff6ea, sunPower: 2.1, sky: 0xdcebff, bounce: 0xb9cbe0,
  },
};
export const CAR_COLORS = ['#ff3b30', '#0a84ff', '#ffcc00', '#34c759', '#bf5af2', '#ff7eb6'];
const RIVAL_COLORS = ['#ff9500', '#30d5c8', '#f2f2f7', '#8e6cef', '#3a3a44', '#ff3b30', '#0a84ff'];

const lambert = (color, extra) => new THREE.MeshLambertMaterial({ color, ...extra });

function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Small repeatable random numbers, so a track looks the same every time. */
function randomizer(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A strip along the whole track. a and b are [lateral, height] of its two edges. */
function ribbon(track, a, b, metersPerRepeat, material) {
  const n = track.samples.length;
  const repeats = Math.max(1, Math.round(track.length / metersPerRepeat));
  const pos = [], uv = [], index = [];
  for (let i = 0; i <= n; i++) {
    const q = track.samples[i % n], c = Math.cos(q.heading), s = Math.sin(q.heading);
    for (const [k, [lateral, y]] of [a, b].entries()) {
      pos.push(q.x - c * lateral, y, q.z + s * lateral);
      uv.push(k, (i / n) * repeats);
    }
    if (i < n) { const j = i * 2; index.push(j, j + 1, j + 2, j + 1, j + 3, j + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}

function starShape(outer, inner) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer, a = (i / 10) * Math.PI * 2 + Math.PI / 2;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
  }
  return shape;
}

/** The scenery and road for one track. */
class World {
  constructor(track, maxAnisotropy) {
    this.track = track;
    this.group = new THREE.Group();
    this.theme = THEMES[track.id];
    this.random = randomizer(track.length | 0);
    const theme = this.theme, add = (m) => { this.group.add(m); return m; };

    const xs = track.samples.map((q) => q.x), zs = track.samples.map((q) => q.z);
    this.bounds = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    this.center = { x: (this.bounds.x0 + this.bounds.x1) / 2, z: (this.bounds.z0 + this.bounds.z1) / 2 };

    const groundTexture = canvasTexture(128, 128, (g) => {
      g.fillStyle = theme.ground[0];
      g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 260; i++) {
        g.fillStyle = theme.ground[1 + (i % 2)];
        g.fillRect(this.random() * 124, this.random() * 124, 3 + this.random() * 7, 3 + this.random() * 5);
      }
    });
    groundTexture.repeat.set(140, 140);
    const ground = add(new THREE.Mesh(new THREE.PlaneGeometry(2400, 2400), lambert(0xffffff, { map: groundTexture })));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(this.center.x, -0.12, this.center.z);
    ground.receiveShadow = true;

    const road = canvasTexture(256, 256, (g) => {
      g.fillStyle = track.id === 'snow' ? '#5d6675' : '#54565f';
      g.fillRect(0, 0, 256, 256);
      for (let i = 0; i < 900; i++) {
        g.fillStyle = i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.07)';
        g.fillRect(this.random() * 256, this.random() * 256, 2, 4);
      }
      g.fillStyle = '#f4f4f4';
      g.fillRect(5, 0, 5, 256);
      g.fillRect(246, 0, 5, 256);
      g.fillStyle = '#ffd84a';
      g.fillRect(126, 0, 4, 128);
    });
    const curb = canvasTexture(4, 64, (g) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 4, 32);
      g.fillStyle = theme.wall[1];
      g.fillRect(0, 32, 4, 32);
    });
    const wall = canvasTexture(8, 64, (g) => {
      g.fillStyle = theme.wall[0];
      g.fillRect(0, 0, 8, 64);
      g.fillStyle = theme.wall[1];
      g.fillRect(0, 32, 8, 32);
    });
    for (const t of [road, curb, wall]) t.anisotropy = maxAnisotropy;
    add(ribbon(track, [-WALL, 0], [WALL, 0], 10, lambert(theme.verge)));
    add(ribbon(track, [-HALF_WIDTH, 0.05], [HALF_WIDTH, 0.05], 14, lambert(0xffffff, { map: road })));
    const curbMaterial = lambert(0xffffff, { map: curb });
    add(ribbon(track, [-HALF_WIDTH - 1, 0.06], [-HALF_WIDTH, 0.1], 4, curbMaterial));
    add(ribbon(track, [HALF_WIDTH, 0.1], [HALF_WIDTH + 1, 0.06], 4, curbMaterial));
    const wallMaterial = lambert(0xffffff, { map: wall, side: THREE.DoubleSide });
    const top = lambert(0xffffff);
    for (const side of [-1, 1]) {
      add(ribbon(track, [side * WALL, 0], [side * WALL, 0.95], 8, wallMaterial));
      add(ribbon(track, [side * WALL + (side < 0 ? -0.35 : 0), 0.95], [side * WALL + (side > 0 ? 0.35 : 0), 0.95], 8, top));
    }

    this.addSky(add);
    this.addStart(add);
    this.addPlants();
    if (track.id === 'meadow') this.addBalloons(add);
    if (track.id === 'snow') this.addSnowfall(add);
  }

  addSky(add) {
    const top = new THREE.Color(this.theme.skyTop), low = new THREE.Color(this.theme.horizon);
    const g = new THREE.SphereGeometry(1300, 24, 16), p = g.attributes.position, colors = [];
    for (let i = 0; i < p.count; i++) {
      const c = low.clone().lerp(top, clamp(p.getY(i) / 700, 0, 1) ** 0.7);
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    this.sky = add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false,
    })));
    this.sky.renderOrder = -1;

    const cone = new THREE.ConeGeometry(1, 1, 5);
    const mountains = add(new THREE.InstancedMesh(cone, lambert(0xffffff, { flatShading: true }), 34));
    const caps = add(new THREE.InstancedMesh(cone, lambert(0xffffff, { flatShading: true }), 34));
    const o = new THREE.Object3D(), base = new THREE.Color(this.theme.mountain);
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2 + this.random() * 0.1, d = 620 + this.random() * 200;
      const h = 90 + this.random() * 150, r = h * (0.8 + this.random() * 0.4);
      o.rotation.y = this.random() * 3;
      o.position.set(this.center.x + Math.sin(a) * d, h / 2 - 3, this.center.z + Math.cos(a) * d);
      o.scale.set(r, h, r);
      o.updateMatrix();
      mountains.setMatrixAt(i, o.matrix);
      mountains.setColorAt(i, base.clone().offsetHSL(0, 0, (this.random() - 0.5) * 0.1));
      // Snow on the peaks, a little wider than the rock under it.
      const part = this.track.id === 'desert' ? 0.0001 : 0.3;
      o.position.y = h - 3 - (h * part) / 2 + 0.6;
      o.scale.set(r * part * 1.04, h * part, r * part * 1.04);
      o.updateMatrix();
      caps.setMatrixAt(i, o.matrix);
    }

    const puff = new THREE.IcosahedronGeometry(1, 1);
    const clouds = add(new THREE.InstancedMesh(puff, new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false, transparent: true, opacity: 0.9 }), 72));
    for (let i = 0; i < 18; i++) {
      const a = this.random() * Math.PI * 2, d = 380 + this.random() * 450, y = 170 + this.random() * 120;
      for (let k = 0; k < 4; k++) {
        const r = 16 + this.random() * 16;
        o.rotation.set(0, 0, 0);
        o.position.set(this.center.x + Math.sin(a) * d + (k - 1.5) * 20, y + this.random() * 6, this.center.z + Math.cos(a) * d);
        o.scale.set(r * 1.3, r * 0.6, r);
        o.updateMatrix();
        clouds.setMatrixAt(i * 4 + k, o.matrix);
      }
    }
  }

  addStart(add) {
    const at = this.track.sample(0), gate = new THREE.Group();
    gate.position.set(at.x, 0, at.z);
    gate.rotation.y = at.heading;
    add(gate);
    const box = (w, h, d, x, y, z, material) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
      m.position.set(x, y, z);
      m.castShadow = true;
      gate.add(m);
      return m;
    };
    const checker = canvasTexture(256, 32, (g) => {
      for (let i = 0; i < 32; i++) for (let j = 0; j < 4; j++) {
        g.fillStyle = (i + j) % 2 ? '#111' : '#fff';
        g.fillRect(i * 8, j * 8, 8, 8);
      }
    });
    const line = new THREE.Mesh(new THREE.PlaneGeometry(HALF_WIDTH * 2, 2), lambert(0xffffff, { map: checker }));
    line.rotation.x = -Math.PI / 2;
    line.position.y = 0.09;
    line.receiveShadow = true;
    gate.add(line);

    const banner = canvasTexture(1024, 128, (g) => {
      g.fillStyle = '#14162b';
      g.fillRect(0, 0, 1024, 128);
      for (let i = 0; i < 64; i++) for (const y of [0, 112]) {
        g.fillStyle = (i + (y ? 1 : 0)) % 2 ? '#fff' : '#111';
        g.fillRect(i * 16, y, 16, 16);
      }
      g.fillStyle = '#ffd23f';
      g.font = '900 78px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('ZOOM RACERS', 512, 67);
    });
    const post = lambert(0xe8423f);
    for (const x of [-10.5, 10.5]) box(0.9, 8, 0.9, x, 4, 0, post);
    const face = lambert(0xffffff, { map: banner }), plain = lambert(0x14162b);
    // The back (-z) is the side that drivers see.
    box(22, 2.6, 0.7, 0, 7.6, 0, [plain, plain, plain, plain, face, face]);

    // Grandstands with a crowd, on both sides of the start.
    const crowd = canvasTexture(256, 128, (g) => {
      g.fillStyle = '#39415f';
      g.fillRect(0, 0, 256, 128);
      const shirts = ['#ff5a5f', '#ffd23f', '#3ec1d3', '#f7f7f7', '#8ac926', '#ff924c', '#b388eb'];
      for (let row = 0; row < 5; row++) for (let i = 0; i < 20; i++) {
        const x = 7 + i * 12.6 + this.random() * 3, y = 14 + row * 25;
        g.fillStyle = shirts[(this.random() * shirts.length) | 0];
        g.fillRect(x - 4, y, 9, 11);
        g.fillStyle = ['#ffd7b5', '#c98f63', '#8a5a3b'][(this.random() * 3) | 0];
        g.beginPath();
        g.arc(x, y - 4, 4, 0, 7);
        g.fill();
      }
    });
    const seats = lambert(0xffffff, { map: crowd });
    for (const side of [-1, 1]) for (const z of [-34, 22]) {
      const stand = new THREE.Mesh(new THREE.PlaneGeometry(30, 11), seats);
      stand.position.set(side * 22, 4.6, z);
      stand.rotation.order = 'YXZ';
      stand.rotation.set(-0.75, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
      gate.add(stand);
      box(10, 0.4, 31, side * 23, 11, z, lambert(side > 0 ? 0xe8423f : 0x2f6fd6));
      for (const dz of [-14, 14]) box(0.4, 11, 0.4, side * 26.5, 5.5, z + dz, plain);
    }
  }

  addPlants() {
    const spots = [], b = this.bounds, kind = this.track.id;
    const count = kind === 'desert' ? 170 : 330, start = this.track.sample(0);
    for (let tries = 0; spots.length < count && tries < 6000; tries++) {
      const x = mix(b.x0 - 130, b.x1 + 130, this.random()), z = mix(b.z0 - 130, b.z1 + 130, this.random());
      if (this.track.distanceToCenterLine(x, z) < WALL + 6) continue;
      if (Math.hypot(x - start.x, z - start.z) < 62) continue;
      spots.push({ x, z, size: 0.75 + this.random() * 0.8, turn: this.random() * 6, tint: this.random() });
    }
    const scatter = (geometry, color, list, place, tint = 0.08) => {
      const mesh = new THREE.InstancedMesh(geometry, lambert(0xffffff, { flatShading: true }), list.length);
      const o = new THREE.Object3D(), c = new THREE.Color(color);
      list.forEach((q, i) => {
        o.position.set(q.x, 0, q.z);
        o.rotation.set(0, q.turn, 0);
        o.scale.setScalar(q.size);
        place(o, q);
        o.updateMatrix();
        mesh.setMatrixAt(i, o.matrix);
        mesh.setColorAt(i, c.clone().offsetHSL(0, 0, (q.tint - 0.5) * tint));
      });
      mesh.castShadow = true;
      this.group.add(mesh);
    };
    const lift = (y, r = 1, h = 1) => (o, q) => { o.position.y = y * q.size; o.scale.set(r * q.size, h * q.size, r * q.size); };

    if (kind === 'desert') {
      const cactus = spots.slice(0, 105), rocks = spots.slice(105);
      const arm = (dx, y, h) => (o, q) => {
        o.position.set(q.x + Math.cos(q.turn) * dx * q.size, y * q.size, q.z - Math.sin(q.turn) * dx * q.size);
        o.scale.set(0.62 * q.size, h * q.size, 0.62 * q.size);
      };
      const stem = new THREE.CapsuleGeometry(0.7, 3.4, 3, 7);
      scatter(stem, 0x3f9b55, cactus, lift(2.3));
      scatter(stem, 0x3f9b55, cactus, arm(1.25, 3.2, 0.5));
      scatter(stem, 0x3f9b55, cactus, arm(-1.25, 2.6, 0.45));
      scatter(new THREE.DodecahedronGeometry(2), 0xc4804f, rocks, lift(0.7, 1.3, 0.9), 0.14);
      return;
    }
    const pines = kind === 'snow' ? spots : spots.slice(0, 190), round = kind === 'snow' ? [] : spots.slice(190);
    scatter(new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6), 0x8a5a35, spots, lift(1.2));
    const green = kind === 'snow' ? 0x3c7d6b : 0x2f9148;
    scatter(new THREE.ConeGeometry(2.6, 3.8, 7), green, pines, lift(3.4));
    scatter(new THREE.ConeGeometry(2, 3.2, 7), kind === 'snow' ? 0xf4faff : 0x37a354, pines, lift(5.4));
    scatter(new THREE.ConeGeometry(1.3, 2.4, 7), kind === 'snow' ? 0xffffff : 0x42b562, pines, lift(7.1));
    if (round.length) scatter(new THREE.IcosahedronGeometry(2.7, 1), 0x59b83f, round, lift(4.6), 0.14);
  }

  addBalloons(add) {
    this.balloons = ['#ff5a5f', '#ffd23f', '#3ec1d3'].map((color, i) => {
      const b = new THREE.Group();
      const skin = canvasTexture(64, 8, (g) => {
        for (let k = 0; k < 8; k++) { g.fillStyle = k % 2 ? '#ffffff' : color; g.fillRect(k * 8, 0, 8, 8); }
      });
      const bag = new THREE.Mesh(new THREE.SphereGeometry(9, 16, 12), lambert(0xffffff, { map: skin }));
      bag.scale.y = 1.15;
      const basket = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 3), lambert(0x9a6a3c));
      basket.position.y = -14;
      b.add(bag, basket);
      const p = this.track.point(this.track.length * (0.08 + i * 0.3), i % 2 ? 60 : -55);
      b.position.set(p.x, 48 + i * 10, p.z);
      b.userData.y = b.position.y;
      return add(b);
    });
  }

  addSnowfall(add) {
    const p = [];
    for (let i = 0; i < 700; i++) p.push(this.random() * 80 - 40, this.random() * 34, this.random() * 80 - 40);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    this.snow = add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.22, transparent: true, opacity: 0.9 })));
    this.snow.frustumCulled = false;
  }

  update(clock, dt, camera) {
    this.sky.position.set(camera.position.x, 0, camera.position.z);
    this.balloons?.forEach((b, i) => { b.position.y = b.userData.y + Math.sin(clock * 0.4 + i * 2) * 3; b.rotation.y = clock * 0.1; });
    if (this.snow) {
      const p = this.snow.geometry.attributes.position, c = camera.position;
      const near = (v, center) => center + ((((v - center + 40) % 80) + 80) % 80) - 40;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i) - dt * 5;
        p.setXYZ(i, near(p.getX(i) + dt, c.x), y < 0 ? y + 34 : y, near(p.getZ(i), c.z));
      }
      p.needsUpdate = true;
    }
  }

  dispose() {
    this.group.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [o.material].flat()) { m?.map?.dispose(); m?.dispose(); }
      if (o.isInstancedMesh) o.dispose();
    });
  }
}

/** A chunky toy race car facing +z, 4.3 m long. */
function buildCar(color) {
  const car = new THREE.Group(), body = new THREE.Group();
  car.add(body);
  const paint = new THREE.MeshPhongMaterial({ color, shininess: 90, specular: 0x555555 });
  const dark = lambert(0x1d1f2a), glass = new THREE.MeshPhongMaterial({ color: 0x23324a, shininess: 140, specular: 0xaaccee });
  const white = lambert(0xffffff);
  // Side view outlines: x is forward, y is up.
  const extrude = (points, width, bevel, material) => {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: width - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
    g.translate(0, 0, -(width / 2 - bevel));
    g.rotateY(-Math.PI / 2);
    const m = new THREE.Mesh(g, material);
    m.castShadow = true;
    body.add(m);
  };
  const box = (w, h, d, x, y, z, material) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.castShadow = true;
    body.add(m);
    return m;
  };
  extrude([[-2, 0.38], [2, 0.38], [2.05, 0.6], [1.2, 0.86], [-1.7, 0.98], [-2.05, 0.9]], 1.86, 0.1, paint);
  extrude([[-1.25, 0.95], [0.85, 0.9], [0.2, 1.42], [-0.75, 1.45]], 1.42, 0.1, glass);
  extrude([[-0.72, 1.5], [0.14, 1.47], [0.05, 1.56], [-0.62, 1.58]], 1.3, 0.05, paint);
  const stripe = box(0.42, 0.02, 1.25, 0, 0.98, 1.42, white);
  stripe.rotation.x = 0.31;
  box(0.42, 0.02, 0.7, 0, 1.645, -0.28, white);
  box(1.9, 0.09, 0.5, 0, 1.42, -1.95, paint);
  for (const x of [-0.65, 0.65]) box(0.1, 0.4, 0.3, x, 1.2, -1.9, dark);
  box(1.96, 0.14, 0.3, 0, 0.3, 2, dark);
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff7d0 });
  for (const x of [-0.66, 0.66]) box(0.4, 0.16, 0.1, x, 0.64, 2.12, lamp);
  const brakeLamp = new THREE.MeshBasicMaterial({ color: 0x9c1010 });
  for (const x of [-0.62, 0.62]) box(0.5, 0.16, 0.08, x, 0.74, -2.15, brakeLamp);

  const tire = new THREE.CylinderGeometry(0.44, 0.44, 0.4, 16).rotateZ(Math.PI / 2);
  const hub = new THREE.BoxGeometry(0.42, 0.42, 0.13);
  const wheels = [];
  for (const [x, z] of [[-0.92, 1.28], [0.92, 1.28], [-0.92, -1.28], [0.92, -1.28]]) {
    const steer = new THREE.Group(), spin = new THREE.Group();
    const rubber = new THREE.Mesh(tire, dark);
    rubber.castShadow = true;
    spin.add(rubber, new THREE.Mesh(hub, white));
    steer.position.set(x, 0.44, z);
    steer.add(spin);
    car.add(steer);
    wheels.push({ steer, spin });
  }
  car.userData = { body, wheels, brakeLamp };
  return car;
}

/** Little tumbling blobs for smoke, dust, flames and confetti. */
class Particles {
  constructor(scene, size = 160) {
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.85 }), size);
    this.mesh.frustumCulled = false;
    this.items = Array.from({ length: size }, () => ({ life: 0, age: 1 }));
    this.next = 0;
    this.o = new THREE.Object3D();
    this.color = new THREE.Color();
    for (let i = 0; i < size; i++) this.mesh.setColorAt(i, this.color);
    scene.add(this.mesh);
  }

  emit(x, y, z, vx, vy, vz, { color, size, life, grow = 0, gravity = 0 }) {
    const i = this.next;
    this.next = (i + 1) % this.items.length;
    Object.assign(this.items[i], { x, y, z, vx, vy, vz, size, life, grow, gravity, age: 0 });
    this.mesh.setColorAt(i, this.color.set(color));
    this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt) {
    this.items.forEach((p, i) => {
      if (p.age < p.life) {
        p.age += dt;
        p.vy -= p.gravity * dt;
        p.x += p.vx * dt;
        p.y = Math.max(0.1, p.y + p.vy * dt);
        p.z += p.vz * dt;
        const t = clamp(p.age / p.life, 0, 1);
        this.o.position.set(p.x, p.y, p.z);
        this.o.rotation.set(p.age * 5 + i, p.age * 4, 0);
        this.o.scale.setScalar(Math.max(0, (p.size + p.grow * t) * (1 - t * t)));
      } else {
        this.o.scale.setScalar(0);
      }
      this.o.updateMatrix();
      this.mesh.setMatrixAt(i, this.o.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear() { for (const p of this.items) p.age = p.life = 0; }
}

export class GameView {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.maxRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.ratio = this.maxRatio;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xffffff, 160, 900);
    this.camera = new THREE.PerspectiveCamera(60, 1, 0.5, 1700);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1.7);
    this.sun = new THREE.DirectionalLight(0xffffff, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.normalBias = 0.05;
    this.sun.shadow.bias = -0.0008;
    Object.assign(this.sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 160 });
    this.scene.add(this.hemi, this.sun, this.sun.target);
    this.particles = new Particles(this.scene);
    this.cars = [];
    this.pickups = new THREE.Group();
    this.scene.add(this.pickups);
    this.clock = 0;
    this.shake = 0;
    this.camHeading = 0;
    this.camLook = new THREE.Vector3();
    this.boostGlow = 0;
    this.slowFrames = 0;
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setPixelRatio(this.ratio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Lowers the resolution if the phone can't keep up. */
  watchSpeed(dt) {
    if (dt > 0.2) return;
    this.slowFrames = clamp(this.slowFrames + (dt > 1 / 40 ? 1 : -0.5), 0, 60);
    if (this.slowFrames >= 60 && this.ratio > 1) {
      this.ratio = Math.max(1, this.ratio - 0.35);
      this.slowFrames = 0;
      this.resize();
    }
  }

  setRace(sim, playerColor) {
    if (this.world?.track !== sim.track) {
      if (this.world) { this.scene.remove(this.world.group); this.world.dispose(); }
      this.world = new World(sim.track, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
      this.scene.add(this.world.group);
      const t = this.world.theme;
      this.scene.fog.color.set(t.horizon);
      this.sun.color.set(t.sun);
      this.sun.intensity = t.sunPower;
      this.hemi.color.set(t.sky);
      this.hemi.groundColor.set(t.bounce);
    }
    if (this.playerColor !== playerColor || !this.cars.length) {
      this.playerColor = playerColor;
      for (const c of this.cars) this.scene.remove(c);
      const rivals = RIVAL_COLORS.filter((c) => c !== playerColor);
      this.cars = sim.cars.map((_, i) => buildCar(i ? rivals[i - 1] : playerColor));
      this.scene.add(...this.cars);
    }
    this.buildPickups(sim);
    this.particles.clear();
    this.camHeading = sim.player.heading;
    this.lastPadTimer = 0;
  }

  buildPickups(sim) {
    this.pickups.clear();
    this.starGeometry ??= new THREE.ExtrudeGeometry(starShape(0.85, 0.4), { depth: 0.2, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 1 }).translate(0, 0, -0.1);
    this.starMaterial ??= new THREE.MeshPhongMaterial({ color: 0xffc800, emissive: 0x9a6200, shininess: 100 });
    this.padMaterial ??= new THREE.MeshBasicMaterial({
      map: canvasTexture(64, 128, (g) => {
        g.fillStyle = '#0a5bff';
        g.fillRect(0, 0, 64, 128);
        g.strokeStyle = '#7dfcff';
        g.lineWidth = 11;
        for (let y = -8; y < 150; y += 43) {
          g.beginPath();
          g.moveTo(8, y + 24);
          g.lineTo(32, y);
          g.lineTo(56, y + 24);
          g.stroke();
        }
      }),
    });
    this.padGeometry ??= new THREE.PlaneGeometry(4, 6).rotateX(-Math.PI / 2).rotateY(Math.PI);
    const place = (mesh, item, y) => {
      const p = sim.track.point(item.s, item.lateral);
      mesh.position.set(p.x, y, p.z);
      mesh.rotation.y = sim.track.sample(item.s).heading;
      this.pickups.add(mesh);
      return mesh;
    };
    this.starMeshes = sim.stars.map((q) => place(new THREE.Mesh(this.starGeometry, this.starMaterial), q, 1.2));
    sim.pads.forEach((q) => place(new THREE.Mesh(this.padGeometry, this.padMaterial), q, 0.12));
  }

  effects(events, sim) {
    const c = sim.player;
    for (const e of events) {
      if (e.type === 'star') {
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          this.particles.emit(c.x, 1.3, c.z, c.vx * 0.9 + Math.cos(a) * 5, 3 + Math.random() * 3, c.vz * 0.9 + Math.sin(a) * 5, { color: 0xffd84a, size: 0.17, life: 0.5, gravity: 9 });
        }
      } else if (e.type === 'wall' || e.type === 'bump') {
        this.shake = 0.5;
      } else if (e.type === 'pad') {
        this.shake = 0.2;
      } else if (e.type === 'finish') {
        this.confettiLeft = 3;
      }
    }
  }

  /** mode: 'menu' circles the car, 'race' follows it. */
  render(sim, dt, mode, input) {
    this.clock += dt;
    this.updateCars(sim, dt, input);
    for (const [i, m] of this.starMeshes.entries()) {
      m.visible = sim.clock >= sim.stars[i].hiddenUntil;
      m.rotation.y = this.clock * 2.4 + i * 0.5;
      m.position.y = 1.25 + Math.sin(this.clock * 3 + i * 0.6) * 0.16;
    }
    this.updateEffects(sim, dt, mode);
    this.moveCamera(sim, dt, mode);
    this.world.update(this.clock, dt, this.camera);
    const c = sim.player;
    this.sun.target.position.set(c.x + Math.sin(c.heading) * 18, 0, c.z + Math.cos(c.heading) * 18);
    this.sun.position.copy(this.sun.target.position).add({ x: 38, y: 62, z: -26 });
    this.renderer.render(this.scene, this.camera);
  }

  updateCars(sim, dt, input) {
    sim.cars.forEach((c, i) => {
      const car = this.cars[i], { body, wheels, brakeLamp } = car.userData, speed = speedOf(c);
      car.position.set(c.x, 0.05, c.z);
      car.rotation.y = c.heading;
      const drift = i === 0 && sim.isDrifting ? 1 : 0, follow = Math.min(1, dt * 8);
      const lean = clamp(c.steer * speed * 0.0028, -0.13, 0.13);
      body.rotation.z += (lean - body.rotation.z) * follow;
      const pitch = i === 0 && sim.isBoosting ? -0.05 : i === 0 && input?.brake && speed > 3 ? 0.035 : 0;
      body.rotation.x += (pitch - body.rotation.x) * follow;
      body.rotation.y += (-drift * c.steer * 0.22 - body.rotation.y) * follow;
      body.position.y = Math.sin(this.clock * 31 + i * 2) * 0.006 * Math.min(1, Math.abs(speed) / 10);
      wheels.forEach((w, k) => {
        w.spin.rotation.x += (speed / 0.44) * dt;
        if (k < 2) w.steer.rotation.y = -c.steer * 0.42;
      });
      if (i === 0) brakeLamp.color.set(input?.brake ? 0xff2a2a : 0x9c1010);
    });
  }

  updateEffects(sim, dt, mode) {
    const c = sim.player, fx = Math.sin(c.heading), fz = Math.cos(c.heading), speed = speedOf(c);
    const spread = () => (Math.random() - 0.5) * 2;
    const at = (back, side) => [c.x - fx * back - fz * side, c.z - fz * back + fx * side];
    if (mode === 'race' && dt > 0) {
      if ((sim.isDrifting || (sim.offRoad && speed > 9)) && Math.random() < dt * 70) {
        const [x, z] = at(1.7, Math.random() < 0.5 ? -0.9 : 0.9);
        const color = sim.isDrifting && !sim.offRoad ? 0xf2f2f2 : this.world.theme.ground[1];
        this.particles.emit(x, 0.3, z, c.vx * 0.3 + spread(), 1 + Math.random(), c.vz * 0.3 + spread(), { color, size: 0.2, grow: 0.45, life: 0.6 });
      }
      if (sim.isBoosting && Math.random() < dt * 90) {
        const [x, z] = at(2.3, Math.random() < 0.5 ? -0.45 : 0.45);
        this.particles.emit(x, 0.5, z, c.vx * 0.72 + spread(), spread() * 0.5, c.vz * 0.72 + spread(), { color: Math.random() < 0.5 ? 0xff8a1f : 0xffe04a, size: 0.3, life: 0.22 });
      }
    }
    if (this.confettiLeft > 0) {
      this.confettiLeft -= dt;
      if (Math.random() < dt * 60) {
        const color = CAR_COLORS[(Math.random() * CAR_COLORS.length) | 0];
        this.particles.emit(c.x + spread() * 6 + c.vx * 0.5, 7, c.z + spread() * 6 + c.vz * 0.5, c.vx * 0.8 + spread() * 2, spread(), c.vz * 0.8 + spread() * 2, { color, size: 0.17, life: 1.8, gravity: 4 });
      }
    }
    this.particles.update(dt);
  }

  moveCamera(sim, dt, mode) {
    const c = sim.player, cam = this.camera, portrait = cam.aspect < 1;
    let fov = portrait ? 74 : 58;
    if (mode === 'menu' || sim.phase === 'finished') {
      const a = this.clock * 0.35 + 2.4, d = portrait ? 9.5 : 8;
      cam.position.set(c.x + Math.sin(a) * d, 2.7, c.z + Math.cos(a) * d);
      // In the menu the car sits above or beside the panel.
      this.camLook.set(c.x, portrait ? -1.6 : 0.7, c.z);
      cam.lookAt(this.camLook);
      if (!portrait && mode === 'menu') cam.rotateY(-0.36);
      this.camHeading = c.heading;
    } else {
      const speed = speedOf(c);
      // Blend in the direction of travel, so drifts show the side of the car.
      const travel = speed > 8 ? wrapAngle(Math.atan2(c.vx, c.vz) - c.heading) * 0.5 : 0;
      this.camHeading += wrapAngle(c.heading + travel - this.camHeading) * (1 - Math.exp(-dt * 7));
      this.boostGlow += ((sim.isBoosting ? 1 : 0) - this.boostGlow) * (1 - Math.exp(-dt * 6));
      const intro = sim.phase === 'countdown' ? clamp((sim.countdownLeft - 1) / 2.6, 0, 1) ** 2 : 0;
      const d = (portrait ? 8.6 : 7.4) + this.boostGlow * 0.8 + intro * 9;
      const h = this.camHeading + intro * 1.4;
      this.shake = Math.max(0, this.shake - dt * 1.5);
      const jolt = () => (Math.random() - 0.5) * this.shake * 0.5;
      cam.position.set(c.x - Math.sin(h) * d + jolt(), (portrait ? 4.1 : 3.3) + intro * 4 + jolt(), c.z - Math.cos(h) * d + jolt());
      this.camLook.set(c.x + Math.sin(this.camHeading) * 7 * (1 - intro), 1.1, c.z + Math.cos(this.camHeading) * 7 * (1 - intro));
      cam.lookAt(this.camLook);
      fov += this.boostGlow * 12 + clamp(speed / 55, 0, 1) * 6;
    }
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
  }
}
