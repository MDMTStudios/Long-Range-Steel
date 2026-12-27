# Long Range: handoff

Updated 2026-12-27 by Claude Opus 5.6. Read this first, then `ASSESSMENT AND ROADMAP.md`. The brief is `OPUS HANDOFF PROMPT.md`.

## State

- **Decided by Daniel 2026-12-27: stay on the web, and support phones.** Unity is off the table.
- The game runs on desktop and, in an emulated phone browser, by touch. 77 numerical tests, the build, ten browser suites and two Android tests pass.
- **Two line-by-line reviews and custom rifles are done (2026-12-27).** `src\drag.ts` reads a bullet's own drag curve; the workbench has the rifle *My own rifle*. The wind call now includes its head or tail part (`windConditions`), without which far plates to the side were missed. The app needs no key to update.
- **Stage 4 is done (2026-12-27):** `src\optics.ts` (eye box, parallax, turns, zero stop; no rendering), `src\eyepiece.ts` (draws blur and shadow), Granite Pass in `src\alpine-ground.ts` (shape, shared with the bullet) and `src\alpine.ts` (look), `src\noise.ts`. All generated, no downloads. The other ranges keep the old scenery in `src\scene.ts` until stage 7. `tests\scope-browser.mjs` measures the picture.
- **Stage 3 is done (2026-12-27):** `src\wind.ts` (one seeded wind field for bullet, flags and meter), wind call and three wind modes in `src\main.ts`, flags in `src\scene.ts`. **The default wind is now unknown**; tests that need exact hits choose `steady`.
- **Stage 2 is done (2026-12-27):** `src\dispersion.ts` (seeded spread, wobble, hit chance), `src\shots.ts` (shot records, replay, breakdown of a miss). `?seed=5` in the address fixes the session's seed.
- Added 2026-12-27: `src\touch.ts` (all touch input), phone layout at the end of `src\style.css` under `body.touch`, true scope field on phones (`trueField`, `eyepieceZoom` in `src\ballistics.ts`), eyepiece-only rendering and automatic resolution in `src\scene.ts`, icons and manifest in `public\`.
- **Daniel wants an APK (2026-12-27).** `LongRangeSteel.apk` is built by `long-range-steel\android\build.mjs` without Gradle or downloads, and passes `tests\apk-android.mjs` on an emulator.
- **New main menu (2026-12-27):** Campaign (placeholder), Training, Settings with six pages. Screens are sections in `src\main.ts`, shown by `data-screen` on `#menu`. The plan and Daniel's open choices are in `CAMPAIGN PLAN.md`. The app also installs a waiting update on the main menu.
- **Never tried on a real phone.** Frame rate, feel and sound are unknown.
- Added 2026-12-26: spin drift, aerodynamic jump, Earth rotation, BC by speed, powder temperature and cant, in `src\effects.ts` and `src\ballistics.ts`. The first four are on by default, with switches in the menu under Ballistic effects. Details and references: `long-range-steel\VERIFICATION.md`.
- Fixed: guidance failed on angled lanes in strong wind.
- **Git (2026-12-27):** repository `MDMTStudios/Long-Range-Steel`; git data is in `.local~\git` so that it does not sync. **Public since 2026-12-27, whole history included, by Daniel's decision**: anything committed can be read by anyone, so nothing private may be committed. Versions are `1.0.` + year, day of the year, hour, minute (UTC), since 2026-12-27; before that, the hour. Release with `node release/release.mjs "What changed"` after commit and push; installed apps update themselves without a key. Never put a key in the code.
- The untouched original is `C:\Users\danie\Desktop\Cloud\Codex\long-range-steel`; compare against it to see every change.

## Where things are

