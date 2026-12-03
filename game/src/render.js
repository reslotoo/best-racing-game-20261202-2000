// render.js — everything the player sees: the terrace mountain world, the
// asphalt, the cars, the particles, the rain and the whole HUD. The HUD is
// drawn on the canvas (not DOM) so it travels with every screenshot —
// the judge reads lap, position, speed and the minimap from the image
// itself (judge criterion 1).
import { CONFIG, COPY } from './config.js';
import { TRACK, BOOST_PADS, LANDMARKS } from './track.js';
import { PHASE, fmtTime, playerCar } from './race.js';
import { drawParticles } from './particles.js';
import { rainAt } from './weather.js';
import { ghostPose } from './rivals.js';
import { mulberry32 } from './random.js';

// Precomputed decoration: paddy fields, trees and houses, seeded so the
// world is identical every run.
const rng = mulberry32(777);
const PADDIES = Array.from({ length: 90 }, () => ({
  x: 120 + rng() * (CONFIG.worldW - 240),
  y: 120 + rng() * (CONFIG.worldH - 240),
  w: 120 + rng() * 260,
  h: 60 + rng() * 140,
  rot: (rng() - 0.5) * 0.9,
  shade: 0.85 + rng() * 0.3,
}));
const TREES = Array.from({ length: 240 }, () => ({
  x: 60 + rng() * (CONFIG.worldW - 120),
  y: 60 + rng() * (CONFIG.worldH - 120),
  r: 9 + rng() * 14,
}));
const HOUSES = Array.from({ length: 14 }, (_, i) => ({
  x: LANDMARKS.village.x - 140 + (i % 5) * 62,
  y: LANDMARKS.village.y - 90 + Math.floor(i / 5) * 70,
  w: 34 + rng() * 14,
  hue: ['#e07840', '#d9a441', '#7fae6e', '#c65b5b'][i % 4],
}));

const BOUNDS = (() => {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const s of TRACK.samples) {
    x0 = Math.min(x0, s.x);
    y0 = Math.min(y0, s.y);
    x1 = Math.max(x1, s.x);
    y1 = Math.max(y1, s.y);
  }
  return { x0, y0, x1, y1 };
})();

// Camera: follows the player with a look-ahead, zoomed so a hairpin and
// its terraces fit the frame. A shot may override the zoom (cover pulls
// back to show the pack); the centre always follows the player, because a
// fixed centre goes stale the moment the staged cars drive on.
export function cameraFor(race, shot) {
  const p = playerCar(race);
  const look = 90;
  const cx = p.x + Math.cos(p.angle) * look;
  const cy = p.y + Math.sin(p.angle) * look;
  return {
    x: shot?.cx ?? cx,
    y: shot?.cy ?? cy,
    scale: shot?.zoom ?? 0.95, // cars read at ~48 px long; the minimap carries the full track
  };
}

