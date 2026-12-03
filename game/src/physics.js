// physics.js — arcade car physics for one car. A car has a position, a
// heading and a forward speed; steering yaws the heading, grip pulls the
// velocity back toward the heading, and drifting (handbrake) trades grip
// for yaw so hairpins can be taken sideways with tyre smoke.
//
// The track knows the car: every step asks the centreline how far off the
// asphalt the car is, and grass/mud drags it down (off-track slowdown).
import { CONFIG, HANDLING } from './config.js';
import { TRACK, BOOST_PADS, nearestSample, lateralAt } from './track.js';

export function makeCar(def, index) {
  return {
    def,
    index, // grid / field index
    x: 0,
    y: 0,
    angle: 0,
    speed: 0, // signed forward speed, px/s
    steer: 0, // smoothed steering input -1..1
    sample: 0, // nearest centreline sample
    offTrack: false,
    lateral: 0,
    lap: 1,
    progress: 0, // distance along the track this lap
    totalProgress: 0, // laps completed * length + progress
    finished: false,
    finishTime: 0,
    lapStart: 0,
    lastLap: 0,
    bestLap: 0,
    boost: 0, // seconds of boost left
    onPad: false,
    drafting: false,
    drifting: false,
    rain: false,
    gapAhead: 0,
    gapBehind: 0,
    ai: null, // filled by rivals.js for AI cars
    ghost: false,
  };
}

// Place a car on the grid behind the start line.
export function placeOnGrid(car, slot) {
  const s0 = TRACK.samples[0];
  const back = slot.back;
  const bx = s0.x - Math.cos(s0.angle) * back;
  const by = s0.y - Math.sin(s0.angle) * back;
  const nx = -Math.sin(s0.angle);
  const ny = Math.cos(s0.angle);
  car.x = bx + nx * slot.side;
  car.y = by + ny * slot.side;
  car.angle = s0.angle;
  car.speed = 0;
  car.sample = 0;
  car.lap = 1;
  car.progress = -back;
  car.totalProgress = -back;
}

// One physics step. `input` is {throttle 0..1, brake 0..1, steer -1..1,
// handbrake bool}; `env` is {gripMul, boostPad bool, draft bool}.
// The car's handling profile (engine/brake/top speed/grip) comes from
// its own definition, so cars genuinely drive differently.
export function stepCar(car, input, env, dt) {
  const c = CONFIG;
  const h = HANDLING[car.def.handling] ?? HANDLING.balanced;
  const gripMul = (env.gripMul ?? 1) * (car.rain ? c.rainGrip : 1);

  // Steering smooths toward the input; faster cars turn less.
  const speedAbs = Math.abs(car.speed);
  const steerAuthority = Math.min(1, speedAbs / 120);
  const target = input.steer * steerAuthority;
  car.steer += (target - car.steer) * Math.min(1, 10 * dt);

  // Yaw: base steer + extra while handbraking (drift).
  const steerSpeed = c.steerRate * (1 - Math.min(0.55, speedAbs / 900));
  const drift = input.handbrake && speedAbs > 90;
  car.drifting = drift;
  const yaw = car.steer * steerSpeed * (drift ? c.handbrakeTurn : 1) * (car.speed < 0 ? -1 : 1);
  car.angle += yaw * dt;

  // Longitudinal: throttle, brake, boost, drag — all from the car's own
  // handling profile, so a powerful car out-drags a nimble one on the
  // straight and the nimble one brakes later into the hairpin.
  let accel = 0;
  if (input.throttle > 0) accel += h.engine * input.throttle;
  if (input.brake > 0) {
    accel -= car.speed > 20 ? h.brake * input.brake : -c.reverseAccel * input.brake;
  }
  if (env.draft) accel += c.draftAccel;
  if (car.boost > 0) {
    accel += c.boostAccel;
    car.boost = Math.max(0, car.boost - dt);
  }
  car.speed += accel * dt;

  // Drag + off-track penalty.
  const drag = c.drag + (car.offTrack ? c.offTrackDrag : 0);
  car.speed -= car.speed * drag * dt * 0.4;
  const cap = car.boost > 0 ? c.boostMax : car.offTrack ? c.offTrackMax : h.maxSpeed;
  if (car.speed > cap) car.speed = Math.max(cap, car.speed - 600 * dt);
  if (car.speed < -c.maxReverse) car.speed = -c.maxReverse;
  if (Math.abs(car.speed) < 4 && input.throttle === 0 && input.brake === 0) car.speed = 0;

  // Velocity follows the heading with grip; drifting lets the tail slide.
  const grip = (drift ? c.driftGrip : h.grip) * gripMul;
  const vx = Math.cos(car.angle) * car.speed;
  const vy = Math.sin(car.angle) * car.speed;
  // Keep a velocity vector on the car so slides persist across frames.
  car.vx = (car.vx ?? vx) + (vx - (car.vx ?? vx)) * Math.min(1, grip * dt);
  car.vy = (car.vy ?? vy) + (vy - (car.vy ?? vy)) * Math.min(1, grip * dt);
  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Where is the car relative to the asphalt? (Progress along the track is
  // owned by race.js — it accumulates sample deltas so the line crossing
  // reads continuously instead of jumping at the wrap.)
  const near = nearestSample(car.x, car.y, car.sample);
  car.sample = near.index;
  car.lateral = lateralAt(car.x, car.y, near.index);
  car.offTrack = Math.abs(car.lateral) > TRACK.width / 2 + 6;
}

// True when the car's centre is over a boost pad strip.
export function overBoostPad(car) {
  for (const pad of BOOST_PADS) {
    const s = TRACK.samples[pad.index];
    const dx = car.x - s.x;
    const dy = car.y - s.y;
    const along = dx * Math.cos(s.angle) + dy * Math.sin(s.angle);
    const lat = Math.abs(dx * -Math.sin(s.angle) + dy * Math.cos(s.angle));
    if (Math.abs(along) < pad.len / 2 && lat < TRACK.width / 2) return true;
  }
  return false;
}
