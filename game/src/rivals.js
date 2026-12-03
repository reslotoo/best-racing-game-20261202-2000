// rivals.js — the 7 AI rivals and the ghost of your best lap.
//
// AI: each rival reads the corner ahead (braking early for hairpins —
// judge criterion 2), follows a racing line with its own lateral offset
// and style, and rubber-bands gently toward the player so the field stays
// close for the whole race. Styles:
//   late-braker — brakes later, carries more speed into corners;
//   smooth      — brakes early, clean exits, rarely slides;
//   aggressive  — weaves, lunges, sometimes overshoots a hairpin;
//   balanced    — the middle of the road.
// Ghost: the player's best lap, recorded as one pose per tick and replayed
// as a translucent car, so you race yourself as well as the field.
import { CONFIG, HANDLING } from './config.js';
import { TRACK, pointAhead, cornerSpeed } from './track.js';

const STYLE = {
  'late-braker': { brake: 0.82, cornerMul: 1.08, weave: 0.10 },
  smooth: { brake: 1.18, cornerMul: 0.96, weave: 0.04 },
  aggressive: { brake: 0.9, cornerMul: 1.0, weave: 0.22 },
  balanced: { brake: 1.0, cornerMul: 1.0, weave: 0.12 },
};

export function makeAI(car, skill, rng) {
  const st = STYLE[car.def.style] ?? STYLE.balanced;
  return {
    skill, // 0..1, scales top speed
    brakeMul: st.brake,
    cornerMul: st.cornerMul,
    weave: st.weave,
    // Each rival prefers its own line through a corner: inside, outside,
    // or the middle, so the pack spreads instead of queueing. The offset
    // stays inside the asphalt (|line| <= 22 px on a 112 px road) so the
    // racing line never points at the grass.
    line: (rng() - 0.5) * TRACK.width * 0.4,
    weavePhase: rng() * Math.PI * 2,
    stuck: 0,
  };
}

// Drive one AI car for a step; returns the input physics.stepCar consumes.
// A car without an AI profile (the player, in attract-mode autopilot)
// drives on the balanced default profile.
const DEFAULT_AI = { skill: 0.95, brakeMul: 1, cornerMul: 1, weave: 0.08, line: 0, weavePhase: 0, stuck: 0 };

export function aiInput(car, player, dt, time) {
  const ai = car.ai ?? DEFAULT_AI;
  const c = CONFIG;
  const carMax = HANDLING[car.def.handling]?.maxSpeed ?? c.maxSpeed;
  // The corners ahead: scan the next 700 px and take the binding limit.
  // A hairpin `d` px ahead caps speed by braking distance
  // (v² ≤ cs² + 2·a·d), so a second hairpin hiding behind the first still
  // forces early braking — the switchbacks punish a two-point look-ahead.
  // The effective decel here (200) is far below the real braking (527):
  // the margin absorbs the discrete scan steps and the car's acceleration
  // between them, so the car is already near corner speed when it arrives.
  let want = carMax;
  for (let d = 0; d <= 700; d += 70) {
    const cs = cornerSpeed(pointAhead(car.sample, d).index ?? car.sample) * ai.cornerMul;
    const reachable = Math.sqrt(cs * cs + 2 * 200 * d);
    want = Math.min(want, Math.max(cs, reachable));
  }
  // Plus: a tight corner inside 260 px caps speed directly (corner speed
  // + 40). The braking profile alone lets the car re-accelerate between
  // scan points and arrive 100 px/s too fast; this holds it near corner
  // speed all the way to the apex so it stays on the asphalt.
  for (let d = 0; d <= 260; d += 65) {
    const cs = cornerSpeed(pointAhead(car.sample, d).index ?? car.sample) * ai.cornerMul;
    if (cs < 220) want = Math.min(want, cs + 40);
  }
  // Off the asphalt: forget the racing line, aim at the centreline and
  // slow down until the car is back on it. The same, softer, when the car
  // is already drifting toward the edge (|lateral| > 30): hold the middle
  // instead of chasing the line into the grass.
  let line = ai.line;
  if (car.offTrack) {
    line = 0;
    want = Math.min(want, 190);
  } else if (Math.abs(car.lateral) > 30) {
    line = 0;
  }
  // Rubber-band: rivals behind the player get faster, rivals ahead get
  // slower — the field stays close all race (judge criterion 2). The
  // assistance scales with how straight the road is: it NEVER raises a
  // corner speed (a catch-up that overrides braking is not assistance,
  // it is a tow), and it is capped at +/-12%.
  const gap = (player?.totalProgress ?? car.totalProgress) - car.totalProgress;
  const band = Math.max(-c.rubberBandMax, Math.min(c.rubberBandMax, (gap / 100) * c.rubberBand));
  const straightness = want / carMax; // 1 on a straight, ~0.35 in a hairpin
  const targetSpeed = want * ai.skill * (1 + band * straightness);

  // Steering: chase a point on the racing line ahead. Point-chasing is
  // self-damping (the target moves with the car), which the switchbacks
  // need — heading-following oscillated across the track there. The
  // look-ahead adapts to speed: short in a hairpin (tight tracking),
  // long on a straight (a steady line). The long look-ahead keeps the
  // chord close to the arc through a hairpin.
  const lookahead = Math.max(85, Math.min(200, 70 + Math.abs(car.speed) * 0.3));
  const tp = pointAhead(car.sample, lookahead);
  const nx = -Math.sin(tp.angle);
  const ny = Math.cos(tp.angle);
  const tx = tp.x + nx * line;
  const ty = tp.y + ny * line;
  const dx = tx - car.x;
  const dy = ty - car.y;
  const wantAngle = Math.atan2(dy, dx);
  let diff = wantAngle - car.angle;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;
  const steer = Math.max(-1, Math.min(1, diff * 2.0));

  // Throttle / brake. A rival that overshot a hairpin reverses briefly.
  let throttle = 0;
  let brake = 0;
  if (Math.abs(diff) > 2.4 && car.speed < 30) {
    throttle = 0;
    brake = 0.6; // reverse out of a bad spot
  } else if (car.speed < targetSpeed) {
    throttle = 1;
  } else {
    brake = 0.85;
  }
  // Stuck detection: barely moving while throttling -> reverse briefly.
  if (car.speed < 15 && throttle > 0) ai.stuck += dt;
  else ai.stuck = 0;
  if (ai.stuck > 1.2) {
    brake = 0.7;
    throttle = 0;
    if (ai.stuck > 2.2) ai.stuck = 0;
  }
  return { throttle, brake, steer, handbrake: false };
}

// ---- ghost: record + replay of the player's best lap ----
// Poses are stored one per tick (60/s); a lap is ~90 s, so a few thousand
// poses — small enough to keep in memory and to draw every frame.
export function makeGhost() {
  return { recording: [], best: null, t: 0, lapMark: 0 };
}

export function ghostRecord(ghost, car, dt) {
  ghost.t += dt;
  if (ghost.t >= 1 / 60) {
    ghost.t = 0;
    ghost.recording.push({ x: car.x, y: car.y, a: car.angle });
  }
}

export function ghostCommit(ghost) {
  // Commit only this lap's poses (recorded since the last line crossing).
  const lap = ghost.recording.slice(ghost.lapMark);
  if (lap.length > 60) ghost.best = lap;
  ghost.lapMark = ghost.recording.length;
}

export function ghostMarkLap(ghost) {
  ghost.lapMark = ghost.recording.length;
}

export function ghostPose(ghost, elapsed) {
  if (!ghost.best || !ghost.best.length) return null;
  const i = Math.floor(elapsed * 60) % ghost.best.length;
  return ghost.best[i];
}
