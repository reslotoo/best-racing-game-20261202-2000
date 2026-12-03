// random.js — a tiny seeded RNG so demo races and screenshots are
// reproducible. The race never depends on Math.random at runtime.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Pick `n` distinct indices from 0..m-1 with the seeded RNG.
// (Kept for the test harness and future shot staging; the race itself
// uses mulberry32 directly so its draws stay in one sequence.)
export function seededPick(rng, m, n) {
  const pool = Array.from({ length: m }, (_, i) => i);
  const out = [];
  for (let k = 0; k < n && pool.length; k++) {
    out.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  }
  return out;
}
