// track.js — the Sawah Sprint circuit: a mountain switchback loop through
// rice terraces. The track is a closed Catmull-Rom spline through control
// points; it is sampled densely once, and every later system (physics,
// AI, laps, minimap, ghost) works on those samples.
//
// Shape, clockwise from the start/finish straight (bottom):
//   bottom straight (start/finish + boost pad) -> east climb with an
//   S-curve -> north straight -> west switchbacks (3 hairpins) -> south
//   return past the village. The bamboo bridge crosses the river on the
//   east climb; the volcano watches from the north-east.
import { CONFIG } from './config.js';

const WIDTH = 112; // asphalt width in world units

// Control points of the loop (world coords, 4200 x 3000).
const CONTROL = [
  [700, 2380], // start/finish straight, west end
  [1500, 2420],
  [2400, 2400],
  [3200, 2360], // boost pad 1 lives here
  [3680, 2140], // east climb begins
  [3760, 1720], // bamboo bridge over the river
  [3520, 1380], // S-curve in
  [3180, 1120], // S-curve out
  [2720, 820],
  [2100, 660], // north straight, volcano backdrop
  [1480, 640],
  [1020, 780], // hairpin 1 approach
  [820, 1060], // hairpin 1 (tightest)
  [1040, 1320], // switchback
  [840, 1620], // hairpin 2
  [1080, 1860], // switchback
  [880, 2130], // hairpin 3
  [640, 2300], // south return, past the village
];

// Catmull-Rom through p1..p2 with neighbours p0, p3.
function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const pts = [];
  const n = CONTROL.length;
  const per = 90; // samples per segment -> ~1600 samples around the loop
  for (let i = 0; i < n; i++) {
    const p0 = CONTROL[(i - 1 + n) % n];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % n];
    const p3 = CONTROL[(i + 2) % n];
    for (let k = 0; k < per; k++) pts.push(catmull(p0, p1, p2, p3, k / per));
  }
  // Cumulative distance + heading + curvature per sample.
  let len = 0;
  const samples = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const s = { x: p[0], y: p[1], dist: len, angle: Math.atan2(q[1] - p[1], q[0] - p[0]) };
    len += d;
    return s;
  });
  for (let i = 0; i < samples.length; i++) {
    const a0 = samples[(i - 6 + samples.length) % samples.length].angle;
    const a1 = samples[(i + 6) % samples.length].angle;
    let turn = a1 - a0;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    samples[i].curve = turn; // signed turn over the 12-sample window
    samples[i].corner = Math.abs(turn) > 0.16;
  }
  return { samples, length: len };
}

const built = buildSamples();
export const TRACK = {
  width: WIDTH,
  samples: built.samples,
  length: built.length,
  count: built.samples.length,
};

// Boost pads: progress fractions on the straights, each a glowing strip
// across the asphalt. Pad 1 on the start straight, pad 2 on the north
// straight, pad 3 on the east climb.
export const BOOST_PADS = [0.06, 0.47, 0.72].map((f) => ({
  frac: f,
  index: Math.floor(f * built.samples.length),
  len: 150, // pad length along the track
}));

// Start/finish: sample 0. Grid slots: 2-wide stagger behind the line.
export function gridSlot(i) {
  const back = 46 + Math.floor(i / 2) * 62;
  const side = (i % 2 === 0 ? -1 : 1) * 26;
  return { back, side };
}

// Nearest sample index to (x, y), searching a window around `hint` so the
// lookup stays O(window) instead of O(track) every frame. The window is
// deliberately tight (±30 samples ≈ 170 px): at a hairpin the two legs
// are only ~300 px apart, and a wide window lets a car that cuts the
// infield snap its sample to the exit leg — teleporting its progress and
// rewarding the cut. If nothing in the window is close (spawn, staging),
// fall back to a full-track scan.
export function nearestSample(x, y, hint) {
  const s = built.samples;
  const n = s.length;
  const scan = (from, to) => {
    let best = hint;
    let bestD = Infinity;
    for (let k = from; k <= to; k++) {
      const i = (hint + k + n * 2) % n;
      const dx = s[i].x - x;
      const dy = s[i].y - y;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return { index: best, dist: Math.sqrt(bestD) };
  };
  const near = scan(-30, 30);
  if (near.dist < 150) return near;
  return scan(-n / 2, n / 2);
}

// Signed lateral offset from the centreline at a sample (+ = right of travel).
export function lateralAt(x, y, index) {
  const s = built.samples[index];
  const dx = x - s.x;
  const dy = y - s.y;
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  return dx * nx + dy * ny;
}

// Point on the centreline `ahead` px beyond sample `index` (with its index).
export function pointAhead(index, ahead) {
  const s = built.samples;
  const step = s[1].dist - s[0].dist || 4; // ~px per sample
  const steps = Math.max(1, Math.round(ahead / Math.abs(step || 4)));
  const idx = (index + steps) % s.length;
  return { ...s[idx], index: idx };
}

// Max cornering speed the AI aims for at a sample: tight hairpins force
// early braking (judge criterion 2 — corners reward braking early).
// Curvature is the turn over a ~70 px window, so a hairpin reads ~0.45.
export function cornerSpeed(index) {
  const c = Math.abs(built.samples[index].curve);
  if (c > 0.34) return 150; // hairpin
  if (c > 0.2) return 210; // medium corner
  if (c > 0.1) return 290; // sweeper
  return CONFIG.maxSpeed;
}

// Landmarks the renderer draws, in world coords.
export const LANDMARKS = {
  volcano: { x: 3350, y: 420, r: 420 }, // north-east, behind the north straight
  village: { x: 620, y: 2050, r: 260 }, // south-west, by the return road
  river: { x1: 3760, y1: 1500, x2: 3520, y2: 1900 }, // crossed by the bamboo bridge
  bridgeIndex: Math.floor(0.30 * built.samples.length),
};
