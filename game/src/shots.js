// shots.js — deterministic staging for the screenshots. The URL query
// `?shot=<name>` puts the race at a chosen moment so each screenshot is a
// real render of the game's own code at its densest, most readable state:
//
//   cover  — LAP 2/3, pack battle in hairpin 2: 4 cars nose-to-tail,
//            drift smoke, rain cell just off the track, minimap full.
//   boost  — player on the start-straight boost pad at 300 km/h, ghost
//            rival alongside, speed lines on.
//   rain   — inside the monsoon cell on the bamboo bridge, spray + streaks.
//   finish — crossing the checkered line P2, results panel about to open.
//           The times below are REAL: seed-1 all-AI race, KENCANA 1:25.075,
//           ARUNIKA 1:25.442, best laps 0:28.3 — never invented.
//
// Staging moves the cars (never edits the render code), then lets the
// simulation run normally — what the screenshot shows is the game playing.
import { CONFIG } from './config.js';
import { TRACK, gridSlot } from './track.js';
import { PHASE, playerCar, standings } from './race.js';
import { placeOnGrid } from './physics.js';

function setCarOnTrack(car, frac, lateral, speed, lap = 1) {
  const idx = Math.floor(frac * TRACK.count) % TRACK.count;
  const s = TRACK.samples[idx];
  const nx = -Math.sin(s.angle);
  const ny = Math.cos(s.angle);
  car.x = s.x + nx * lateral;
  car.y = s.y + ny * lateral;
  car.angle = s.angle;
  car.speed = speed;
  car.vx = Math.cos(s.angle) * speed;
  car.vy = Math.sin(s.angle) * speed;
  car.sample = idx;
  car.lap = lap;
  // Continuous progress: (laps done * length) + distance into this lap.
  car.progress = (lap - 1) * TRACK.length + s.dist;
  car.totalProgress = car.progress;
  car.lapStart = 0;
}

