// audio.js — all sound is synthesised with WebAudio: engine hum, tyre
// skid, boost whoosh and the countdown beeps. No audio files, no network.
// The game starts muted-safe: the context resumes on the first input.
export function makeAudio() {
  return { ctx: null, muted: false, engine: null, skid: null, master: null };
}

function ensure(a) {
  if (a.ctx) return a.ctx;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    a.ctx = new Ctx();
    a.master = a.ctx.createGain();
    a.master.gain.value = 0.5;
    a.master.connect(a.ctx.destination);
    // Engine: two detuned saws through a low-pass, pitch follows speed.
    const osc1 = a.ctx.createOscillator();
    const osc2 = a.ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'square';
    const filt = a.ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = 700;
    const g = a.ctx.createGain();
    g.gain.value = 0.0;
    osc1.connect(filt);
    osc2.connect(filt);
    filt.connect(g);
    g.connect(a.master);
    osc1.start();
    osc2.start();
    a.engine = { osc1, osc2, filt, g };
    // Skid: looped noise buffer through a band-pass.
    const len = a.ctx.sampleRate * 0.5;
    const buf = a.ctx.createBuffer(1, len, a.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = a.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const bp = a.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    const sg = a.ctx.createGain();
    sg.gain.value = 0;
    src.connect(bp);
    bp.connect(sg);
    sg.connect(a.master);
    src.start();
    a.skid = { sg };
  } catch {
    a.ctx = null; // audio unavailable: the game plays silent, never crashes
  }
  return a.ctx;
}

export function audioUnlock(a) {
  const ctx = ensure(a);
  if (ctx && ctx.state === 'suspended') ctx.resume();
}

export function audioEngine(a, speed01, drifting, boosting) {
  if (!a.ctx || a.muted) return;
  const e = a.engine;
  if (!e) return;
  // A hidden tab gets silence, not a stuck engine drone: the context keeps
  // running in some browsers while requestAnimationFrame is throttled.
  const hidden = typeof document !== 'undefined' && document.hidden;
  const f = 55 + speed01 * 165 + (boosting ? 40 : 0);
  e.osc1.frequency.setTargetAtTime(f, a.ctx.currentTime, 0.05);
  e.osc2.frequency.setTargetAtTime(f * 1.5, a.ctx.currentTime, 0.05);
  e.filt.frequency.setTargetAtTime(400 + speed01 * 1400, a.ctx.currentTime, 0.08);
  e.g.gain.setTargetAtTime(hidden ? 0 : 0.05 + speed01 * 0.075, a.ctx.currentTime, 0.1);
  if (a.skid) a.skid.sg.gain.setTargetAtTime(drifting && !hidden ? 0.12 : 0, a.ctx.currentTime, 0.06);
}

export function audioBeep(a, final) {
  if (!a.ctx || a.muted) return;
  const o = a.ctx.createOscillator();
  const g = a.ctx.createGain();
  o.type = 'sine';
  o.frequency.value = final ? 880 : 440;
  g.gain.setValueAtTime(0.25, a.ctx.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, a.ctx.currentTime + (final ? 0.5 : 0.18));
  o.connect(g);
  g.connect(a.master);
  o.start();
  o.stop(a.ctx.currentTime + 0.55);
}

export function audioToggleMute(a) {
  a.muted = !a.muted;
  if (a.master) a.master.gain.value = a.muted ? 0 : 0.5;
  return a.muted;
}
