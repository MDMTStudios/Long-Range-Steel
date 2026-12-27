# Long Range: Steel

A shooting range for desktop and phone browsers, built with TypeScript, Three.js and Vite. No paid services, accounts or runtime downloads.

## Run

Install Node.js 22.12+ (tested with 24.24). Open a terminal in this folder:

```sh
npm ci
npm run dev -- --port 5173 --strictPort
```

Open **http://127.0.0.1:5173/** and keep the terminal open. Windows users can double-click **Start-game.cmd** after installing dependencies. That launcher resolves the game folder automatically.

```sh
npm run build
npm run preview -- --port 5173 --strictPort
npm test
```

For the production preview, stop the development server first or use another port.

## Ranges

The main menu offers **Campaign** (in preparation), **Training** and **Settings**. The Training screen asks only for the range and the mode (free practice or plate challenge) and has one button to enter; everything else is in Settings (Daniel, 2026-12-27). Settings has pages for rifles, conditions (wind and weather of the training range), graphics, sound, realism, controls and DLC; DLC will list campaigns to download and delete, and is empty for now. Settings open from a paused session too, and going to the main menu keeps the session.

Choose a range under Training or on the pause menu. Changing ranges starts a fresh session and keeps your equipment and preferences. The chosen range persists locally.

| Range | Targets | Distance |
|---|---:|---|
| Granite Pass | 12 | 300–2,500 yd |
| Redrock Canyon | 10 | 200–1,500 yd |
| Highland Meadow | 10 | 100–1,200 yd |
| Dust Basin | 5 | 100–1,000 yd |

Granite Pass is the default for new players, a glacial valley between granite walls with forest, meadow and boulders, and a 66-inch square plate at exactly 2,500 yards. It was rebuilt on 2026-12-27; the other three ranges still have the earlier, simpler scenery. Open `http://127.0.0.1:5173/?map=mountain` to go straight to it.

## Play

- **Enter the Range**, then **Space** or right-click to scope. Wheel changes magnification from 5× to 25×.
- Mouse aims when captured. When capture is unavailable, **drag to aim, click to fire**, or press **F**. Dragging does not fire. The on-screen FIRE button also works.
- **The scope behaves like a 5-25x56.** Turn the **parallax** knob with **Q / E** (or − / +) until the plate is sharp: at the wrong setting the picture blurs and the reticle shifts over the target as your head moves. Swinging fast or firing moves your eye out of place and a black crescent or ring appears; it settles by itself. **Eye position** in the pause menu switches head movement off; focus blur stays.
- **Shift** steadies the hold; sway can be disabled in Settings, Realism.
- **Shot spread** (Settings, Realism) gives each shot its own velocity and rifle error. Set the velocity SD, the average five-shot group and the wobble there, or switch it off for perfectly repeatable shots.
- The range card shows the **hit chance** with the solution dialled, centred and held steady. It assumes your wind call is right and the range exact, so it is the best case. On a phone the card shows only the elevation and windage to dial; the hit chance and the per-mph line are left off (Daniel, 2026-12-27).
- **The wind is yours to read.** By default it is unknown, differs along the range and gusts. The card shows a meter that reads only where you stand. Orange flags stand at about a third to half of the distances: they point where the air goes and stand out about 4 degrees per mph. Set **your wind call** with **N / M** or the card's **− / +**, or press **B** (or click the meter) to copy the meter. The call is the part of the wind that blows across the range; copying the meter also takes over its head or tail part, shown under the call, which matters for plates far to the side. The card's elevation and windage follow it, and it also says what being 1 mph wrong costs at that plate.
- **Wind** in the menu has three settings: *Unknown*, *Your average* (you set speed and direction; it still changes and gusts), and *Steady and known* (an even wind and an exact card, for practice). **Changes and gusts** sets how much it varies.
- In the review, **,** and **.** step through every shot of the session and **P** replays one at half speed through the scope. The review splits each shot's distance from the plate's centre into your aim, misjudged wind, unsteady hold, rifle and velocity.
- **↑ / ↓** dial elevation; **← / →** dial windage. Each click is **0.1 mil**. Elevation has a **zero stop** 0.5 mil below zero and shows which 12 mil turn it is on. It goes up to +100 mil, far more than a real scope, so that the 2,500 yd plate can be dialled; windage is ±30 mil. The top-right panel always shows both settings and has clickable controls. Positive elevation is up; positive windage is right. **Z** resets both.
- **R** reloads after the bolt finishes cycling. **1–9** select the first nine plates; **[ / ]** select the previous/next plate. Every plate is also clickable on the range card. Selection never moves your aim. **I/J/K/L** provide fine aim.
- **C** opens equipment. **V** toggles last-shot review and the full trajectory. **H** hides the range card. **Escape** pauses and releases the mouse.
- Wind and atmosphere can be edited between completed shots. Optional visual tracer and vapor trail switches are in Settings, Realism. Full-trajectory review is off by default.