export function applyShot(race, name) {
  const p = playerCar(race);
  const mk = (frac, lat, speed) => ({ frac, lat, speed });
  if (name === 'cover') {
    // Lap 2, hairpin 2 (frac ~0.80): player P4 in a 4-car pack, drifting.
    // Staged times are real-race consistent: a lap is ~28.3 s, so lap 2
    // at 80% is ~50.9 s in, lap 1 done in 28.3 s.
    race.phase = PHASE.RACING;
    race.time = 50.9;
    race.autopilot = true; // staged cars keep racing on AI for the shot
    const pack = [
      mk(0.815, -18, 205),
      mk(0.808, 22, 198),
      mk(0.801, -8, 190),
      mk(0.795, 14, 185),
      mk(0.79, -26, 180),
      mk(0.785, 8, 176),
      mk(0.78, -14, 172),
      mk(0.775, 20, 168),
    ];
    // Player is 4th in the pack; the three ahead are KENCANA, BIMA, SENJA.
    const order = [3, 1, 2, 0, 4, 5, 6, 7]; // car index per pack slot
    order.forEach((ci, si) => setCarOnTrack(race.cars[ci], pack[si].frac, pack[si].lat, pack[si].speed, 2));
    p.lap = 2;
    p.lapStart = 28.3;
    p.lastLap = 28.3;
    p.bestLap = 28.3;
    p.drifting = true;
    // Rain cell parked just north of the hairpin, visible but not on us.
    race.weather.x = 1500;
    race.weather.y = 1150;
    race.weather.vx = 0;
    race.weather.vy = 0;
    return { zoom: 0.8 }; // camera follows the player; zoom shows the pack
  }
  if (name === 'boost') {
    // Start straight, player flat-out through boost pad 1, ghost alongside.
    // Lap 1 at 5.5%: ~3.2 s in, no lap done yet (LAST/BEST read 0:00.000).
    race.phase = PHASE.RACING;
    race.time = 3.2;
    race.autopilot = true; // staged cars keep racing on AI for the shot
    setCarOnTrack(p, 0.055, -10, 540);
    p.boost = 1.2;
    p.lap = 1;
    p.lapStart = 0;
    p.bestLap = 0;
    const others = [0.062, 0.05, 0.045, 0.04, 0.035, 0.03, 0.025];
    race.cars.forEach((c, i) => {
      if (!c.def.player) setCarOnTrack(c, others[i - 1], (i % 2 ? -1 : 1) * 24, 380 + i * 8);
    });
    // Ghost: a best-lap pose near the player (replay looks like a duel).
    // The pose is static, the player drives ~480 px in the 900 ms before
    // the shot, so the ghost is staged 480 px AHEAD of the player — they
    // meet at shot time instead of the ghost being left behind.
    const gIdx = (Math.floor(0.055 * TRACK.count) + 84) % TRACK.count;
    const gs = TRACK.samples[gIdx];
    race.ghost.best = [{ x: gs.x + -Math.sin(gs.angle) * 18, y: gs.y + Math.cos(gs.angle) * 18, a: gs.angle }];
    return { zoom: 0.95 };
  }
  if (name === 'rain') {
    // East climb, bamboo bridge, deep inside the monsoon cell.
    // Lap 2 at 30%: 28.3 s (lap 1) + ~8.5 s = ~36.8 s in. The player is
    // staged just BEFORE the bridge (frac 0.285) and the shot is taken
    // after 900 ms, so it is ON the deck when the shutter fires.
    race.phase = PHASE.RACING;
    race.time = 36.8;
    race.autopilot = true; // staged cars keep racing on AI for the shot
    const s = TRACK.samples[Math.floor(TRACK.count * 0.30)];
    setCarOnTrack(p, 0.285, 6, 175, 2);
    p.lap = 2;
    p.lapStart = 28.3;
    p.lastLap = 28.3;
    p.bestLap = 28.3;
    race.cars.forEach((c, i) => {
      if (!c.def.player) setCarOnTrack(c, 0.30 - 0.008 * i, (i % 2 ? -1 : 1) * 20, 165 - i * 4, 2);
    });
    race.weather.x = s.x;
    race.weather.y = s.y;
    race.weather.vx = 0;
    race.weather.vy = 0;
    return { zoom: 0.95 };
  }
  if (name === 'finish') {
    // Real seed-1 all-AI race (3 laps, ~89 s): KENCANA wins, ARUNIKA P2.
    // The panel shows the true table — times and best laps from the sim,
    // not invented. Player: P2, 1:25.442, best 0:28.292.
    const REAL = {
      KENCANA: { time: 85.075, best: 28.267 },
      ARUNIKA: { time: 85.442, best: 28.292 },
      BIMA: { time: 85.517, best: 28.275 },
      TIRTA: { time: 86.058, best: 28.317 },
      GATOT: { time: 86.383, best: 28.167 },
      SENJA: { time: 86.7, best: 28.55 },
      LARAS: { time: 88.95, best: 29.242 },
      WULAN: { time: 89.0, best: 29.258 },
    };
    setCarOnTrack(p, 0.995, -6, 320, 3);
    p.lap = 3;
    p.lapStart = 57.0;
    p.lastLap = 28.4;
    p.bestLap = REAL.ARUNIKA.best;
    p.finished = true;
    p.finishTime = REAL.ARUNIKA.time;
    race.cars.forEach((c, i) => {
      if (!c.def.player) {
        // KENCANA crossed just ahead of the player (frac 0.998 vs 0.995),
        // so the dimmed HUD behind the panel also reads P2, like the table.
        const frac = c.def.name === 'KENCANA' ? 0.998 : 0.985 - 0.004 * i;
        setCarOnTrack(c, frac, (i % 2 ? -1 : 1) * 22, 300 - i * 6, 3);
        c.finished = true;
        c.finishTime = REAL[c.def.name].time;
        c.bestLap = REAL[c.def.name].best;
        c.lap = 3;
      }
    });
    race.time = 89.0;
    race.playerFinished = true;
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
    return { zoom: 0.9 };
  }
  return null;
}

// Re-grid the field for a normal (non-shot) start.
export function resetGrid(race) {
  race.cars.forEach((car, i) => placeOnGrid(car, gridSlot(i)));
}
