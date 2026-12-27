# Verification record

## Automated numerical checks

`npm test`: every test passes and none is skipped (77 on 2026-12-27). The first version had 26.

Coverage includes unit conversions, solver/world axes, exact target ranges, zero and sight height, wind signs and head/tailwind velocity effects, positive-up/right turret direction, 0.1 mil click size, FFP angular projection, small circular-plate segment intersections, and intersections with the rendered terrain heightfield.

Guidance produces actual steel hits on all five plates in calm, default and alternate weather, both with full-precision and rounded 0.1 mil settings. Collision results and one-time impact/sound events agree at 15/30/60/144 fps and with a 10-second dropped frame. The sound return delay at 1,000 yd exceeds 2.6 seconds, in addition to solver flight time.

New equipment checks cover all three presets at 1,000 yd, custom G1 profiles, a 200 yd zero and changed sight height, velocity/BC changes, weight-dependent energy, immutable adapter input snapshots, malformed local storage and invalid numeric input. A 500 ft/s custom profile returns a genuine incomplete solver trajectory whose earlier terrain collision remains playable. Reticle tests check floating-dot size, 0.2 mil hashes and whole/partial-mil tree-dot sizes.

## Expanded ranges

All 32 targets on Granite Pass, Redrock Canyon, and Highland Meadow are checked with the actual solver, rounded 0.1 mil turrets, and rendered-terrain collision. A grassland berm initially blocked the next target lane; moving new-map berms behind their target along the sight ray and widening the grassland fan fixed the obstruction. All plates are above ground and within their map mesh.

The mountain range ends at exactly 2,500 yards, with 12 plates. The default cartridge also passes a 2,500-yard hit test. Impact and sound events occur once at 15/60 fps and through a 30-second dropped frame. The sound return delay at that target is approximately 6.7 seconds after impact.

## Ballistic effects (added 2026-12-26)

Tests: `tests/effects.test.ts`. With every effect off, trajectories were compared with the original adapter for all three presets and two aims in a 20 mph wind: every number identical.