### On a phone or tablet

Touch controls appear at the first touch; landscape gives the best view.

- Drag anywhere on the range to aim. Through the scope the picture moves half as far as the finger. Touching the range never fires.
- Hold **STEADY** with one thumb and tap **FIRE** with the other. **SCOPE**, **RELOAD** and **REVIEW** have their own buttons; **‹ ›** choose the plate shown on the card.
- **− / +** on the card change your wind call; tap **METER** to use its reading.
- **FOCUS − / +** is the parallax knob. It moves in steps of 100 yards, from 100 to infinity; hold it to turn faster.
- Pinch, or **+ / −**, changes magnification.
- In the scope the **‹ ›** plate buttons (and the bracket keys) lay the rifle on the plate they choose; the turrets stay as dialled.
- The **turrets** are drawn as you see them from behind the rifle: elevation stands on top of the scope picture, centred over the reticle's upright line; windage lies on its side at the right of the scope, level with the reticle's cross line. Drag the elevation turret right to dial up, left to dial down; drag the windage turret up to dial right, down to dial left (the near face moves with your finger). 13 pixels of finger travel is one 0.1 mil click. The number at the white index line is the setting; a short line under it marks each full turn.
- Equipment is on the pause menu. The game goes full screen where the browser allows it (not on iPhones).

The resolution drops in steps when the game stays under 30 frames a second. That is the *Automatic* picture quality; *Low*, *Medium* and *High* in Settings, Graphics keep a fixed resolution, and shadows have their own setting. **Show speed** there displays frames per second.

### Android app

`..\LongRangeSteel.apk` is the whole game as an Android app (Android 9 or later). It works offline; the network is used only for updates. Copy it to the phone, open it, and allow installing from that source when Android asks. Back pauses; Back again leaves.

```sh
node android/build.mjs        # builds ..\LongRangeSteel.apk; needs the Android SDK (build-tools 36, platform 36) and a JDK
node tests/apk-android.mjs    # plays the installed APK on a running emulator (ANDROID_SERIAL, default emulator-5580)
```

**Updates:** releases are in the repository `MDMTStudios/Long-Range-Steel`. No key or account is needed. The app looks for a new release when it opens (at most every six hours), downloads it, checks it, and installs it on the main menu before you begin, after a notice (Android closes the game; open it again), or when you leave the game with no shots in the session, or when you tap INSTALL NOW. Android asks once for permission to install; before Android 12 it asks every time.

```sh
node tests/apk-update.mjs                 # a real self-update on a running emulator, against a stand-in for GitHub
```

`MainActivity.java` shows the web build in Android's WebView; `Updater.java` is the updater. Updates install over the old version only if signed with the same key. That key is not in the repository; `android/build.mjs` makes a new one if it finds none.

## Campaign

**Ferry Nine**, mission 1, *Dead Air*: a three-minute gondola ride above a harbor. Everyone is in the town for the whole ride: seven patrolmen wait in cover, step out for two to four seconds and go back in, or ride a boat or a cable car in the open (optional; only the first shot at each counts; one hit before he steps fully out counts too). The patrol boat runs about 180 m out. Captain Sorn comes out of the arcade at the upper station (miss him, or let him pass, and the mission fails). Story, scene, figures, timing and rules were made with GPT; the play, the bullet and the tests are in `src/mission/`. The routes to and from cover are written into the scene data by `tools/routes.mjs`.

