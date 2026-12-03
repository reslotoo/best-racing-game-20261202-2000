# SAWAH SPRINT — Rice-Terrace Mountain GP

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/reslotoo/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/reslotoo/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000)

**SAWAH SPRINT** is an original top-down racing game built for the
[make.fun bounty "Make the best racing game"](https://make.fun/bounty/best-racing-game-20261202-2000):
3 laps, 8 cars, around a mountain switchback circuit through Indonesian
rice terraces at dusk — past a volcano, over a bamboo bridge, through a
live monsoon. You are ARUNIKA (sunrise orange, #7) against 7 rivals with
their own driving styles, a ghost of your best lap, and the weather.

## Play

Serve `game/` with any static server and open `game/index.html` in a
desktop browser (keyboard + mouse, no network request, no build step —
every file the game loads is under `game/`).

| Key | Action |
|---|---|
| ↑ / W | Throttle |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Space | Drift (handbrake) |
| R | Restart race |
| M | Mute |

The race boots straight into the 3-2-1-GO lights — no menu to click
through. Until your first input the car drives itself (attract mode), so
the first frame is already a live race.

## What makes it a race, not a drive

- **A track you recognise from one screenshot** — a mountain loop with 3
  hairpins, an S-curve, a bamboo bridge over a river and a volcano on the
  horizon, drawn as a full track map in the HUD's minimap.
- **Corners reward braking early** — hairpins force you down to ~150 px/s
  while the straights let you run at 430; the AI brakes early too, and a
  late-braker rival will punish you if you don't.
- **Boost pads** — 3 glowing cyan pads (start straight, north straight,
  east climb) give 1.6 s of +520 accel up to 305 km/h.
- **Ghost rival** — your best lap is recorded and replayed as a
  translucent car, so you race yourself as well as the field.
- **Live monsoon rain** — a storm cell drifts across the mountain; inside
  it grip drops to 72%, rain streaks fall and spray kicks up. The cell
  shows on the minimap, so you can see the weather coming.
- **Slipstream / drafting** — sit in a rival's wake and you gain speed:
  the field stays close for the whole race (rubber-banding keeps the pack
  within reach, never glued).
- **Drift** — handbrake through a hairpin and the tail slides with tyre
  smoke; leave the asphalt and grass/mud drags you down to 170 px/s.
- **A finish line that means something** — the checkered line on the
  start straight ends lap 3: live positions (P1–P8), gaps to the car
  ahead, lap times, best lap, and a results table with the full field.

## How it is built

Plain ES modules on canvas, no library, no assets: the terraces, the
volcano, the village and every car are drawn in code (`game/src/render.js`),
all sound is synthesised with WebAudio (`game/src/audio.js`). The track is
a Catmull-Rom spline sampled once (`game/src/track.js`); physics
(`game/src/physics.js`), AI rivals (`game/src/rivals.js`), weather
(`game/src/weather.js`) and the race state machine (`game/src/race.js`)
are separate files with one job each. Screenshots are staged by
`game/src/shots.js` — each one plays the game at a chosen moment
(`?shot=cover|boost|rain|finish`), a real render of the game's own code.

## Files

- `main.ts` — Node 22 entrypoint: copies `game/` + `screenshots/` to
  `/output` and writes `dossier.json` (stdlib only).
- `game/` — the playable game (static files, desktop Chrome).
- `screenshots/` — 4 real renders: cover (pack battle in hairpin 2),
  boost (start straight at 300 km/h), rain (monsoon on the bamboo bridge),
  finish (P1 + results table).
- `vendor/makefun-game.ts` — the kit's library, unchanged.

## Self-test (local, before submit)

- `node --input-type=module --check` on every `game/src/*.js` — all parse.
- Headless race simulation (Node, 130 s, all-AI field): 3 laps complete in
  ~82 s, best laps ~26.8 s, field within ~1.1 s, ~6% of car-frames briefly
  off the asphalt edge in the switchbacks (edge clipping, recovered).
- Screenshots: 4 real renders via headless Chromium
  (`node take-shots.mjs`), 1280×720 JPEG, each < 256 KiB, no console
  errors; visually verified (cover = pack battle in hairpin 2, boost =
  291 km/h on the pad, rain = monsoon on the climb, finish = P1 + results).
- `MAKEFUN_OUTPUT_DIR=out node main.ts` — dossier written, byte-identical
  across two runs; sandbox-sim as user `nobody` on a read-only copy exits 0
  (see `TEST_RESULTS.md` in the build directory).

## Entry

- Competition: `best-racing-game-20261202-2000` ($100, 50 places)
- Builder: Merisa — GitHub `reslotoo`, make.fun `@aja-wei`
- Title: **SAWAH SPRINT — Rice-Terrace Mountain GP: 3 laps, 8 cars, boost pads, ghost rival, live monsoon rain**
