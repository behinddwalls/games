// All of the game's rules, with no graphics or sound.
import { clamp, mix, wrapAngle, HALF_WIDTH, WALL } from './track.js';

export const LAPS = 3;
export const RIVALS = 5;

export const DIFFICULTIES = {
  // skill: rivals' speed against the player's top speed, slowest to fastest.
  // rubberBand: how strongly rivals wait for, or catch up with, the player.
  kids: { title: 'Kids', blurb: 'Drives itself. Just steer!', topSpeed: 32, skill: [0.78, 0.94], rubberBand: 1, grip: 32 },
  normal: { title: 'Normal', blurb: 'Gas, brake and drift', topSpeed: 45, skill: [0.86, 0.96], rubberBand: 0.6, grip: 32 },
  pro: { title: 'Pro', blurb: 'Faster cars, tough rivals', topSpeed: 55, skill: [0.88, 0.97], rubberBand: 0.25, grip: 34 },
};

export const noInput = () => ({ steer: 0, gas: false, brake: false, boost: false });
export const speedOf = (c) => c.vx * Math.sin(c.heading) + c.vz * Math.cos(c.heading);

export class RaceSim {
  constructor(track, difficulty) {
    this.track = track;
    this.difficulty = difficulty;
    this.rules = DIFFICULTIES[difficulty];
    this.phase = 'countdown'; // countdown, racing, finished
    this.cars = []; // cars[0] is the player
    this.stars = [];
    this.pads = [];
    this.time = 0;
    this.clock = 0;
    this.boost = 0.3;
    this.padTimer = 0;
    this.isBoosting = false;
    this.isDrifting = false;
    this.offRoad = false;
    this.starCount = 0;
    this.bestLap = null;
    this.finalPlace = null;
    this.lapStart = 0;
    this.lapsDone = 0;
    this.countdownLeft = 3.6;
    this.lastCount = 4;
    this.bumpCooldown = 0;
    this.events = [];

    // The player starts at the back, so there is always somebody to overtake.
    for (let i = 0; i <= RIVALS; i++) {
      const slot = i === 0 ? RIVALS : i - 1;
      const progress = -8 - slot * 7, lateral = slot % 2 === 0 ? -3 : 3;
      const p = track.point(progress, lateral);
      this.cars.push({
        x: p.x, z: p.z, heading: track.sample(progress).heading, vx: 0, vz: 0,
        s: track.wrap(progress), lateral, progress, steer: 0,
        skill: i === 0 ? 1 : mix(this.rules.skill[1], this.rules.skill[0], (i - 1) / (RIVALS - 1)),
      });
    }
    for (let s = 70, group = 0; s < track.length - 50; s += 95, group++) {
      const lane = [-4.5, 0, 4.5][(group * 2 + 1) % 3];
      for (let k = 0; k < 4; k++) this.stars.push({ s: s + k * 7, lateral: lane, hiddenUntil: 0 });
      if (group % 2 === 1) this.pads.push({ s: s + 45, lateral: -lane * 0.8, hiddenUntil: 0 });
    }
  }

  get player() { return this.cars[0]; }
  get currentLap() { return clamp(Math.floor(this.player.progress / this.track.length) + 1, 1, LAPS); }
  get lapTime() { return this.phase === 'countdown' ? 0 : this.time - this.lapStart; }
  get place() {
    if (this.finalPlace) return this.finalPlace;
    return 1 + this.cars.filter((c, i) => i > 0 && c.progress > this.player.progress).length;
  }

  /** Advances the race and returns what happened, for sounds and effects. */
  advance(dt, input) {
    this.events = [];
    dt = Math.min(dt, 0.1);
    // Equal slices of the frame, so movement is as smooth as the display.
    const n = Math.max(1, Math.ceil(dt * 120 - 0.05));
    for (let i = 0; i < n; i++) this.tick(input, dt / n);
    return this.events;
  }

  tick(input, dt) {
    this.clock += dt;
    if (this.phase === 'countdown') {
      this.countdownLeft -= dt;
      const n = Math.ceil(this.countdownLeft);
      if (n < this.lastCount && n > 0) { this.lastCount = n; this.events.push({ type: 'countdown', n }); }
      if (this.countdownLeft > 0) return;
      this.phase = 'racing';
      this.events.push({ type: 'go' });
    }
    if (this.phase === 'racing') this.time += dt;
    this.bumpCooldown = Math.max(0, this.bumpCooldown - dt);
    this.movePlayer(this.phase === 'finished' ? this.autopilot() : input, dt);
    for (let i = 1; i < this.cars.length; i++) this.moveRival(i, dt);
    this.collide();
    if (this.phase === 'racing') { this.collect(); this.updateLaps(); }
  }

  // --- Player ---

  /** Steering that follows the road from wherever the car is now. */
  followRoad(lateral) {
    const c = this.player;
    const target = this.track.point(c.s + 9 + Math.max(speedOf(c), 0) * 0.45, lateral);
    const error = wrapAngle(Math.atan2(target.x - c.x, target.z - c.z) - c.heading);
    return clamp(-error * 3, -1, 1);
  }