- The targets are people. That is Daniel's decision of 2026-12-27 for the campaign; Training stays steel.
- **The rifle is issued** (Daniel, 2026-12-27): a 14.5-inch AR-15, 77 gr Sierra MatchKing at 2,550 fps, a Trijicon Credo 1-8x28 with the MRAD segmented circle, zeroed at 100 yards, self-loading. Its numbers and their sources are in `src/mission/rifle.ts`. The reticle is a red segmented circle with a centre dot and mil marks; its sizes are this project's own, because no manufacturer's sheet was found.
- The bullet is flown by the same adapter as on the range, from a cabin moving at 3 m/s: it keeps the cabin's speed, so a shot needs lead for the cabin and for the man's walk. Distances are 14 to 89 m.
- The campaign's files (about 14 MB) live in `public/campaign/`, which git ignores, and `android/build.mjs` leaves them out of the app unless `LRS_CAMPAIGN=1` is set. Without them the mission says so and returns to the menu. Missions 2 to 10 have a story only.
- Desktop: mouse to aim, left button to fire, right button or Q for the scope, wheel for its power, Esc to pause. Phone: drag to aim (left is left, right is right), SCOPE, − / +, FIRE.

## Equipment

The workbench is accessible from **Rifle / Cartridge / Reticle** on the menu, the EQUIPMENT button, or **C** during play.

Three fictional rifle configurations, and one to name yourself, have different geometry, finishes, magazine capacities, bolt-cycle timing and recoil feedback: LR-01 Range Bolt, LR-02 Precision Chassis and LR-03 Heavy Magnum. These are game configurations, not replicas or a firearm/cartridge compatibility catalogue. Chambering is independently configurable. The entered muzzle velocity is used directly; switching the rifle model does not secretly change velocity.

Cartridge presets: .308 Win / 168 gr ELD Match, 6.5 Creedmoor / 140 gr ELD Match, and .300 Win Mag / 195 gr ELD Match. Custom fields include name, muzzle velocity, bullet diameter, bullet weight, BC with G1 or G7, sight height, and zero range. Velocity, diameter and weight accept imperial or metric units; internal profile storage uses ft/s, inches and grains. Exact preset values survive unit switches.

**Your own rifle.** Choose **My own rifle**, give it a name, and enter your load. Under **Drag** pick one of three:

- **BC, G7** or **BC, G1**: the figure from the bullet's maker.
- **My drag curve**: the bullet's own Cd at each Mach number. Paste it or press **OPEN A FILE**: one `Mach Cd` pair per line, separated by spaces, tabs, commas or semicolons; headings are skipped, and Lapua `.drg` files with Cd first are recognised. It needs 5 to 500 points, from Mach 0.8 or lower up to the speed at the muzzle, and is held level beyond its ends. No BC is used then: weight and diameter give the sectional density, so both must be right.

**Barrel twist** and **bullet length** are optional. With both, spin drift and aerodynamic jump work for your bullet; use a minus sign for left-hand twist. Your setups stay on your device.

Use a BC that matches the chosen drag model. Input bounds reject empty, nonfinite and out-of-range values. Applying a setup establishes its zero in standard, wind-free conditions, resets turrets and loads a fresh magazine. Shots and reloads must finish before applying changes. Up to 20 named setups can be saved locally; the active setup and preferences also persist. Applying a setup preserves session scoring.

Reticles: four more redrawn from published sheets (Vortex EBR-7C, Leupold PR2-MIL, Athlon APRS6, Nightforce MIL-R), plus **Nightforce MIL-XT style**, **Classic Mil-Dot**, and **Fine Mil Cross**. All use first focal plane angular scaling. The MIL-XT-style vector rendering uses the published 0.05 mil center dot, 0.2 mil holds and dotted tree; it is an approximation of the design and lettering, not an official Nightforce asset.

