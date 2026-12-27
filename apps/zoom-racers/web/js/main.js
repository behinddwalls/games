// Ties the game together: menus, touch controls, the display over the race, and the main loop.
import { Track, TRACKS, clamp } from './track.js';
import { RaceSim, DIFFICULTIES, LAPS, RIVALS, noInput, speedOf } from './sim.js';
import { GameView, CAR_COLORS } from './scene.js';
import { GameAudio } from './audio.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(key, fallback) { try { return JSON.parse(localStorage.getItem('zoom.' + key)) ?? fallback; } catch { return fallback; } },
  set(key, value) { try { localStorage.setItem('zoom.' + key, JSON.stringify(value)); } catch { /* private browsing */ } },
};
const oneOf = (value, list) => (list.includes(value) ? value : list[0]);
const settings = {
  track: oneOf(store.get('track'), Object.keys(TRACKS)),
  difficulty: oneOf(store.get('difficulty'), Object.keys(DIFFICULTIES)),
  color: oneOf(store.get('color'), CAR_COLORS),
  muted: store.get('muted', false) === true,
};
const formatTime = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
const ordinal = (n) => n + (['th', 'st', 'nd', 'rd'][n] || 'th');

const audio = new GameAudio();
let view, sim, track, screen = 'menu', flashTimer;

// --- Controls ---

const keys = new Set();
const held = { gas: new Set(), brake: new Set(), boost: new Set() };
const steering = new Map(); // pointer id to -1...1

function readInput() {
  const input = noInput();
  const touches = [...steering.values()];
  if (touches.length) input.steer = touches[touches.length - 1];
  if (keys.has('ArrowLeft') || keys.has('KeyA')) input.steer -= 1;
  if (keys.has('ArrowRight') || keys.has('KeyD')) input.steer += 1;
  input.steer = clamp(input.steer, -1, 1);
  input.gas = held.gas.size > 0 || keys.has('ArrowUp') || keys.has('KeyW');
  input.brake = held.brake.size > 0 || keys.has('ArrowDown') || keys.has('KeyS');
  input.boost = held.boost.size > 0 || keys.has('Space');
  return input;
}

function releaseAll() {
  keys.clear();
  steering.clear();
  for (const set of Object.values(held)) set.clear();
  showControls();
}

function showControls() {
  for (const [name, set] of Object.entries(held)) $(name).classList.toggle('on', set.size > 0);
  const steer = [...steering.values()].pop() || 0;
  $('left').classList.toggle('on', steer < -0.15);
  $('right').classList.toggle('on', steer > 0.15);
}

function setupControls() {
  const controls = $('controls');
  const steerFrom = (e) => {
    if (settings.difficulty === 'kids') return e.clientX < window.innerWidth / 2 ? -1 : 1;
    // Slide a thumb across the pad to steer gently or sharply.
    const r = $('steer').getBoundingClientRect();
    return clamp((e.clientX - (r.left + r.width / 2)) / (r.width * 0.3), -1, 1);
  };
  controls.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    const button = e.target.closest('[data-hold]');
    if (button) held[button.dataset.hold].add(e.pointerId);
    // In Kids mode, anywhere on the left or right half of the screen steers.
    else if (settings.difficulty === 'kids' || e.target.closest('#steer')) steering.set(e.pointerId, steerFrom(e));
    // Keep getting this finger's moves, wherever it slides.
    try { controls.setPointerCapture(e.pointerId); } catch { /* already lifted */ }
    showControls();
  });
  controls.addEventListener('pointermove', (e) => {
    if (!steering.has(e.pointerId)) return;
    steering.set(e.pointerId, steerFrom(e));
    showControls();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    controls.addEventListener(type, (e) => {
      steering.delete(e.pointerId);
      for (const set of Object.values(held)) set.delete(e.pointerId);
      showControls();
    });
  }
  const driving = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD'];
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (screen === 'race') pause(); else if (screen === 'pause') show('race');
    } else if (screen === 'race' && driving.includes(e.code)) {
      e.preventDefault();
      keys.add(e.code);
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  // Stop Safari from zooming or showing its menus while playing.
  for (const type of ['gesturestart', 'contextmenu', 'dblclick']) {
    document.addEventListener(type, (e) => e.preventDefault());
  }
}

// --- Screens ---