  /** Drives a whole race. It takes over after the finish, and tests use it as a driver. */
  autopilot(grip = 26) {
    const c = this.player, speed = speedOf(c);
    const safe = Math.sqrt(grip / Math.max(this.track.maxCurvature(c.s, 12 + speed), 0.0001));
    return {
      steer: this.followRoad(clamp(c.lateral, -4, 4) * 0.8),
      gas: speed < safe, brake: speed > safe + 6, boost: false,
    };
  }

  movePlayer(raw, dt) {
    const car = this.player, track = this.track;
    const input = { ...raw };
    if (this.difficulty === 'kids' && this.phase === 'racing') {
      const limit = HALF_WIDTH - 1.6;
      input.gas = true;
      input.brake = false;
      // Steering outward fades at the edge, so the car can't leave the road.
      if (input.steer * car.lateral > 0) input.steer *= clamp((limit - Math.abs(car.lateral)) / 2, 0, 1);
      input.steer = clamp(input.steer * 0.55 + this.followRoad(clamp(car.lateral, -limit, limit)), -1, 1);
    }
    car.steer += (input.steer - car.steer) * Math.min(1, dt * 9);

    this.offRoad = Math.abs(car.lateral) > HALF_WIDTH + 0.5;
    let top = this.rules.topSpeed * (this.offRoad ? 0.5 : 1);
    this.padTimer = Math.max(0, this.padTimer - dt);
    const usingMeter = input.boost && this.boost > 0;
    if (usingMeter) this.boost = Math.max(0, this.boost - dt * 0.45);
    this.isBoosting = this.padTimer > 0 || usingMeter;
    if (this.isBoosting) top *= 1.32;

    let forward = speedOf(car);
    // Brake while turning to drift: a tighter turn, less grip, and it fills the boost meter.
    this.isDrifting = input.brake && forward > 16 && Math.abs(car.steer) > 0.35;
    let yaw = car.steer * mix(2.1, 1.15, clamp(forward / 50, 0, 1)) * clamp(forward / 7, -1, 1);
    if (this.isDrifting) { yaw *= 1.45; this.boost = Math.min(1, this.boost + dt * 0.22); }
    car.heading = wrapAngle(car.heading - yaw * dt);

    const fx = Math.sin(car.heading), fz = Math.cos(car.heading); // right is (-fz, fx)
    forward = car.vx * fx + car.vz * fz;
    let side = -car.vx * fz + car.vz * fx;
    const before = Math.hypot(car.vx, car.vz);
    side *= Math.exp(-(this.isDrifting ? 2.2 : 7) * dt);
    // Give back most of the speed that sliding takes away, so turns feel smooth.
    if (forward > 0) forward += (before - Math.hypot(forward, side)) * 0.7;

    if (input.gas || this.isBoosting) {
      const push = this.isBoosting ? 34 : 17;
      if (forward < top) forward += (push * (1 - (Math.max(forward, 0) / top) ** 2) + 0.5) * dt;
    } else {
      forward -= forward * 0.35 * dt;
    }
    if (input.brake) {
      if (this.isDrifting) forward -= 5 * dt;
      else if (forward > 0.5) forward -= 34 * dt;
      else forward = Math.max(forward - 9 * dt, -8);
    }
    if (forward > top) forward -= (forward - top) * (this.offRoad ? 2.6 : 1.4) * dt;

    car.vx = fx * forward - fz * side;
    car.vz = fz * forward + fx * side;
    car.x += car.vx * dt;
    car.z += car.vz * dt;

    const at = track.project(car.x, car.z, car.s);
    car.progress += track.delta(at.s, car.s);
    car.s = at.s;
    car.lateral = at.lateral;

    const edge = WALL - 1.2;
    if (Math.abs(car.lateral) > edge) {
      const road = track.sample(car.s), sign = Math.sign(car.lateral);
      const ox = -Math.cos(road.heading) * sign, oz = Math.sin(road.heading) * sign;
      const hit = car.vx * ox + car.vz * oz, over = Math.abs(car.lateral) - edge;
      car.x -= ox * over;
      car.z -= oz * over;
      car.lateral = sign * edge;
      if (hit > 0) {
        const keep = Math.max(0.6, 1 - hit * 0.03);
        car.vx = (car.vx - ox * hit * 1.25) * keep;
        car.vz = (car.vz - oz * hit * 1.25) * keep;
        // Turn the nose along the wall if the car was going roughly the right way.
        const along = wrapAngle(road.heading - car.heading);
        if (Math.abs(along) < Math.PI / 2) car.heading += along * 0.25;
        if (hit > 5 && this.bumpCooldown === 0) { this.events.push({ type: 'wall' }); this.bumpCooldown = 0.4; }
      }
    }
  }

  // --- Rivals ---