| Check | Reference | Tolerance |
|---|---|---|
| Drop, time, 10 mph drift at 1,000 yd | Second integrator written for the tests: RK4, drag looked up at each stage, sharing only the G7 table | 1 in, 0.003 s, 0.3 in |
| Earth rotation, 5 latitude and bearing cases | Same integrator, acceleration -2ω×v, ω = 7.2921159e-5 rad/s | 0.05 in for the effect alone |
| Stability factor | [Miller rule worked example](https://en.wikipedia.org/wiki/Miller_twist_rule), .30-06 180 gr, 1.180 in, S = 2.0 at 12.09 in twist | 0.01 |
| Spin drift at 500 and 1,000 yd | Litz approximation 1.25 (S + 1.2) t^1.83 inches, less the part sighted out at the zero | 0.02 in |
| Aerodynamic jump | Litz regression 0.01 S - 0.0024 L + 0.032 MOA per mph, read from a [third-party implementation](https://docs.rs/crate/ballistics-engine/0.31.0/source/src/aerodynamic_jump.rs) and its test value (0.399 MOA) | 1e-9 formula, 0.02 in on the range |
| BC by speed | [Hornady BC table](https://www.hornady.com/bc), Mach 2.25 / 2.0 / 1.75; equal steps must reproduce the constant BC | 0.1 mm at 1,000 yd |
| Powder temperature | Linear rate entered by the player | 0.01 ft/s |
| Cant | Rotation of both turret axes by the cant angle | 5e-6 rad, 3e-5 rad vertical |

Effect on the .308 preset's dial, 10 mph left-to-right, latitude 40, firing east (1,000 yd / 1,500 yd): spin drift 0.28 L / 0.62 L; jump 0.13 U / 0.13 U; Earth rotation 0.08 D and 0.07 L / 0.14 D and 0.12 L; BC by speed 0.16 U and 0.10 L / 0.74 U and 0.17 L.

**Not validated:**

- The bullet lengths (1.24, 1.38, 1.46 in) are estimates; no published figure was found. An error of 0.03 in moves .308 spin drift by about 0.013 mil at 1,000 yd and 0.03 mil at 1,500 yd.
- The jump formula was not checked against Litz's own book. It is a regression, described by that implementation as valid mainly near S = 1.75.
- The second integrator shows that the equations are solved correctly, not that the drag curve matches a real bullet.
- No BC below Mach 1.75 was found at Hornady. Transonic and subsonic drag is still G7-shaped.
- No powder rate is supplied for any cartridge: the default is 0.

**Bug fixed:** guidance computed the path only 2 m past the target, so a bullet drifting right on an angled lane never reached the plate's plane. In a 20 mph left-to-right wind the original version had no solution for 13 target and cartridge combinations. A test now covers the nearest and farthest plates of every range in 20 mph from both sides.

**Known package limit:** `js-ballistics` 3.2.1 hung (over 100 s, stopped by hand) when given its `Vacuum` atmosphere. The game never uses it.

## Software reference comparisons

Source: [js-ballistics upstream trajectory tests](https://github.com/o-murphy/js-ballistics/blob/master/__tests__/trajectory.test.ts), the G1/G7 reference tables read during implementation. These are **agreement with a software reference**, not independent physical validation. The integrated package is pinned to 3.2.1.

Shared inputs: BC .223, 168 gr, .308 inch diameter, 1.282 inch length, 2750 ft/s, sight height 2 inches, ICAO atmosphere, 5 mph wind at package `directionFrom = -45°`. G1 uses zero elevation .001228 radians and no twist; G7 uses 4.221 MOA and 12 inch twist, matching the upstream case. In this comparison spin drift is on only for G7; in the game it is a switch, on by default.

| Model | Range yd | Expected / actual ft/s | Expected / actual height in | Expected / actual drift in | Expected / actual time s |
|---|---:|---|---|---|---|
| G1 | 100 | 2351.2 / 2351.326 | 0 / -0.132 | -0.6 / -0.555 | .118 / .117997 |
| G1 | 500 | 1169.1 / 1168.644 | -87.9 / -88.564 | -19.5 / -19.444 | .857 / .857336 |
| G1 | 1000 | 776.4 / 776.086 | -823.9 / -825.697 | -87.5 / -87.557 | 2.495 / 2.495348 |
| G7 | 100 | 2545 / 2545.101 | 0 / .000 | -.2 / -.206 | .113 / .113399 |
| G7 | 500 | 1814 / 1813.642 | -56.2 / -56.212 | -6.3 / -6.286 | .672 / .672275 |
| G7 | 1000 | 1086 / 1085.271 | -399.9 / -399.848 | -31.6 / -31.641 | 1.748 / 1.747774 |

Tolerances match the documented reference tests: 5 ft/s velocity, .06 s time, .5 / 1 / 4 inches vertical at 100 / 500 / 1,000 yd, and .5 / 1 / 1.5 inches lateral. All pass.

An additional manufacturer-chart comparison uses [Hornady .308 Win 168 ELD Match](https://www.hornady.com/ammunition/rifle/308-win-168-gr-eld-match): 2700 ft/s, G7 .263, 168 gr, .308 inch diameter, 1.5 inch sight height and a 200 yd zero. The page's 100–500 yd velocity values are 2530, 2366, 2209, 2057, 1912 ft/s; heights are +2, 0, -8.2, -23.5, -47.1 inches. Under **assumed ICAO atmosphere**, all comparisons pass tolerances of 25 ft/s and 1.5 inches. Unspecified manufacturer conditions and fixed-BC assumptions mean this is a plausibility comparison, not live-fire validation.

## Shot spread, hit chance and replay

`src/dispersion.ts` and `src/shots.ts`, tested in `tests/dispersion.test.ts` and `tests/shots.test.ts`:

- **Velocity and rifle error** are normal, with the entered standard deviation (40,000 shots, within 1.5%). The five-shot group setting is the *mean extreme spread*, converted by 3.066 standard deviations per axis. Simulated groups match √π σ for two shots (exact) and 3.813 σ for ten ([DTIC ADA006586](https://apps.dtic.mil/sti/pdfs/ADA006586.pdf), Table 1), within 1.5%. The five-shot factor itself is confirmed by simulation and by the 1.24 ratio of ten- to five-shot groups on [Ballistipedia](https://dbookstaber.github.io/ballistipedia/range-statistics/). Both sources were read through a search summary.
- **Wobble** replaces two sine waves. It has the entered standard deviation, no jumps and no repeating period over the two minutes tested, and depends on time and seed only, not on frame rate.
- **Hit chance** agrees with 500 shots flown through the solver on each of the 700 and 1,000 yd plates, within three standard errors. Round-plate and square-plate integrals agree with their closed forms.
- **Repeatability:** a shot depends only on session seed and shot number. A replay recomputes the shot from its inputs and gives an identical path. The parts of a miss add up exactly.

The defaults (10 fps, 0.75 MOA, 0.06 mil) are game settings, not measurements of a rifle. Not modelled: shot-to-shot BC variation, barrel warming, errors in judging range.

## Wind along the range

`src/wind.ts` holds one wind field, seeded by the session. The bullet, the flags and the meter all read it. Tests: `tests/wind.test.ts`, `tests/shots.test.ts`.

- **How the bullet meets it:** the path is cut into 25 m layers. Each layer gets the wind at its middle, at the moment the bullet is there, taken from a calm-air flight time. The solver then flies the layered wind.
- **Even wind:** the layered path equals the plain wind setting within 2 mm at 1,000 yd, with and without the other effects, for three directions.
- **Changing wind:** three cases (rising with distance, switching direction, rising during the flight) agree with the independent integrator within 0.5 inch of drift at 1,000 yd. The two share only the drag table.
- **Halves add up:** 10 mph over the first half plus 10 mph over the second half equals 10 mph everywhere within 1%, and the near half moves the bullet over 1.3 times as far as the far half.
- **The field** has the average and variation entered, is smooth, and repeats by seed. The meter tracks the wind at 10 m closely (correlation above 0.9) and says almost nothing about the wind at 1,800 m.
- **Flags** stand out 4 degrees per mph up to level, the marksmanship rule "angle divided by 4", in [Marine Corps weather training](https://www.trngcmd.marines.mil/Portals/207/Docs/wtbn/MPMS/ART-03%20Effects%20of%20Weather_Media.pdf), read through a search summary. A real flag's angle also depends on its cloth.
- **What reading is worth** (120 seeded winds of 3 to 15 mph, default .308 and spread, perfect hold, measured once on 2026-12-27, not a test): dialling the meter alone hits 97 / 90 / 63% at 500 / 700 / 1,000 yd; a plain average of meter and flags hits 100 / 98 / 79%.

Game settings, not measurements: 25% variation, cross-wind gusts at 0.8 of along-wind gusts, and gust sizes of 80 to 350 m lasting 5 to 150 s. No source was found that confirms the 0.8. Not modelled: vertical wind, wind growing with height, terrain steering the wind.

## Wind call and hit chance (corrected 2026-12-27)

- `tests/wind.test.ts`: at 1,500 yd on Redrock Canyon, with 15 mph from behind, 10 mph from ahead and 12 mph at an angle, dialling the full called wind lands within 1 cm of the plate's centre. Until this date the card used only the part of the wind across the range; the test shows that this misses the plate, because on an angled lane a head or tail wind is partly a crosswind.
- `tests/dispersion.test.ts`: the hit chance equals the exact normal distribution within 0.002 when velocity spread alone decides, also when that spread is many plate heights.

## Custom drag curves (added 2026-12-27)

`src/drag.ts`, tested in `tests/drag.test.ts`. With a bullet's own curve the solver's BC is the sectional density, weight / 7000 / diameter².

| Check | Reference | Result |
|---|---|---|
| Sectional density, 168 gr .308 | published .253 | .2530 |
| Curve = G7 x form factor, against the same bullet's G7 BC, 100 to 1,500 yd, 10 mph crosswind | definition of BC | drop and drift within 1 mm, time within 0.01 ms |
| Curve = 0.55 x G1, 300 to 1,000 yd | the second integrator in `tests/integrator.ts` | drop within 0.1 in + 0.0006 in/yd, drift 0.1 in, time 0.5 ms |

No measured trajectory of a real bullet with its own published curve has been compared yet.

## App updates

`tests/apk-update.mjs` passed on an Android 15 emulator on 2026-12-27: an older build replaced itself with a newer one without a tap, and kept its settings. A damaged download (SHA-256) is refused, no key, cookie or account is sent, nothing installs without Android's permission, and a session with shots is not interrupted. A version found at opening installs from the main menu after a three-second notice, and not once Training is open. Android does not let the game reopen itself (tried, blocked), and asks the player when two updates come within half a minute. The test uses its own three builds and a stand-in for GitHub.

## Scope optics (added 2026-12-27)

`src/optics.ts`, tested in `tests/optics.test.ts`, and measured from screenshots by `tests/scope-browser.mjs`.

| Check | Reference | Result |
|---|---|---|
| Reticle size in the finished picture, 300 to 1,900 yd, 12x and 25x | Plate edges found in the pixels, against the angle the plate really fills | within 0.01 mil (limit 1.6 pixels at twice normal resolution) |
| Field of view | [Published](https://www.opticsplanet.com/nightforce-atacr-5-25x56mm-f1-zerostop-riflescope.html) 4.92 ft at 100 yd at 25x: 16.4 mil | 16.4 mil |
| Exit pupil | Same listing: 8.3 mm at 5x, 2.3 mm at 25x | 8.3 and 2.24 mm |
| Parallax | Largest error = half the lens x (target - setting) / setting; [worked example](https://www.airgunnation.com/goto/post?id=1928523), 40 mm lens set at 100 yd, 15.00 mm at 25 yd | exact; plate moves over the reticle as predicted within 0.01 mil in screenshots |
| Scope shadow | Overlap of exit pupil and a 3 mm eye pupil, checked by counting points | 0.01 mm2 |
| Side of the shadow | Ray geometry: all beams cross at the exit pupil, so behind it they are on the opposite side | with the eye too far back, dark on the side the eye moved to |
| Lines of sight on Granite Pass | Four points on every plate, every 0.2% of the way, over the drawn ground | clear by more than 0.12 m |

Speed and memory on the laptop (RTX 3050 Ti, 2880 x 1920 pixels): 59 frames a second in the open view and 134 through the scope; about 420 MB of graphics memory, estimated from buffer and texture sizes, not read from the driver. On the laptop's built-in Intel graphics at 1440 x 900 it ran at about 30 to 40 through the scope, after lowering its own resolution. **A real phone has not been measured.**

Game settings, not measurements: how far the head drifts (0.3 mm sideways, 3 mm back), how it lags a swing, and how far recoil throws it. The parallax formula comes from shooters' forums and agrees with the geometry; no primary source was found. Turns of 12 mil are from a partly readable Nightforce sheet. Not modelled: distortion, colour fringes, mirage, exact lens layout.

## Scope field of view

`tests/optics.test.ts`: the field across the eyepiece is 18.7 ft at 5× and 4.92 ft at 25× at 100 yd, on four screen shapes, with the reticle at the same scale. Reference: Nightforce ATACR 5-25x56 F1, as listed by [Adorama](https://www.adorama.com/nfc553.html) and [Brownells](https://www.brownells.com/optics/scopes/rifle-scopes/atacr-5-25x56mm-f1-ffp-illuminated-rifle-scope), read through a search summary rather than the maker's own sheet. Magnifications in between are interpolated by a power law.

## Browser checks

Playwright runs isolated headless Edge profiles at 1440 × 960 and checks a compact 860 × 900 layout. The same tests run against the built production preview, not just TypeScript development modules.

- `tests/browser.mjs`: initialization, mouse capture/release, scope, magnification, turret keys, hits and deliberate misses, reload, weather, pause time-freezing, every plate, challenge completion, review, restart and saved preferences.
- `tests/equipment-browser.mjs`: deliberately rejected pointer lock; click firing, F firing, drag without an accidental shot, clickable top-right turrets and readouts, workbench presets/custom inputs, metric conversions, invalid BC rejection, rifle changes and capacities, reticles, local save/reload, in-flight equipment guard, tracer/vapor lifetime and disabling, and compact layout.
- `tests/maps-browser.mjs`: new-player mountain default, range selection, all target buttons, bracket-key selection, turret readouts, farthest-target hits on all three new maps, tracer lifetime, impact versus sound timing, challenge counts, blocked pointer lock, and compact layout.
- `tests/reticles-browser.mjs`: selection, sources, scope view, hit and persistence for the four branded reticles.
- `tests/menu-browser.mjs`: the three main choices; every screen and settings page by keyboard; Escape goes one screen back but does not leave a paused session; picture quality changes the pixels drawn (1.05, 1.4, 1.75 and 2 per CSS pixel on a 2x screen) and shadows their size; volume; the session survives a visit to the main menu; changing range returns to Training; settings saved by 1.0.26122719 load unchanged and nonsense values are ignored.
- `tests/effects-browser.mjs`: each effect alone changes and restores the 1,000 yd solution; bearing; a hit with all effects on; saved settings; compact layout.
- `tests/spread-browser.mjs`: hit chance follows the settings; same dial, different impacts; review parts; an old shot recomputed exactly; replay is not scored; seeds; saved settings. The older suites switch shot spread off because they check exact hits.
- `tests/wind-browser.mjs`: wind unknown by default; the call drives the card; flags differ and move; gusts alone spread shots; a wrong call misses and the review says so; the right call hits. The older suites use steady wind because they check exact hits.
- `tests/mobile-browser.mjs`: real touch events on four emulated phone sizes (844×390, 390×844, 667×375, 375×667): every control on screen, at least 34 px and not overlapping; and at 844×390 aim, pinch, turret tap and hold, STEADY and FIRE with two fingers, a 500 yd hit, review, reload and pausing under a held finger. **Emulated only: no real phone, iPhone browser or frame rate has been tested.** Report: `screenshots/mobile-browser-report.json`; screenshots 12–17.
- `tests/apk-android.mjs`: the real APK on an Android 15 emulator with Android touch input: fills the screen, swipe aims, 500 yd hit, leaving pauses and keeps the session, turning keeps it, Back pauses then leaves, settings survive a restart, only the three expected permissions. Passed four times running on 2026-12-27 and twice more with shot spread added; once with the wind added (60 frames per second); one earlier run lost a swipe, probably under Android's one-time full-screen notice. Its 60 fps is this PC's graphics card, not a phone's. Screenshots 18–19. **No real phone tested, and sound was not checked.**
- All ten browser suites and both Android tests passed on 2026-12-27 with the new menu. The phone suite opens two pages at once: run it alone. Beside another suite, Edge once crashed while loading the page; alone it passed three times running. All five desktop suites passed on 2026-12-26 against the development server in headless Edge. Run at most two at once: the equipment suite has a time-critical step that failed when four ran together.
- Reports: `screenshots/maps-report.json`, `screenshots/browser-report.json` and `screenshots/equipment-browser-report.json`. Browser exceptions and console errors are test failures. Screenshots 01–09 capture the menu, scope, review, rifles, workbench and effects.
- `npm run build` performs strict TypeScript checking and produces `dist/`. A bundle-size advisory is expected because the local bundle includes Three.js and WebAssembly; there are no external solver fetches.

The numerical tests validate timing and geometry; they do not establish real-world ammunition accuracy. Audio is procedural, and browser tests do not judge its subjective realism. MIL-XT outer lettering/layout is approximate. No Applied Ballistics validation has been performed.

## Audio work still pending

A replacement steel sample was generated with Sound, but its local save failed with a folder-access denial before either source file could be written. The sample was not auditioned or bundled. The existing procedural steel sound remains unchanged; sound-delay tests validate scheduling only.

Final map suite also passed against the production build on port 5174 after label spacing changes. Gameplay and equipment regression suites passed against the development server from the new folder, with no browser console errors.

## Campaign mission 1: a shot from a moving cabin (added 2026-12-27)

`tests/mission.test.ts` (skipped when `public/campaign/` is absent), 6 tests:

- **Rules** (`src/mission/ride.ts`): the checks GPT wrote with the level, ported: each window opens and closes on its millisecond, one shot settles a target, a miss or a timeout at the captain fails at once, a hit there wins only when the ride ends, dropped frames cannot skip a result.
- **Moving shooter** (`src/mission/shot.ts`): the bullet is flown by the one ballistics adapter in the cabin's frame, where still air blows backwards at the cabin's speed, and the path is then carried with the cabin. For a cabin at constant velocity this is exact (Galilean relativity). Reference for the result: drag acts along the bullet's velocity through the air, so over the ground the bullet keeps its direction and travels sideways by distance x cabin speed / muzzle velocity (the lag rule, Didion: deflection = wind x (time - distance / muzzle velocity), seen from the other frame). Checked at 15, 50, 90 and 300 m to 1.5 mm, and always less than the cabin itself travels in the flight time. The cabin's 0.3 m/s climb is applied by the same rule, because the solver's wind is horizontal only; checked to 2 mm.
- **Lead**: aimed straight at a walking man, the miss equals the cabin's speed across the line of sight x distance / muzzle velocity, less his speed across it x flight time, within 2% + 6 mm, for all eight targets. The aim solved with that lead hits each of them in the chest; without lead it misses wherever the miss exceeds the body's half width.
- **Late and blocked bullets**: a bullet that arrives after the man has left sight, or that meets a wall first, hits nobody.
- A man is a capsule 1.8 m tall and 0.44 m wide for the bullet; hits are not scored by body part. Town, water and vehicles stop bullets by ray tests against the drawn triangles, in chords of about 5 m (the path bends 0.05 mm over that).

Not modelled in the mission: wind (taken as calm), cabin sway, parallax and focus of the scope at these short distances, the sound of the hit, and the sounds the level's cue sheet describes.

`tests/mission-browser.mjs` plays it in the page: briefing, pause, all eight targets hit by led shots and falling, the win screen, then a second ride with a missed patrolman, a shot at nobody and a missed captain; the win is kept; the range works afterwards; on a phone the buttons fire, zoom, raise the scope and pause, and a drag turns the view. Passed 2026-12-27 in Edge. Not measured: speed on a real phone (the town is 87,000 triangles with 17 textures).

## Phone turrets and focus steps (2026-12-27)

`tests/mobile-browser.mjs`: on five phone sizes the two turrets are on screen, thumb sized, on top and clear of every other control; a drag of 41 px to the right dials 0.3 mil up, 14 px back one click down, 66 px down on the windage turret (which lies on its side) 0.5 mil left, and a resting finger changes nothing. In the scope a tap on the next-plate button swings the rifle onto that plate and back. `tests/scope-browser.mjs`: the parallax knob moves 300 to 400 to 300, from 250 to the next mark either way, and stops at 100.

## The mission's rifle and scope (2026-12-27)

`tests/mission.test.ts`, test 7. Bullet: Sierra #9377, .224 in, 77 gr, G1 BC .362 between 1,700 and 3,000 fps ([Sierra](https://www.sierrabullets.com/?p=15292)); 2,550 fps is Daniel's figure for the 14.5-inch barrel. Checked: the profile is valid, leaves at 2,550 fps 2.6 in under the sight, crosses the line of sight at 100 yards within 2 mm and stays within 6 cm below it from 14 to 89 m. Sight height (2.6 in) and the 100-yard zero are assumptions. Spin drift is left out for this bullet (no published length).

Scope: Trijicon Credo 1-8x28 MRAD segmented circle (CR828-C-2900032), 105.8 ft at 1x and 13.2 ft at 8x at 100 yards ([Trijicon](https://www.trijicon.com/products/details/cr828-c-2900032); the figures as listed by retailers); both ends are reproduced exactly and the eyepiece circle shows exactly that field. In between a power law is assumed. The reticle's dimensions are not Trijicon's: none were found.

## Men in the world all ride (2026-12-27)

Each man has a route for the whole 180 s (`path` in the scene data, written by `tools/routes.mjs`): a waiting spot, the level's own line in his window, and where he goes after. The spots were found with ray tests against the town's own triangles from the cabin's eye every 2 s: hidden means none of three rays (feet, belt, head) reaches him. `tests/mission.test.ts`: every route covers the ride, matches the level's line in the window within 2 cm, and never moves a man faster than 6.2 m/s on foot or 4 m/s on a boat or cable car; a hit before the window counts, a hit after it does not, and a miss with the first shot still settles him; the patrol boat is 175 to 195 m away when its window opens, where the 100-yard zero is 5 to 13 cm low. Seen in screenshots: the roof sentry behind his chimney at 6 s and stepping out at 11 s. Not measured: that no part of a waiting man shows at every instant between the 2 s samples.
