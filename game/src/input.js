// input.js — keyboard + mouse. Arrow keys / WASD drive; Space drifts;
// R restarts; M mutes. Any first input ends autopilot (attract mode) and
// unlocks the audio context. Mouse click on the results screen restarts.
export function makeInput() {
  return {
    keys: new Set(),
    throttle: 0,
    brake: 0,
    steer: 0,
    handbrake: false,
    hadInput: false,
    restart: false,
    mute: false,
    clicked: false,
    clickX: 0,
    clickY: 0,
  };
}

const KEYMAP = {
  ArrowUp: 'up',
  KeyW: 'up',
  ArrowDown: 'down',
  KeyS: 'down',
  ArrowLeft: 'left',
  KeyA: 'left',
  ArrowRight: 'right',
  KeyD: 'right',
  Space: 'drift',
  KeyR: 'restart',
  KeyM: 'mute',
};

export function attachInput(input, onFirstInput) {
  const down = (e) => {
    const k = KEYMAP[e.code];
    if (!k) return;
    e.preventDefault();
    if (!input.keys.has(k)) {
      input.hadInput = true;
      onFirstInput?.();
      if (k === 'restart') input.restart = true;
      if (k === 'mute') input.mute = true;
    }
    input.keys.add(k);
  };
  const up = (e) => {
    const k = KEYMAP[e.code];
    if (k) input.keys.delete(k);
  };
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('mousedown', (e) => {
    input.hadInput = true;
    onFirstInput?.();
    input.clicked = true;
    input.clickX = e.clientX;
    input.clickY = e.clientY;
  });
  window.addEventListener('blur', () => input.keys.clear());
  // A hidden tab stops sending keyup: clear the held keys there too, so
  // the car never drives itself after the player tabs back in.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) input.keys.clear();
  });
}

// Fold the held keys into the physics input for this frame.
export function pollInput(input) {
  const k = input.keys;
  input.throttle = k.has('up') ? 1 : 0;
  input.brake = k.has('down') ? 1 : 0;
  input.steer = (k.has('left') ? -1 : 0) + (k.has('right') ? 1 : 0);
  input.handbrake = k.has('drift');
  return input;
}