function show(next) {
  screen = next;
  document.body.dataset.screen = next;
  if (next !== 'race') releaseAll();
}

function pause() {
  if (screen === 'race' && sim.phase !== 'finished') show('pause');
}

function newRace() {
  if (track?.id !== settings.track) track = new Track(settings.track);
  sim = new RaceSim(track, settings.difficulty);
  view.setRace(sim, settings.color);
  document.body.dataset.difficulty = settings.difficulty;
  drawMapBase();
}

function startRace() {
  clearTimeout(flashTimer);
  $('flash').className = '';
  newRace();
  show('race');
}

function flash(text, big = false) {
  const el = $('flash');
  el.textContent = text;
  el.className = '';
  void el.offsetWidth; // restarts the animation
  el.className = big ? 'show big' : 'show';
  clearTimeout(flashTimer);
  flashTimer = setTimeout(() => { el.className = ''; }, 950);
}

function finish(place) {
  const key = `best.${settings.track}.${settings.difficulty}`, old = store.get(key, null);
  const record = old === null || sim.bestLap < old;
  if (record) store.set(key, sim.bestLap);
  $('result-medal').textContent = ['🏆', '🥈', '🥉'][place - 1] || '🏁';
  $('result-title').textContent = place === 1 ? 'You won!' : `You came ${ordinal(place)}!`;
  $('result-time').textContent = formatTime(sim.time);
  $('result-lap').textContent = formatTime(sim.bestLap);
  $('result-record').textContent = record ? 'New record!' : `Record ${formatTime(old)}`;
  $('result-stars').textContent = sim.starCount;
  show('results');
}

function setupMenus() {
  const picker = (id, options, key, build) => {
    for (const value of options) {
      const b = document.createElement('button');
      b.type = 'button';
      build(b, value);
      b.addEventListener('click', () => {
        settings[key] = value;
        store.set(key, value);
        refresh();
        newRace();
      });
      $(id).append(b);
    }
    const refresh = () => {
      [...$(id).children].forEach((b, i) => b.setAttribute('aria-pressed', options[i] === settings[key]));
      if (key === 'difficulty') $('blurb').textContent = DIFFICULTIES[settings.difficulty].blurb;
    };
    refresh();
  };
  picker('tracks', Object.keys(TRACKS), 'track', (b, id) => {
    const icon = document.createElement('span');
    icon.textContent = TRACKS[id].emoji;
    b.append(icon, TRACKS[id].title);
  });
  picker('levels', Object.keys(DIFFICULTIES), 'difficulty', (b, id) => { b.textContent = DIFFICULTIES[id].title; });
  picker('colors', CAR_COLORS, 'color', (b, color) => {
    b.style.setProperty('--car', color);
    b.setAttribute('aria-label', 'Car color ' + ['red', 'blue', 'yellow', 'green', 'purple', 'pink'][CAR_COLORS.indexOf(color)]);
  });

  document.addEventListener('click', (e) => {
    audio.unlock();
    if (e.target.closest('button')) audio.play({ type: 'tap' });
  });
  document.addEventListener('pointerup', () => audio.unlock());
  $('start').addEventListener('click', startRace);
  $('again').addEventListener('click', startRace);
  $('restart').addEventListener('click', startRace);
  $('resume').addEventListener('click', () => show('race'));
  $('pause').addEventListener('click', pause);
  for (const id of ['quit', 'to-menu']) $(id).addEventListener('click', () => { newRace(); show('menu'); });
  const mute = $('mute'), showMute = () => {
    mute.textContent = settings.muted ? '🔇' : '🔊';
    mute.setAttribute('aria-label', settings.muted ? 'Turn sound on' : 'Turn sound off');
    audio.setMuted(settings.muted);
  };
  mute.addEventListener('click', () => { settings.muted = !settings.muted; store.set('muted', settings.muted); showMute(); });
  showMute();

  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const apple = /iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const android = /Android/.test(navigator.userAgent);
  $('install-how').textContent = apple ? 'Share' : 'the ⋮ menu';
  $('install').hidden = installed || !(apple || android);
}

// --- Display over the race ---

const map = $('map'), mapContext = map.getContext('2d'), mapBase = document.createElement('canvas');
let mapPoint;

