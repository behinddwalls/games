// Ground-plane math and the race circuits. No graphics here, so it can be tested alone.
// Heading 0 faces +z. The driver's right is -x, so turning right lowers the heading.

export const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);
export const mix = (a, b, t) => a + (b - a) * t;
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const HALF_WIDTH = 8;
export const WALL = 13; // distance from the center line to the barriers

// The first point is the start line. Cars drive through the points in order.
export const TRACKS = {
  meadow: {
    title: 'Sunny Meadow', emoji: '🌳',
    points: [[0, 0], [0, 130], [-50, 210], [-140, 220], [-200, 150], [-170, 60], [-210, -30],
      [-200, -140], [-120, -210], [-40, -200], [0, -120]],
  },
  desert: {
    title: 'Desert Dash', emoji: '🌵',
    points: [[0, 0], [10, 110], [70, 185], [170, 190], [230, 120], [190, 40], [115, -10],
      [130, -85], [220, -130], [215, -230], [110, -275], [20, -230], [0, -120]],
  },
  snow: {
    title: 'Snowy Peaks', emoji: '⛄️',
    points: [[0, 0], [0, 120], [-60, 190], [-150, 175], [-180, 90], [-120, 25], [-130, -55],
      [-215, -80], [-300, -30], [-375, -90], [-350, -200], [-240, -240], [-120, -235],
      [-30, -200], [0, -110]],
  },
};

/** A closed circuit sampled at even spacing from a Catmull-Rom spline. */
export class Track {
  constructor(id) {
    this.id = id;
    const p = TRACKS[id].points;
    const n = p.length;
    const dense = [];
    const spline = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t
      + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let i = 0; i < n; i++) {
      const a = p[(i + n - 1) % n], b = p[i], c = p[(i + 1) % n], d = p[(i + 2) % n];
      for (let k = 0; k < 60; k++) {
        dense.push({ x: spline(a[0], b[0], c[0], d[0], k / 60), z: spline(a[1], b[1], c[1], d[1], k / 60) });
      }
    }
    const along = [0];
    dense.forEach((q, i) => {
      const r = dense[(i + 1) % dense.length];
      along.push(along[i] + Math.hypot(r.x - q.x, r.z - q.z));
    });
    this.length = along[dense.length];
    const count = Math.floor(this.length / 2);
    this.spacing = this.length / count;

    const points = [];
    for (let i = 0, j = 0; i < count; i++) {
      const s = i * this.spacing;
      while (along[j + 1] < s) j++;
      const t = (s - along[j]) / Math.max(along[j + 1] - along[j], 1e-6);
      const a = dense[j], b = dense[(j + 1) % dense.length];
      points.push({ x: mix(a.x, b.x, t), z: mix(a.z, b.z, t) });
    }
    const heading = points.map((_, i) => {
      const a = points[(i + count - 1) % count], b = points[(i + 1) % count];
      return Math.atan2(b.x - a.x, b.z - a.z);
    });
    this.samples = points.map((q, i) => ({
      x: q.x, z: q.z, heading: heading[i],
      curvature: wrapAngle(heading[(i + 2) % count] - heading[(i + count - 2) % count]) / (4 * this.spacing),
    }));
  }

  wrap(s) { const r = s % this.length; return r < 0 ? r + this.length : r; }

  /** Shortest signed distance along the track from b to a. */
  delta(a, b) { const d = this.wrap(a - b); return d > this.length / 2 ? d - this.length : d; }

  sample(s) {
    const f = this.wrap(s) / this.spacing;
    const i = Math.floor(f) % this.samples.length, t = f - Math.floor(f);
    const a = this.samples[i], b = this.samples[(i + 1) % this.samples.length];
    return {
      x: mix(a.x, b.x, t), z: mix(a.z, b.z, t),
      heading: a.heading + wrapAngle(b.heading - a.heading) * t,
      curvature: mix(a.curvature, b.curvature, t),
    };
  }

  point(s, lateral) {
    const c = this.sample(s);
    return { x: c.x - Math.cos(c.heading) * lateral, z: c.z + Math.sin(c.heading) * lateral };
  }

  /** Nearest track position, looking only near `hint` so a car can't jump to another stretch. */
  project(x, z, hint) {
    const n = this.samples.length;
    const center = Math.round(this.wrap(hint) / this.spacing);
    let best = 0, nearest = Infinity;
    for (let k = -12; k <= 12; k++) {
      const i = (((center + k) % n) + n) % n, q = this.samples[i];
      const d = (q.x - x) ** 2 + (q.z - z) ** 2;
      if (d < nearest) { nearest = d; best = i; }
    }
    const c = this.samples[best];
    const s = this.wrap(best * this.spacing + (x - c.x) * Math.sin(c.heading) + (z - c.z) * Math.cos(c.heading));
    const e = this.sample(s);
    return { s, lateral: -(x - e.x) * Math.cos(e.heading) + (z - e.z) * Math.sin(e.heading) };
  }

  /** Tightest bend within the next `distance` meters. */
  maxCurvature(s, distance) {
    let worst = 0;
    for (let d = 0; d <= distance; d += 6) worst = Math.max(worst, Math.abs(this.sample(s + d).curvature));
    return worst;
  }

  distanceToCenterLine(x, z) {
    let best = Infinity;
    for (const q of this.samples) best = Math.min(best, (q.x - x) ** 2 + (q.z - z) ** 2);
    return Math.sqrt(best);
  }
}