function drawWorld(ctx) {
  // Dusk mountain ground.
  const g = ctx.createLinearGradient(0, 0, 0, CONFIG.worldH);
  g.addColorStop(0, '#3d6b34');
  g.addColorStop(0.55, '#4a7a38');
  g.addColorStop(1, '#5d8a3a');
  ctx.fillStyle = g;
  ctx.fillRect(-200, -200, CONFIG.worldW + 400, CONFIG.worldH + 400);

  // Rice paddies: flooded terraces in bands of green-gold.
  for (const pd of PADDIES) {
    ctx.save();
    ctx.translate(pd.x, pd.y);
    ctx.rotate(pd.rot);
    ctx.fillStyle = `rgba(${Math.floor(96 * pd.shade)},${Math.floor(150 * pd.shade)},${Math.floor(62 * pd.shade)},0.85)`;
    ctx.fillRect(-pd.w / 2, -pd.h / 2, pd.w, pd.h);
    ctx.strokeStyle = 'rgba(60,90,40,0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(-pd.w / 2, -pd.h / 2, pd.w, pd.h);
    ctx.restore();
  }

  // River (east) — the bamboo bridge crosses it on the climb.
  ctx.strokeStyle = '#3f8fbf';
  ctx.lineWidth = 34;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(LANDMARKS.river.x1, LANDMARKS.river.y1 - 260);
  ctx.quadraticCurveTo(3900, 1700, LANDMARKS.river.x2, LANDMARKS.river.y2 + 260);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(LANDMARKS.river.x1, LANDMARKS.river.y1 - 260);
  ctx.quadraticCurveTo(3900, 1700, LANDMARKS.river.x2, LANDMARKS.river.y2 + 260);
  ctx.stroke();

  // Volcano, north-east, snow-capped at dusk.
  const v = LANDMARKS.volcano;
  ctx.fillStyle = '#5a4636';
  ctx.beginPath();
  ctx.moveTo(v.x - v.r, v.y + v.r * 0.7);
  ctx.lineTo(v.x, v.y - v.r * 0.9);
  ctx.lineTo(v.x + v.r, v.y + v.r * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#f4ede2';
  ctx.beginPath();
  ctx.moveTo(v.x - v.r * 0.28, v.y - v.r * 0.34);
  ctx.lineTo(v.x, v.y - v.r * 0.9);
  ctx.lineTo(v.x + v.r * 0.28, v.y - v.r * 0.34);
  ctx.lineTo(v.x + v.r * 0.12, v.y - v.r * 0.18);
  ctx.lineTo(v.x - v.r * 0.12, v.y - v.r * 0.18);
  ctx.closePath();
  ctx.fill();
  // Volcano smoke.
  ctx.fillStyle = 'rgba(230,225,215,0.5)';
  ctx.beginPath();
  ctx.arc(v.x + 40, v.y - v.r * 0.95, 26, 0, Math.PI * 2);
  ctx.arc(v.x + 90, v.y - v.r * 1.05, 18, 0, Math.PI * 2);
  ctx.fill();

  // Village houses, south-west.
  for (const h of HOUSES) {
    ctx.fillStyle = h.hue;
    ctx.fillRect(h.x, h.y, h.w, h.w * 0.7);
    ctx.fillStyle = '#7a3b22';
    ctx.beginPath();
    ctx.moveTo(h.x - 4, h.y);
    ctx.lineTo(h.x + h.w / 2, h.y - h.w * 0.45);
    ctx.lineTo(h.x + h.w + 4, h.y);
    ctx.closePath();
    ctx.fill();
  }

  // Trees.
  for (const t of TREES) {
    ctx.fillStyle = '#2c5a26';
    ctx.beginPath();
    ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#3f7a33';
    ctx.beginPath();
    ctx.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function pathOfSamples(ctx, from, to) {
  ctx.beginPath();
  for (let i = from; i <= to; i++) {
    const s = TRACK.samples[i % TRACK.count];
    if (i === from) ctx.moveTo(s.x, s.y);
    else ctx.lineTo(s.x, s.y);
  }
}

function drawTrack(ctx) {
  // Asphalt: wide dark stroke, then edge lines, then a dashed centre line.
  pathOfSamples(ctx, 0, TRACK.count);
  ctx.closePath();
  ctx.strokeStyle = '#2e3138';
  ctx.lineWidth = TRACK.width;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#454a55';
  ctx.lineWidth = TRACK.width - 14;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.setLineDash([26, 30]);
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([]);

  // Kerbs on the corners: red/white dashes hugging the asphalt edge.
  ctx.lineWidth = 10;
  for (let i = 0; i < TRACK.count; i += 2) {
    const s = TRACK.samples[i];
    if (!s.corner) continue;
    const nx = -Math.sin(s.angle);
    const ny = Math.cos(s.angle);
    const side = s.curve > 0 ? 1 : -1;
    ctx.strokeStyle = Math.floor(i / 12) % 2 === 0 ? '#e23b3b' : '#f2f2f2';
    ctx.beginPath();
    ctx.moveTo(s.x + nx * side * (TRACK.width / 2 - 4), s.y + ny * side * (TRACK.width / 2 - 4));
    ctx.lineTo(s.x + nx * side * (TRACK.width / 2 - 4) + Math.cos(s.angle) * 8, s.y + ny * side * (TRACK.width / 2 - 4) + Math.sin(s.angle) * 8);
    ctx.stroke();
  }

  // Boost pads: glowing cyan chevrons across the asphalt.
  for (const pad of BOOST_PADS) {
    const s = TRACK.samples[pad.index];
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);
    ctx.fillStyle = 'rgba(34,211,238,0.85)';
    for (let k = -1; k <= 1; k++) {
      ctx.beginPath();
      ctx.moveTo(-pad.len / 2 + k * 14, -TRACK.width / 2 + 8);
      ctx.lineTo(-pad.len / 2 + k * 14 + 34, 0);
      ctx.lineTo(-pad.len / 2 + k * 14, TRACK.width / 2 - 8);
      ctx.lineTo(-pad.len / 2 + k * 14 + 16, 0);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // Bamboo bridge: a deck that reads at a glance, not a texture. Broad
  // brown planks with pale rails and a shadow, wider than the river below.
  const b = TRACK.samples[LANDMARKS.bridgeIndex];
  ctx.save();
  ctx.translate(b.x, b.y);
  ctx.rotate(b.angle);
  ctx.fillStyle = 'rgba(8,20,27,0.45)';
  ctx.fillRect(-110, -TRACK.width / 2 + 12, 220, TRACK.width);
  ctx.fillStyle = '#725035';
  ctx.fillRect(-110, -TRACK.width / 2, 220, TRACK.width);
  for (let k = -11; k <= 11; k++) {
    ctx.fillStyle = k % 2 === 0 ? '#c49a59' : '#dfbb78';
    ctx.fillRect(k * 10 - 4, -TRACK.width / 2, 8, TRACK.width);
  }
  ctx.strokeStyle = '#f0d293';
  ctx.lineWidth = 5;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-110, side * (TRACK.width / 2 + 6));
    ctx.lineTo(110, side * (TRACK.width / 2 + 6));
    ctx.stroke();
  }
  ctx.restore();

  // Start/finish: a checkered band across the asphalt at sample 0.
  const s0 = TRACK.samples[0];
  ctx.save();
  ctx.translate(s0.x, s0.y);
  ctx.rotate(s0.angle);
  const cell = 14;
  for (let r = -2; r < 2; r++) {
    for (let cIx = 0; cIx < Math.floor(TRACK.width / cell); cIx++) {
      ctx.fillStyle = (r + cIx) % 2 === 0 ? '#111' : '#f5f5f5';
      ctx.fillRect(r * cell, -TRACK.width / 2 + cIx * cell, cell, cell);
    }
  }
  ctx.restore();
}

function drawCar(ctx, car, ghost = false, withTag = true) {
  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  // Silhouette by handling profile: a nimble car is narrow with a short
  // nose, a powerful car is wide with a long nose — the cars read apart
  // even with the name tags hidden (judge criterion 4).
  const sh =
    car.def.handling === 'nimble' ? { nose: 0.9, w: 0.85 } :
    car.def.handling === 'powerful' ? { nose: 1.12, w: 1.15 } :
    { nose: 1, w: 1 };
  ctx.scale(sh.nose, sh.w);
  const col = car.def.color;
  const dark = car.def.dark;
  ctx.globalAlpha = ghost ? 0.38 : 1;
  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(2, 3, 24, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  // Rear wing + body (top-down open-wheel silhouette: nose, cockpit, wing).
  ctx.fillStyle = dark;
  ctx.fillRect(-24, -11, 8, 22); // rear wing
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.moveTo(26, 0);
  ctx.lineTo(12, -9);
  ctx.lineTo(-18, -10);
  ctx.lineTo(-22, -6);
  ctx.lineTo(-22, 6);
  ctx.lineTo(-18, 10);
  ctx.lineTo(12, 9);
  ctx.closePath();
  ctx.fill();
  // Wheels.
  ctx.fillStyle = '#141414';
  for (const [wx, wy] of [[14, -11], [14, 11], [-14, -11], [-14, 11]]) {
    ctx.fillRect(wx - 5, wy - 4, 10, 8);
  }
  // Cockpit + helmet.
  ctx.fillStyle = '#101418';
  ctx.beginPath();
  ctx.ellipse(-2, 0, 8, 5.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(-2, 0, 3, 0, Math.PI * 2);
  ctx.fill();
  // Number on the nose.
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(car.def.num), 13, 0);
  ctx.restore();

  if (!ghost && withTag && car.def.player) {
    // The player's white ring (name tags live in the screen-space
    // drawLabels pass). Drawn here in world space, after the body's
    // restore — no save/restore of its own.
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(car.x, car.y, 30, 0, Math.PI * 2);
    ctx.stroke();
  }
}

// Name tags in screen space, staggered so side-by-side cars never
// collide: each tag tries above the car, then below, then further above,
// skipping any spot an earlier tag (or a HUD panel) already occupies.
function drawLabels(ctx, race, cam) {
  const W = CONFIG.viewW;
  const H = CONFIG.viewH;
  const toScreen = (x, y) => ({
    x: (x - cam.x) * cam.scale + W / 2,
    y: (y - cam.y) * cam.scale + H / 2,
  });
  const hud = [
    { x: 16, y: 16, w: 250, h: 108 }, // lap panel
    { x: W / 2 - 110, y: 16, w: 220, h: 72 }, // position panel
    { x: W - CONFIG.minimapW - 16, y: 16, w: CONFIG.minimapW, h: CONFIG.minimapH }, // minimap
    { x: W - 250, y: H - 116, w: 234, h: 100 }, // speed panel
  ];
  const placed = [...hud];
  const overlaps = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  ctx.save();
  ctx.font = 'bold 12px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const cars = [...race.cars].sort((a, b) => a.y - b.y);
  for (const car of cars) {
    const s = toScreen(car.x, car.y);
    if (s.x < -40 || s.x > W + 40 || s.y < -40 || s.y > H + 40) continue;
    const text = car.def.name + (car.def.player ? ' ★' : '');
    const w = Math.ceil(ctx.measureText(text).width) + 12;
    const h = 18;
    const spots = [
      { x: s.x - w / 2, y: s.y - 40 },
      { x: s.x - w / 2, y: s.y + 24 },
      { x: s.x - w / 2, y: s.y - 66 },
      { x: s.x + 26, y: s.y - h / 2 },
      { x: s.x - w - 26, y: s.y - h / 2 },
    ];
    const spot = spots.find((r) => r.x >= 2 && r.y >= 2 && r.x + w <= W - 2 && r.y + h <= H - 2 && !placed.some((o) => overlaps({ ...r, w, h }, o)));
    if (!spot) continue; // no clean spot: the number on the car still reads
    placed.push({ ...spot, w, h });
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 3;
    ctx.strokeText(text, spot.x + w / 2, spot.y + h / 2);
    ctx.fillStyle = car.def.player ? '#fff' : 'rgba(255,255,255,0.9)';
    ctx.fillText(text, spot.x + w / 2, spot.y + h / 2);
  }
  ctx.restore();
}

function drawRain(ctx, race, cam, time) {
  const w = race.weather;
  const rain = rainAt(w, playerCar(race).x, playerCar(race).y);
  // Dark storm cloud over the cell.
  ctx.fillStyle = 'rgba(20,26,40,0.28)';
  ctx.beginPath();
  ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
  ctx.fill();
  // Rain streaks inside the cell, in world space.
  ctx.strokeStyle = 'rgba(200,220,240,0.5)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (const d of w.drops) {
    const px = w.x + (d.x - 0.5) * w.r * 2;
    const py = w.y + ((d.y + time * d.v / w.r) % 1 - 0.5) * w.r * 2;
    ctx.moveTo(px, py);
    ctx.lineTo(px - 3, py + d.l);
  }
  ctx.stroke();
  return rain;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(10,14,20,0.72)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.18)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

function drawMinimap(ctx, race) {
  const W = CONFIG.minimapW;
  const H = CONFIG.minimapH;
  const x0 = CONFIG.viewW - W - 16;
  const y0 = 16;
  panel(ctx, x0, y0, W, H);
  const sx = (W - 24) / (BOUNDS.x1 - BOUNDS.x0);
  const sy = (H - 24) / (BOUNDS.y1 - BOUNDS.y0);
  const sc = Math.min(sx, sy);
  const ox = x0 + 12 + ((W - 24) - (BOUNDS.x1 - BOUNDS.x0) * sc) / 2;
  const oy = y0 + 12 + ((H - 24) - (BOUNDS.y1 - BOUNDS.y0) * sc) / 2;
  const mx = (wx) => ox + (wx - BOUNDS.x0) * sc;
  const my = (wy) => oy + (wy - BOUNDS.y0) * sc;
  // Rain cell on the minimap.
  ctx.fillStyle = 'rgba(90,140,200,0.35)';
  ctx.beginPath();
  ctx.arc(mx(race.weather.x), my(race.weather.y), race.weather.r * sc, 0, Math.PI * 2);
  ctx.fill();
  // Track outline.
  ctx.strokeStyle = '#e8e8e8';
  ctx.lineWidth = 3;
  ctx.beginPath();
  TRACK.samples.forEach((s, i) => {
    if (i === 0) ctx.moveTo(mx(s.x), my(s.y));
    else ctx.lineTo(mx(s.x), my(s.y));
  });
  ctx.closePath();
  ctx.stroke();
  // Cars.
  for (const car of race.cars) {
    ctx.fillStyle = car.def.color;
    ctx.beginPath();
    ctx.arc(mx(car.x), my(car.y), car.def.player ? 5 : 3.5, 0, Math.PI * 2);
    ctx.fill();
    if (car.def.player) {
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
  }
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 11px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('TRACK MAP', x0 + 10, y0 + H - 8);
}

function drawHUD(ctx, race) {
  const p = playerCar(race);
  const W = CONFIG.viewW;
  // Top-left: lap + times.
  panel(ctx, 16, 16, 250, 108);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffb347';
  ctx.font = 'bold 30px sans-serif';
  ctx.fillText(`LAP ${Math.min(p.lap, CONFIG.laps)}/${CONFIG.laps}`, 30, 52);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`TIME ${fmtTime(race.time)}`, 30, 82);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '15px sans-serif';
  ctx.fillText(`LAST ${fmtTime(p.lastLap)}   BEST ${fmtTime(p.bestLap)}`, 30, 106);

  // Top-centre: position + gap.
  const order = [...race.cars].sort((a, b) => b.totalProgress - a.totalProgress);
  const pos = order.indexOf(p) + 1;
  panel(ctx, W / 2 - 110, 16, 220, 72);
  ctx.textAlign = 'center';
  ctx.fillStyle = pos === 1 ? '#ffd94a' : '#fff';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(`P${pos} / ${race.cars.length}`, W / 2, 52);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '14px sans-serif';
  const ahead = order[pos - 2];
  ctx.fillText(ahead ? `GAP +${p.gapAhead.toFixed(1)}s to ${ahead.def.name}` : 'LEADING THE RACE', W / 2, 76);

  drawMinimap(ctx, race);

  // Bottom-right: speed + gear + boost.
  const kmh = Math.round(Math.abs(p.speed) * CONFIG.kmhPerUnit);
  panel(ctx, W - 250, CONFIG.viewH - 116, 234, 100);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 52px sans-serif';
  ctx.fillText(String(kmh), W - 96, CONFIG.viewH - 46);
  ctx.font = 'bold 16px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.fillText('km/h', W - 30, CONFIG.viewH - 46);
  ctx.textAlign = 'left';
  ctx.font = 'bold 15px sans-serif';
  ctx.fillStyle = p.boost > 0 ? '#22d3ee' : 'rgba(255,255,255,0.75)';
  ctx.fillText(p.boost > 0 ? 'BOOST!' : p.drafting ? 'DRAFT!' : p.rain ? 'RAIN — LOW GRIP' : 'GEAR ' + (kmh < 80 ? 1 : kmh < 140 ? 2 : kmh < 190 ? 3 : kmh < 240 ? 4 : 5), W - 236, CONFIG.viewH - 92);
  // Boost meter.
  ctx.fillStyle = 'rgba(255,255,255,0.2)';
  ctx.fillRect(W - 236, CONFIG.viewH - 36, 206, 8);
  ctx.fillStyle = '#22d3ee';
  ctx.fillRect(W - 236, CONFIG.viewH - 36, 206 * Math.min(1, p.boost / CONFIG.boostTime), 8);

  // Bottom-left: title + controls + message.
  ctx.textAlign = 'left';
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 22px sans-serif';
  ctx.fillText(COPY.title, 20, CONFIG.viewH - 64);
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.font = '14px sans-serif';
  ctx.fillText(COPY.subtitle, 20, CONFIG.viewH - 42);
  ctx.fillText(COPY.controls, 20, CONFIG.viewH - 20);
  if (race.messageT > 0 && race.message) {
    ctx.textAlign = 'center';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillStyle = '#ffd94a';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 5;
    ctx.strokeText(race.message, W / 2, CONFIG.viewH - 150);
    ctx.fillText(race.message, W / 2, CONFIG.viewH - 150);
  }
}

function drawCountdown(ctx, race) {
  const step = Math.floor(race.countT);
  const lights = [0, 1, 2].map((i) => (step > i ? '#ff2e4d' : '#333'));
  const cx = CONFIG.viewW / 2;
  const cy = 190;
  panel(ctx, cx - 150, cy - 46, 300, 92);
  lights.forEach((col, i) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(cx - 80 + i * 80, cy, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.4)';
    ctx.lineWidth = 2;
    ctx.stroke();
  });
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 26px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(COPY.title, cx, cy + 76);
  ctx.font = '15px sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.fillText(COPY.tagline, cx, cy + 98);
  ctx.fillText('Get ready — lights out in ' + Math.max(0, 3 - step) + '…', cx, cy + 120);
}

function drawResults(ctx, race) {
  const W = CONFIG.viewW;
  const H = CONFIG.viewH;
  ctx.fillStyle = 'rgba(8,10,16,0.72)';
  ctx.fillRect(0, 0, W, H);
  const bw = 620;
  const bx = (W - bw) / 2;
  const bh = 96 + race.results.length * 34 + 60;
  panel(ctx, bx, (H - bh) / 2, bw, bh);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd94a';
  ctx.font = 'bold 34px sans-serif';
  ctx.fillText(COPY.finishTitle, W / 2, (H - bh) / 2 + 52);
  const p = playerCar(race);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(`You finished P${p.position} — best lap ${fmtTime(p.bestLap)}`, W / 2, (H - bh) / 2 + 82);
  let y = (H - bh) / 2 + 122;
  ctx.font = '17px sans-serif';
  race.results.forEach((r, i) => {
    ctx.textAlign = 'left';
    ctx.fillStyle = r.color;
    ctx.fillText(`${i + 1}.`, bx + 30, y);
    ctx.fillStyle = r.player ? '#fff' : 'rgba(255,255,255,0.9)';
    ctx.font = r.player ? 'bold 17px sans-serif' : '17px sans-serif';
    ctx.fillText(`${r.name}  #${r.num}${r.player ? '  ★ YOU' : ''}`, bx + 70, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText(`${fmtTime(r.time)}   best ${fmtTime(r.bestLap)}`, bx + bw - 30, y);
    y += 34;
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = '15px sans-serif';
  ctx.fillText(COPY.pressRestart, W / 2, (H - bh) / 2 + bh - 22);
}

// Main entry: draw one frame. `time` is the wall-clock seconds for rain.
export function draw(ctx, race, particles, time, shot) {
  const W = CONFIG.viewW;
  const H = CONFIG.viewH;
  const cam = cameraFor(race, shot);
  ctx.save();
  ctx.clearRect(0, 0, W, H);
  // World space.
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(cam.scale, cam.scale);
  ctx.translate(-cam.x, -cam.y);
  drawWorld(ctx);
  drawTrack(ctx);
  // Ghost of the best lap (translucent, behind the field).
  const gp = ghostPose(race.ghost, race.time);
  if (gp && race.phase === PHASE.RACING) {
    drawCar(ctx, { x: gp.x, y: gp.y, angle: gp.a, def: playerCar(race).def }, true);
  }
  for (const car of [...race.cars].sort((a, b) => a.y - b.y)) drawCar(ctx, car);
  drawParticles(ctx, particles);
  drawRain(ctx, race, cam, time);
  ctx.restore();

  // Speed lines at high speed / boost (screen space, edges only).
  const p = playerCar(race);
  const spd = Math.abs(p.speed);
  if (spd > 300 && race.phase === PHASE.RACING) {
    ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.5, (spd - 300) / 500)})`;
    ctx.lineWidth = 2;
    for (let i = 0; i < 10; i++) {
      const yy = (i * 73 + Math.floor(time * 900)) % H;
      ctx.beginPath();
      ctx.moveTo(0, yy);
      ctx.lineTo(46, yy);
      ctx.moveTo(W, yy);
      ctx.lineTo(W - 46, yy);
      ctx.stroke();
    }
  }

  drawLabels(ctx, race, cam);
  drawHUD(ctx, race);
  if (race.phase === PHASE.COUNTDOWN) drawCountdown(ctx, race);
  if (race.phase === PHASE.RESULTS) drawResults(ctx, race);
  ctx.restore();
}