## Ballistics and effects

**js-ballistics 3.2.1**, ISC, supplies the bundled WebAssembly point-mass engine with RK4 integration and G1/G7 drag tables. It has no declared runtime dependencies. No authorized Applied Ballistics SDK/data was supplied or available in this project; this is not Applied Ballistics and no equivalence is claimed.

`src/ballistics.ts` is the replaceable adapter. Profile inputs feed `Ammo`, `DragModel`, `Weapon`, `Atmo`, `Wind` and `Shot`. Zero uses `setWeaponZero`; both gameplay and guidance use `Calculator.fire`. Atmosphere includes station pressure, temperature and relative humidity. Zero stays fixed as weather changes. Spin drift, aerodynamic jump, Earth rotation and BC by speed are separate switches under **Ballistic effects** in the menu, on by default; powder temperature is a rate that starts at 0 (`src/effects.ts`). The rifle is sighted in for its own spin drift at the zero range. Cant is supported and tested in the adapter but has no control yet.

One world unit is one meter. Solver distance/height/windage are converted to world downrange/up/right with yaw rotation. Wind controls describe **air travel**: 0° downrange, 90° right, 180° toward the shooter, 270° left. Tests verify the signs, including the package's `directionFrom` argument behavior.

Trajectories are sampled every 0.25 m. Plate-plane intersections sweep every segment; terrain checks subdivide to at most 0.1 m and intersect the same triangular heightfield (2 m grid in Dust Basin, 4 m on the larger maps) that is rendered. Beyond 1,000 m to the side or 2,720 m out on Granite Pass the picture uses a coarser grid, so dust there can appear up to about a metre off the drawn ground. Flight playback and events use solver timestamps, not rendering-step physics. Recoil affects only the camera and model after the trajectory is fixed.

Tracer heads, their short tails and vapor sprites sample that same path, stop at impact and fade. They are optional visual aids, not a claim that the preset ammunition contains tracer composition or that vapor is atmospherically simulated. Steel audio occurs at solver flight time plus impact distance / temperature-adjusted sound speed. Sounds and scenery are original procedural assets.

Weight and diameter are passed to the solver. With a fixed BC, changing them alone does not independently change point-mass aerodynamic drop; BC already represents the projectile's deceleration relationship. Weight also drives calculated energy and visual recoil. Length and twist are known only for the three preset bullets, and the lengths are estimates; other bullets fly without spin effects.

## Verification and limitations

See **VERIFICATION.md** for numerical reference cases and browser checks; **CREDITS.md** records data and asset sources. Browser screenshots and JSON reports are in `screenshots/`.

This is a game and limited point-mass simulation, not real-world firing validation. The BC steps stop at Mach 1.75, so the lowest one is used from there down, including through transonic speeds; actual BCs, velocities and conditions vary. Very slow custom profiles may not reach distant plates: their genuine partial path still produces the earlier terrain impact, and unreachable guidance shows unavailable. Impossible zero combinations are rejected before replacing the active profile.

The eyepiece shows the field of view of a real 5-25x56 scope on desktop and phone (see VERIFICATION.md). Rifle handling, recoil amplitude, vapor and tracer appearance are authored feedback. Distant scenery is procedural rather than photorealistic. The bundled Three.js and solver produce a build-size warning, not a build failure.

## Browser tests

Start the server, then run:

```sh
npx playwright install chromium
npm run test:browser
node tests/menu-browser.mjs
node tests/equipment-browser.mjs
node tests/maps-browser.mjs
node tests/mobile-browser.mjs
node tests/wind-browser.mjs
node tests/scope-browser.mjs
```

Alternatively use an installed Edge browser on Windows:

```powershell
$env:BROWSER_CHANNEL = "msedge"
npm run test:browser
node tests/equipment-browser.mjs
node tests/maps-browser.mjs
```

The optional `?test=1` URL enables an integration-test bridge. Normal play exposes no aim-setting helper. Tests use isolated browser profiles and do not change your browser preferences.
