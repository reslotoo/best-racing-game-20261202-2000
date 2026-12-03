// main.js — boot + game loop. Boots straight into the countdown (no menu
// to click through — the first frame is already a race), runs the physics
// on a fixed 1/120 s step so the race plays the same on any machine, and
// spawns the visible feedback (smoke, spray, sparks) from what the cars do.
import { CONFIG } from './config.js';
import { makeRace, stepRace, restartRace, PHASE, playerCar } from './race.js';
import { makeParticles, spawnSmoke, spawnSparks, spawnSpray, stepParticles } from './particles.js';
import { makeInput, attachInput, pollInput } from './input.js';
import { makeAudio, audioUnlock, audioEngine, audioBeep, audioToggleMute } from './audio.js';
import { draw } from './render.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');

function fitCanvas() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  canvas.width = CONFIG.viewW * dpr;
  canvas.height = CONFIG.viewH * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
fitCanvas();
window.addEventListener('resize', fitCanvas);

const race = makeRace();
const particles = makeParticles();
const input = makeInput();
const audio = makeAudio();
let shot = null;
let shotCam = null;

// Screenshot staging (?shot=cover|boost|rain|finish): the race is placed
// at a chosen moment before the first frame, so the shot is a real render
// of the game playing — never a mockup.
const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
if (shotName) {
  shot = shotName;
  shotCam = applyShot(race, shotName);
  // Expose the staged state for the screenshot harness to read.
  window.__shotReady = true;
}

attachInput(input, () => {
  audioUnlock(audio);
  // First input during attract mode starts a FRESH race: the player never
  // inherits a mid-race car, position or elapsed time — arcade standard.
  // (Staged screenshot runs never press a key, so shots are unaffected.)
  if (race.autopilot) {
    restartRace(race);
    lastCountStep = -1;
  }
  race.autopilot = false;
});

// Countdown beeps: one per light, higher on GO.
let lastCountStep = -1;

const STEP = 1 / 120;
let acc = 0;
let last = performance.now();
let wall = 0;

function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  wall += dt;
  acc += dt;

  // Restart / mute are edge-triggered.
  if (input.restart) {
    input.restart = false;
    restartRace(race);
    lastCountStep = -1;
  }
  if (input.mute) {
    input.mute = false;
    audioToggleMute(audio);
  }

  pollInput(input);
  while (acc >= STEP) {
    acc -= STEP;
    // Countdown beeps.
    if (race.phase === PHASE.COUNTDOWN) {
      const step = Math.floor(race.countT);
      if (step !== lastCountStep) {
        lastCountStep = step;
        audioBeep(audio, step >= 3);
      }
    }
    stepRace(race, input, STEP);
    // Feedback from the cars' state: drift smoke, rain spray, pad sparks.
    const p = playerCar(race);
    if (race.phase === PHASE.RACING) {
      for (const car of race.cars) {
        // Tyre smoke: handbrake drifts, and hard cornering at speed — a
        // hairpin taken at 200+ with full lock smokes even without the brake.
        const hardCorner = Math.abs(car.steer) > 0.75 && Math.abs(car.speed) > 210;
        if ((car.drifting && Math.abs(car.speed) > 120) || hardCorner) {
          spawnSmoke(particles, car.x - Math.cos(car.angle) * 18, car.y - Math.sin(car.angle) * 18, 2);
        }
        if (car.rain && Math.abs(car.speed) > 120) {
          spawnSpray(particles, car.x, car.y, 1);
        }
        if (car.onPad && car.boost > 0 && Math.random() < 0.5) {
          spawnSparks(particles, car.x - Math.cos(car.angle) * 20, car.y - Math.sin(car.angle) * 20, 2);
        }
      }
    }
    stepParticles(particles, STEP);
  }

  // Engine hum follows the player's speed; skid when drifting.
  const p = playerCar(race);
  audioEngine(audio, Math.abs(p.speed) / CONFIG.maxSpeed, p.drifting, p.boost > 0);

  draw(ctx, race, particles, wall, shotCam);

  // Screen-reader status line (polite, throttled by the browser).
  if (race.phase === PHASE.RACING) {
    statusEl.textContent = `Lap ${Math.min(p.lap, CONFIG.laps)} of ${CONFIG.laps}, position ${p.position} of ${race.cars.length}, ${Math.round(Math.abs(p.speed) * CONFIG.kmhPerUnit)} kilometres per hour.`;
  }
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