function drawMapBase() {
  const size = 240, pad = 22, xs = track.samples.map((q) => q.x), zs = track.samples.map((q) => q.z);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  const scale = (size - pad * 2) / Math.max(x1 - x0, z1 - z0);
  // Turned so that the start straight points up, as the driver sees it.
  mapPoint = (x, z) => [size / 2 - (x - (x0 + x1) / 2) * scale, size / 2 - (z - (z0 + z1) / 2) * scale];
  map.width = map.height = mapBase.width = mapBase.height = size;
  const g = mapBase.getContext('2d');
  g.beginPath();
  for (const q of track.samples) g.lineTo(...mapPoint(q.x, q.z));
  g.closePath();
  g.lineJoin = 'round';
  for (const [width, color] of [[17, 'rgba(10,14,40,.65)'], [9, '#fff']]) {
    g.lineWidth = width;
    g.strokeStyle = color;
    g.stroke();
  }
  const [x, y] = mapPoint(track.samples[0].x, track.samples[0].z);
  g.fillStyle = '#e8423f';
  g.fillRect(x - 9, y - 2.5, 18, 5);
}

const setText = (id, text) => { const el = $(id); if (el.textContent !== text) el.textContent = text; };

function updateHud() {
  setText('place', ordinal(sim.place));
  setText('of', `/${RIVALS + 1}`);
  setText('lap', `Lap ${sim.currentLap}/${LAPS}`);
  setText('time', formatTime(sim.time));
  setText('speed', String(Math.round(Math.abs(speedOf(sim.player)) * 3.6)));
  setText('stars', String(sim.starCount));
  $('meter').style.transform = `scaleX(${sim.boost.toFixed(3)})`;
  $('boost').classList.toggle('ready', sim.boost > 0.3);
  mapContext.clearRect(0, 0, map.width, map.height);
  mapContext.drawImage(mapBase, 0, 0);
  for (let i = sim.cars.length - 1; i >= 0; i--) {
    const [x, y] = mapPoint(sim.cars[i].x, sim.cars[i].z);
    mapContext.beginPath();
    mapContext.arc(x, y, i ? 7 : 11, 0, 7);
    mapContext.fillStyle = i ? '#39415f' : settings.color;
    mapContext.fill();
    if (!i) { mapContext.lineWidth = 4; mapContext.strokeStyle = '#14162b'; mapContext.stroke(); }
  }
}

function handle(events) {
  for (const e of events) {
    audio.play(e);
    if (e.type === 'countdown') flash(String(e.n), true);
    else if (e.type === 'go') flash('GO!', true);
    else if (e.type === 'lap') flash(e.lap === LAPS ? 'Last lap!' : `Lap ${e.lap}`);
    else if (e.type === 'pad') flash('Zoom!');
    else if (e.type === 'finish') finish(e.place);
  }
  view.effects(events, sim);
}

// --- Main loop ---

/** Moves the game on by dt seconds and draws it. */
function step(dt, input = readInput()) {
  const moving = screen === 'race' || screen === 'results';
  if (moving) handle(sim.advance(dt, input));
  if (screen === 'race') updateHud();
  audio.drive({
    on: screen === 'race', speed: speedOf(sim.player), gas: input.gas || settings.difficulty === 'kids',
    boosting: sim.isBoosting, drifting: sim.isDrifting, offRoad: sim.offRoad,
  });
  view.render(sim, screen === 'pause' ? 0 : dt, screen === 'menu' ? 'menu' : 'race', input);
}

function main() {
  try {
    view = new GameView($('view'));
  } catch {
    document.body.dataset.screen = 'unsupported';
    return;
  }
  setupMenus();
  setupControls();
  newRace();
  view.resize();
  new ResizeObserver(() => view.resize()).observe($('view'));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); audio.ctx?.suspend(); } else audio.ctx?.resume().catch(() => {});
  });
  window.addEventListener('blur', releaseAll);
  show('menu');

  let last = performance.now();
  const frame = (now) => {
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    view.watchSpeed(dt);
    step(Math.min(dt, 0.1));
    if (!debug.held) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  if (!debugging && 'serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('./sw.js').catch(() => {});
}

// For checking the game from a console: hold the loop, then step it by hand.
const debug = { held: false, step, get sim() { return sim; }, get view() { return view; } };
const debugging = new URLSearchParams(location.search).has('debug');
if (debugging) window.zoom = debug;

main();
