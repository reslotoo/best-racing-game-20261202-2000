// race.js — the race itself: countdown, laps, live positions, timing and
// the results screen. One Race owns the cars, the weather and the ghost;
// the renderer only draws what the race reports.
//
// Flow: countdown (3-2-1-GO) -> racing -> finished (all cars in or the
// player finished + 20 s) -> results. The player car runs on autopilot
// (attract mode) until the first real input, so the game boots straight
// into a live race — the first frame is already gameplay.
import { CONFIG, CARS } from './config.js';
import { TRACK, gridSlot } from './track.js';
import { makeCar, placeOnGrid, stepCar, overBoostPad } from './physics.js';
import { makeAI, aiInput, makeGhost, ghostRecord, ghostCommit, ghostMarkLap } from './rivals.js';
import { makeWeather, stepWeather, inRain } from './weather.js';
import { mulberry32 } from './random.js';

export const PHASE = { COUNTDOWN: 'countdown', RACING: 'racing', RESULTS: 'results' };

export function makeRace(seed = 20261202) {
  const rng = mulberry32(seed);
  const race = {
    phase: PHASE.COUNTDOWN,
    time: 0, // race clock (starts at GO)
    countT: 0, // countdown clock
    cars: [],
    weather: makeWeather(seed),
    ghost: makeGhost(),
    lapTimes: [],
    results: null,
    resultsT: 0,
    autopilot: true, // until the first real input
    playerFinished: false,
    message: '',
    messageT: 0,
  };
  CARS.forEach((def, i) => {
    const car = makeCar(def, i);
    placeOnGrid(car, gridSlot(i));
    if (!def.player) car.ai = makeAI(car, CONFIG.aiBaseSkill[i - 1] ?? 0.85, rng);
    race.cars.push(car);
  });
  return race;
}

export function playerCar(race) {
  return race.cars.find((c) => c.def.player);
}

// Live standings: finished cars first (by finish time), then the rest by
// total progress. Also fills each car's gap to the car ahead / behind in
// seconds (progress / speed).
export function standings(race) {
  const order = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });
  order.forEach((car, i) => {
    car.position = i + 1;
    const ahead = order[i - 1];
    const behind = order[i + 1];
    car.gapAhead = ahead ? (ahead.totalProgress - car.totalProgress) / Math.max(60, ahead.speed) : 0;
    car.gapBehind = behind ? (car.totalProgress - behind.totalProgress) / Math.max(60, car.speed) : 0;
  });
  return order;
}

function fmtTime(t) {
  if (!t || !isFinite(t)) return '--:--.---';
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
export { fmtTime };

// Progress along the track is continuous: each step adds the wrapped
// sample delta, so the start/finish crossing never jumps. A lap completes
// when progress crosses a multiple of the track length — a car that cuts
// the infield gains nothing, because its samples barely advance.
// Anti-cheat bound: one step can advance the sample by at most 2
// (a car moves ~0.6 samples per 1/120 s tick). A shortcut that teleports
// the nearest sample across the infield is clamped, so cutting a hairpin
// stalls progress instead of banking it.
function advanceProgress(car, prevSample) {
  let ds = car.sample - prevSample;
  if (ds > TRACK.count / 2) ds -= TRACK.count;
  if (ds < -TRACK.count / 2) ds += TRACK.count;
  ds = Math.max(-2, Math.min(2, ds));
  car.progress += ds * (TRACK.length / TRACK.count);
  car.totalProgress = car.progress;
}

// Called when progress crosses into a new lap. Returns true when the race
// is over for this car (it crossed the line after its final lap).
function onLapCross(car, race) {
  const lapTime = race.time - car.lapStart;
  car.lastLap = lapTime;
  if (!car.bestLap || lapTime < car.bestLap) {
    car.bestLap = lapTime;
    if (car.def.player) {
      ghostCommit(race.ghost);
      race.message = 'BEST LAP!';
      race.messageT = 2.2;
    }
  }
  car.lapStart = race.time;
  if (car.def.player) {
    race.lapTimes.push(lapTime);
    ghostMarkLap(race.ghost);
  }
  if (car.lap > CONFIG.laps) {
    car.finished = true;
    car.finishTime = race.time;
    if (car.def.player) {
      race.playerFinished = true;
      race.message = 'FINISH!';
      race.messageT = 2.5;
    }
    return true;
  }
  return false;
}

export function stepRace(race, input, dt) {
  if (race.phase === PHASE.RESULTS) {
    race.resultsT += dt;
    return;
  }
  if (race.phase === PHASE.COUNTDOWN) {
    race.countT += dt;
    if (race.countT >= CONFIG.countdownMs / 1000) {
      race.phase = PHASE.RACING;
      race.time = 0;
      for (const car of race.cars) car.lapStart = 0;
    } else {
      return; // cars hold on the grid during the lights
    }
  }
  race.time += dt;
  stepWeather(race.weather, dt);
  const player = playerCar(race);

  for (const car of race.cars) {
    const prevSample = car.sample;
    car.rain = inRain(race.weather, car.x, car.y);
    const pad = overBoostPad(car);
    if (pad && !car.onPad && car.boost <= 0) {
      car.boost = CONFIG.boostTime;
      if (car.def.player) {
        race.message = 'BOOST!';
        race.messageT = 1.2;
      }
    }
    car.onPad = pad;
    // Slipstream: a car right behind a rival, in its wake, gains speed.
    car.drafting = false;
    for (const other of race.cars) {
      if (other === car) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const d = Math.hypot(dx, dy);
      if (d < CONFIG.draftRange && d > 10) {
        const behind = (dx * Math.cos(other.angle) + dy * Math.sin(other.angle)) / d;
        if (behind > CONFIG.draftCone) {
          car.drafting = true;
          break;
        }
      }
    }
    let inp;
    if (car.def.player) {
      inp = race.autopilot ? aiInput(car, car, dt, race.time) : input;
      // The ghost records the player's racing line while racing.
      if (!race.autopilot && !car.finished) ghostRecord(race.ghost, car, dt);
    } else {
      inp = aiInput(car, player, dt, race.time);
    }
    stepCar(car, inp, { gripMul: 1, draft: car.drafting }, dt);
    // Lap bookkeeping on continuous progress.
    if (!car.finished) {
      advanceProgress(car, prevSample);
      const lapNow = car.progress >= 0 ? Math.floor(car.progress / TRACK.length) + 1 : 1;
      if (lapNow > car.lap) {
        car.lap = lapNow;
        onLapCross(car, race);
      }
    }
  }
  standings(race);
  if (race.messageT > 0) race.messageT -= dt;

  // Results: once the player finishes, let the field settle, then show.
  if (race.playerFinished && race.phase === PHASE.RACING) {
    const allIn = race.cars.every((c) => c.finished);
    const wait = race.time - (player.finishTime || race.time);
    if (allIn || wait > 20) {
      race.phase = PHASE.RESULTS;
      race.resultsT = 0;
      race.results = standings(race).map((c) => ({
        name: c.def.name,
        num: c.def.num,
        color: c.def.color,
        time: c.finishTime || race.time,
        bestLap: c.bestLap,
        player: c.def.player,
      }));
    }
  }
}

// Restart the same race with a fresh seed (R key / results button).
export function restartRace(race) {
  const fresh = makeRace((Math.random() * 1e9) | 0);
  Object.assign(race, fresh);
}