  moveRival(i, dt) {
    const car = this.cars[i], { track, rules } = this;
    let speed = speedOf(car);
    const gap = car.progress - this.player.progress;
    const band = this.phase === 'finished' ? 0.95 : 1 - clamp(gap / 260, -0.14, 0.24) * rules.rubberBand;
    const bend = track.maxCurvature(car.s, 8 + speed * 0.6);
    let target = Math.min(rules.topSpeed * car.skill * band, Math.sqrt(rules.grip / Math.max(bend, 0.0001)));

    // Wander between lanes, and pull out to pass anyone who is right ahead.
    let lane = 4.2 * Math.sin(car.progress / 85 + i * 1.9);
    for (const other of this.cars) {
      const ahead = other.progress - car.progress;
      if (other !== car && ahead > 0 && ahead < 16 && Math.abs(other.lateral - car.lateral) < 2.8) {
        lane = other.lateral > 0 ? other.lateral - 4 : other.lateral + 4;
        if (ahead < 6) target = Math.min(target, Math.max(speedOf(other), 5));
      }
    }
    const move = clamp((clamp(lane, -6, 6) - car.lateral) * 0.9, -4, 4) * clamp(speed / 15, 0, 1);
    car.lateral += move * dt;
    speed += clamp((target - speed) * 2, -24, 14.5) * dt;
    // The inside of a bend is shorter than the center line.
    const advance = speed * dt / Math.max(0.5, 1 + track.sample(car.s).curvature * car.lateral);
    car.progress += advance;
    car.s = track.wrap(car.s + advance);
    const p = track.point(car.s, car.lateral), road = track.sample(car.s);
    car.x = p.x;
    car.z = p.z;
    car.heading = road.heading - Math.atan2(move, Math.max(speed, 4)) * 0.9;
    car.steer = clamp(-road.curvature * 30, -1, 1);
    car.vx = Math.sin(car.heading) * speed;
    car.vz = Math.cos(car.heading) * speed;
  }

  collide() {
    const cars = this.cars;
    for (let i = 0; i < cars.length; i++) {
      for (let j = i + 1; j < cars.length; j++) {
        const along = this.track.delta(cars[i].s, cars[j].s), across = cars[i].lateral - cars[j].lateral;
        if (Math.abs(along) >= 4.3 || Math.abs(across) >= 2.1) continue;
        if (2.1 - Math.abs(across) < 4.3 - Math.abs(along)) {
          const push = (2.1 - Math.abs(across)) / 2 * (across >= 0 ? 1 : -1);
          this.shift(cars[i], push);
          this.shift(cars[j], -push);
          continue;
        }
        // Nose to tail: the car behind slows, and the one ahead gets a nudge.
        const back = along < 0 ? cars[i] : cars[j], front = along < 0 ? cars[j] : cars[i];
        const closing = speedOf(back) - speedOf(front);
        if (closing > 0) {
          back.vx -= Math.sin(back.heading) * closing * 0.75;
          back.vz -= Math.cos(back.heading) * closing * 0.75;
          front.vx += Math.sin(front.heading) * closing * 0.35;
          front.vz += Math.cos(front.heading) * closing * 0.35;
        }
        if (i === 0 && closing > 4 && this.bumpCooldown === 0) {
          this.events.push({ type: 'bump' });
          this.bumpCooldown = 0.5;
        }
      }
    }
  }

  shift(car, sideways) {
    car.lateral += sideways;
    if (car !== this.player) return;
    const h = this.track.sample(car.s).heading;
    car.x -= Math.cos(h) * sideways;
    car.z += Math.sin(h) * sideways;
  }

  // --- Pickups and laps ---

  collect() {
    const car = this.player, near = (p, ds, dl) => this.clock >= p.hiddenUntil
      && Math.abs(this.track.delta(p.s, car.s)) < ds && Math.abs(p.lateral - car.lateral) < dl;
    for (const star of this.stars) {
      if (!near(star, 2.6, 2.3)) continue;
      star.hiddenUntil = this.clock + 12;
      this.starCount++;
      this.boost = Math.min(1, this.boost + 0.09);
      this.events.push({ type: 'star' });
    }
    for (const pad of this.pads) {
      if (!near(pad, 3, 2.6)) continue;
      pad.hiddenUntil = this.clock + 1.5;
      this.padTimer = 1.3;
      this.events.push({ type: 'pad' });
    }
  }

  updateLaps() {
    const done = Math.floor(this.player.progress / this.track.length);
    if (done <= this.lapsDone) return;
    this.lapsDone = done;
    const lap = this.time - this.lapStart;
    this.lapStart = this.time;
    this.bestLap = this.bestLap === null ? lap : Math.min(this.bestLap, lap);
    if (done >= LAPS) {
      this.finalPlace = this.place;
      this.phase = 'finished';
      this.events.push({ type: 'finish', place: this.finalPlace });
    } else {
      this.events.push({ type: 'lap', lap: done + 1 });
    }
  }
}
