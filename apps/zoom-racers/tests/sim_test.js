// Races every track at every difficulty without graphics.
// Run it with: tool/bazel test //apps/zoom-racers:sim_test --test_output=all
import { Track, TRACKS, HALF_WIDTH, WALL } from '../web/js/track.js';
import { RaceSim, DIFFICULTIES, noInput, speedOf } from '../web/js/sim.js';

let failures = 0;
const check = (ok, message) => { if (!ok) { failures++; console.log('FAIL: ' + message); } };

function race(sim, driver) {
  const out = { events: new Set(), lateral: 0, top: 0 };
  while (sim.phase !== 'finished' && sim.clock < 400) {
    for (const e of sim.advance(1 / 60, driver(sim))) out.events.add(e.type);
    out.lateral = Math.max(out.lateral, Math.abs(sim.player.lateral));
    out.top = Math.max(out.top, speedOf(sim.player));
    if (sim.cars.some((c) => !Number.isFinite(c.x + c.z + c.heading))) { check(false, 'position became invalid'); break; }
  }
  return out;
}

for (const id of Object.keys(TRACKS)) {
  const t = new Track(id), n = t.samples.length;
  const radius = 1 / Math.max(...t.samples.map((q) => Math.abs(q.curvature)));
  let clearance = Infinity;
  for (let i = 0; i < n; i++) for (let j = i; j < n; j++) {
    if (Math.min(j - i, n - j + i) > 45) {
      clearance = Math.min(clearance, Math.hypot(t.samples[i].x - t.samples[j].x, t.samples[i].z - t.samples[j].z));
    }
  }
  console.log(`${id}: ${t.length | 0} m, tightest bend ${radius | 0} m, clearance ${clearance | 0} m`);
  check(radius > WALL + 4, id + ': a bend is too tight for its walls');
  check(clearance > WALL * 2 + 4, id + ': the track overlaps itself');

  const drivers = {
    steady: (sim) => sim.autopilot(),
    // Brakes later, and boosts on the straights.
    skilled: (sim) => {
      const input = sim.autopilot(44);
      input.boost = sim.track.maxCurvature(sim.player.s, 60) < 0.012;
      return input;
    },
  };
  for (const d of Object.keys(DIFFICULTIES)) for (const [name, driver] of Object.entries(drivers)) {
    const sim = new RaceSim(t, d), r = race(sim, driver);
    console.log(`  ${d}, ${name} driver: place ${sim.place}, ${sim.time.toFixed(1)} s, best lap ${(sim.bestLap || 0).toFixed(1)} s, top ${(r.top * 3.6) | 0} km/h, widest ${r.lateral.toFixed(1)} m`);
    check(sim.phase === 'finished', `${id} ${d} ${name}: never finished`);
    if (name === 'skilled') check(sim.place <= 2, `${id} ${d}: a skilled driver should be near the front`);
  }
  // A small child may not touch the screen at all, or hold one side the whole time.
  for (const [name, steer] of [['no touch', 0], ['holding left', -1], ['holding right', 1]]) {
    const sim = new RaceSim(t, 'kids'), r = race(sim, () => ({ ...noInput(), steer }));
    console.log(`  kids, ${name}: place ${sim.place}, ${sim.time.toFixed(1)} s, ${sim.starCount} stars, widest ${r.lateral.toFixed(1)} m`);
    check(sim.phase === 'finished', `${id} kids ${name}: never finished`);
    check(r.lateral < HALF_WIDTH, `${id} kids ${name}: left the road`);
  }
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const wild = race(new RaceSim(t, 'pro'), () => ({ steer: random() * 2 - 1, gas: true, brake: random() < 0.1, boost: true }));
  check(wild.lateral <= WALL, id + ': the car went through a wall');
}
console.log(failures ? `${failures} checks failed` : 'All checks passed');
if (failures) process.exit(1);