`.local~\` holds everything that must not sync. Nextcloud ignores names ending in `~`; checked on 2026-12-26 with a test file and the client's log. No Nextcloud setting was changed.

| Path | What |
|---|---|
| `.local~\deps\` | copies of `package.json` and `package-lock.json`, and the real `node_modules` |
| `long-range-steel\node_modules` | a link (junction) to it. Nextcloud does not follow it |
| `.local~\signing\` | **keep:** the APK signing key and its password. Without it, updates need an uninstall first, which loses saved settings. Not synced, so not backed up |
| `.local~\git\` | **keep:** the git data; the small `.git` file in the project root points to it. Commits use GitHub's no-reply address |
| `.local~\apk\` | APK build files; disposable |
| `.local~\dist\` | build output |
| `.local~\baseline-run\`, `after\`, `codex-check\` | today's test logs, screenshots and the comparison with Codex's code; disposable |

**Never run `npm ci` or `npm install` inside `long-range-steel\`.** npm replaces the link with real files, and they sync. `CLAUDE.md`, and the message in `Start-game.cmd`, still say to run it there. To reinstall: copy both package files to `.local~\deps\`, run `npm ci` there, and if the link is missing run `mklink /J node_modules ..\.local~\deps\node_modules` in `long-range-steel\` from a Command Prompt.

## Commands (in `long-range-steel\`)

```
npm run dev -- --port 5173 --strictPort
npm test
npx tsc --noEmit
npx vite build --outDir ../.local~/dist --emptyOutDir     # "npm run build" would write into the synced folder
node tests/effects-browser.mjs                            # and browser, equipment-, maps-, reticles-, spread-, wind-, mobile-browser
```

Browser suites need the dev server, `BROWSER_CHANNEL=msedge`, and `TEST_URL` if the port is not 5173. They write to `screenshots\` under the current folder. Run at most two at once.

**Check what is on port 5173 first.** On 2026-12-26 an older server for Codex's copy was running there, and tests aimed at it passed without touching this copy.

## Open

1. **Daniel:** a try of the APK on his own phone: speed (menu, Show speed), heat, feel and sound.
2. **Daniel:** not done, because auto mode blocked it on 2026-12-26:
   - correcting the `npm ci` lines in `CLAUDE.md` and `Start-game.cmd`, pointing `npm run build` and `preview` at `.local~\dist`, and a `Setup.cmd` that does the reinstall steps above
3. Make the source readable without changing behaviour. It touches every line, so do it in its own commit.
4. Next: roadmap stage 5, or stage 1's leftovers (cant control, transonic drag curves). Whether wind reading is too hard or too easy needs Daniel's play; **Changes and gusts** adjusts it.
5. Real bullet lengths and real dope. Current lengths are estimates.
6. Done: LGPL notice for `bclibc`.
7. A row for `LANES.md`, proposed to Daniel, not added:

   | Seat | Works in | Only this seat writes | Its task list |
   |---|---|---|---|
   | **LONG RANGE** | `C:\Users\danie\Desktop\Cloud\Long Range\` | the shooting simulator's code, assets, tests and handoff docs | none; open items go in `HANDOFF.md` |

## Traps

- Browsers send no `click` for a second finger. Anything used while another thumb is down must act on pointer events (see `touch.ts`).
- In the browser tests, a DevTools `touchEnd` lists the fingers being lifted, not the ones that stay.

- Do not edit `src\` while browser suites run: the dev server reloads the page and they fail.
- Granite Pass's ground may only dip below `valleyFloor`; anything higher can hide a plate. `maps.test.ts` checks it.
- Headless Edge picks the slow Intel graphics unless started with `--force_high_performance_gpu`.
- `DragModelMultiBC` writes into the drag table it is given. Always pass a copy.
- The solver's `Vacuum` atmosphere hangs.
- Spin drift is silently zero unless both twist and bullet length are given.
- Wind bearings describe where the air is going, not where it comes from.
- The campaign's files in `long-range-steel\public\campaign\` are ignored by git and left out of the app unless `LRS_CAMPAIGN=1`. `npm run build` and the dev server do include them. Never publish them without Daniel's word.
- In the mission, run the ride's clock (`__mission.freeze()`) to a stop before aiming and firing in a test: the cabin moves 3 mm every millisecond.

## 2026-12-27, later: campaign mission 1, phone turrets, focus steps

- **Daniel's decisions:** the campaign is GPT's *Ferry Nine*; only mission 1 for now; the targets are people (this lifts the brief's "steel plates and paper" rule for the campaign, not for Training).
- **Built, committed locally, not pushed, not released:** mission 1 *Dead Air* (`src/mission/ride.ts` rules, `shot.ts` bullet from the moving cabin, `play.ts` scene and controls), the Campaign screen, phone turrets drawn from behind and dialled by dragging (`src/knob.ts`), parallax in steps of 100 yards. See `CAMPAIGN PLAN.md`, `long-range-steel\README.md` and `VERIFICATION.md`.
- **Checked:** 83 numerical tests, type check, production build, and all eleven browser suites in Edge. Not checked: anything on a real phone; the Android app was not rebuilt.
- **Open with Daniel:** may the campaign's files be published (the app on his phone cannot have the mission otherwise); a real recording of a bullet on steel for the plate sound (none found with a usable licence that is clearly a rifle on a hanging plate: he records one, or approves a stopgap download from Freesound, candidates 43379 CC BY 3.0 and 372185 CC0).
- **2026-12-27, Daniel: "Publish with campaign".** Releases are built with `LRS_CAMPAIGN=1`, so the app carries the campaign's files; they are still not in the repository.
- **2026-12-27, Daniel:** mission 1's rifle is a 14.5-inch AR-15, 77 gr SMK at 2,550 fps, Trijicon 1-8x (`src/mission/rifle.ts`; a real rifle and scope by name, his choice, for the campaign only). Touch aiming is never inverted: left is left, right is right.

## 2026-12-27, evening: men in cover, Credo, side windage turret

Committed locally, **not pushed, not released** (the last release, v1.0.263612030, predates the issued rifle too):
- Mission: every man is in the world for the whole ride and walks out of cover (`positionAt`/`motionAt` in `shot.ts`, routes from `tools/routes.mjs`, one figure each, `ride.strike` for a hit outside the window). Patrol boat at z -180 (about 180 m). Scope is the Trijicon Credo 1-8x28 MRAD (105.8 / 13.2 ft); reticle sizes still this project's own.
- Phone: windage turret on its side at the right of the scope, level with the reticle (drag up = right); elevation centred over the reticle on every size; the two note lines under the solution are hidden on phones; the plate buttons lay the rifle on the plate when in the scope (that was why they seemed dead in Plate Challenge).
- `public/campaign` is not in git: the scene data there (boat distance, routes) exists only on this machine and in a release built with `LRS_CAMPAIGN=1`.
- Open: steel hit recording (Daniel records one, or approves a Freesound download); real-phone check of the mission; S1's roof has no lasting cover, so he paces between two chimneys and is in view for stretches outside his window.

- Later the same evening: the Training screen is cut down to range, mode and ENTER; wind and weather moved to a new Settings page (Conditions), the rifle button lives in Settings only, and the workbench returns to Training when opened from there. Browser suites use `wind()` and `equip()` from `tests/menu.mjs`. The two APK tests were edited to match but not run. Committed locally, not released.
