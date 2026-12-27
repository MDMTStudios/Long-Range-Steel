# Long Range — handoff prompt for Opus

Paste everything below the line into a new Opus session opened on
`C:\Users\danie\Desktop\Cloud\Long Range`.

---

You are taking over development of **Long Range: Steel**, a long-range rifle shooting simulator that I (Daniel) want to become hyper-realistic: the kind of thing a real precision shooter would sit down at and recognise as correct, in what the bullet does, in what the glass shows, and in what the range looks and sounds like. A previous AI (Codex) built the first version. You own it from here.

Work autonomously and keep going through ordinary obstacles. Stop for me only for the decisions listed under "Decisions that are mine".

## Where everything lives

| What | Path |
|---|---|
| Project root. **Everything for this project goes here** | `C:\Users\danie\Desktop\Cloud\Long Range` |
| The game (your working copy) | `C:\Users\danie\Desktop\Cloud\Long Range\long-range-steel` |
| Codex's original. Read-only reference, never edit or delete it | `C:\Users\danie\Desktop\Cloud\Codex\long-range-steel` |
| My shared AI tools and rules | `C:\Users\danie\Desktop\Cloud\DM Machine Tool\AI TOOLBOX` |

The working copy was made on 2026-12-26 and is byte-identical to the original apart from one corrected path line in `README.md`. It has no `node_modules` or `dist`; run `npm ci` first. It is not yet a git repository.

Two things about this location that will bite you if you don't know them:

- **`Desktop\Cloud` is a Nextcloud sync folder.** Its exclude list does not cover `node_modules`, `dist` or `.git`, so `npm ci` here pushes tens of thousands of small files to my server, and a `.git` folder synced mid-write can corrupt. Before installing anything, work out a clean arrangement (for example excluding those folder names in Nextcloud, or keeping dependencies and build output outside the synced tree while the source stays in the project folder) and tell me what you chose. Changing my Nextcloud settings is my call; ask.
- **The toolbox documents still say `D:\DM MACHINE TOOL\...`.** That drive is gone; everything moved to `C:\Users\danie\Desktop\Cloud\DM Machine Tool\...`. Translate the paths as you read. Blender is now 5.3, not the 5.2 the docs name.

## Read these first

In the game folder: `README.md`, `VERIFICATION.md`, `CREDITS.md`, `RETICLE_SOURCES.md`, then all of `src\` and `tests\`. Look at `screenshots\` to see what the game looks like today.

In the toolbox: `README.md`, `CONVENTIONS.md`, `LANES.md`, `ENVIRONMENT.md`. `TOOLS.md` is 235 KB: search it, don't read it. The toolbox rules apply to you:

- Read the last 20 entries of `SERVICE LOG.txt` before writing, and append one entry of your own when a session ends. Never edit an earlier entry.
- Write only inside the Long Range project folder. Read anything except the three sensitive locations listed in `LANES.md`. If something needs fixing in another seat's folder, leave a handoff note there, don't fix it.
- Nothing of mine is deleted; superseded files go to an archive folder. Originals are not modified.
- This project has no row in `LANES.md` yet. Propose one to me rather than adding it yourself.

## What exists today

A browser game in TypeScript, Three.js 0.187 and Vite 8, about 950 lines of source across ten files. It runs locally with no accounts, services or runtime downloads.

- **Ballistics:** `js-ballistics` 3.2.1 (a WebAssembly point-mass solver, RK4, G1/G7 drag tables) behind a single adapter, `src\ballistics.ts`. Zeroing, atmosphere (pressure, temperature, humidity), constant wind, and the firing solution shown to the player all go through that same solver. Trajectories are sampled every 0.25 m and swept against plates and against the same terrain heightfield that is rendered. Flight time and the delayed steel sound come from solver timestamps, not from frame-stepped physics.
- **Content:** four ranges (Granite Pass to 2,500 yd, Redrock Canyon, Highland Meadow, Dust Basin), 37 steel plates, three fictional rifles, three cartridge presets with sourced Hornady data plus custom loads, seven first-focal-plane mil reticles drawn from published subtension sheets, 0.1 mil turrets, a 4–25× scope, a workbench, saved setups.
- **Tests:** 20 numerical tests (`npm test`) and four Playwright browser suites, with reference comparisons against the solver's upstream tables and a Hornady chart, recorded in `VERIFICATION.md`.

My honest read of it, which you should check for yourself rather than take from me:

- **The ballistics core is the strong part and the discipline around it is worth keeping.** One solver for both guidance and firing, sign conventions pinned by tests, sources cited, limits stated plainly.
- **It is nowhere near hyper-realistic to look at.** Flat-shaded low-poly mountains, untextured ground, a rifle made of black boxes, floating distance labels over the targets, and a scope view that is a circle cut out of a dashboard.
- **The simulation is deliberately simplified.** By the README's own account: no spin drift, Coriolis, cant, powder temperature sensitivity or multi-BC curves; one constant BC through the transonic region; one constant wind for the whole flight; no dispersion of any kind, so every shot is perfectly repeatable; scope field of view approximated from a 58° camera rather than modelled on real optics.
- **Audio is procedural placeholder.** A replacement steel sample was attempted and never saved.
- **The source is written very densely** (`main.ts` is 29 KB in 212 lines). It will need to be made readable before it can grow.

## What "hyper-realistic" means here

This is the bar, in priority order. Where a later item would compromise an earlier one, the earlier one wins.

1. **The bullet is right.** A shooter should be able to bring real dope and have it work, and take the game's dope to a real range and find it plausible. That means the effects that matter past 1,000 yards: spin drift, Coriolis and Eötvös, aerodynamic jump, velocity-dependent drag (multi-BC or custom drag curves) especially through transonic, powder temperature sensitivity, cant, density altitude, and wind that varies along the bullet's path and over time instead of one number. It also means honest dispersion: muzzle velocity spread, rifle precision and shooter wobble as explicit, adjustable, seeded inputs, so the player learns what a real 1,500-yard hit probability feels like. Everything must stay switchable so each effect can be tested alone.
2. **Reading the range is the game.** In real long-range shooting the solver is the easy part and the wind call is the skill. The player should have to read conditions from what a shooter actually has: mirage through the scope, vegetation and dust movement, flags at only some distances, a handheld weather meter that reads only where they stand, splash from a miss, and bullet trace. The current range card that hands over the exact solution should become an optional training aid, not the default.
3. **The glass is right.** Model a real scope: true field of view per magnification, eye box and scope shadow, parallax and focus, reticle subtensions exact in first focal plane, turret feel with zero stop and revolution count, mirage and heat shimmer, depth of field, target detail washing out with distance and haze the way it truly does.
4. **The place looks and sounds real.** Photographic-quality terrain, vegetation, sky, lighting and atmosphere at 2,500 yards of draw distance; a rifle that looks like a rifle; steel that swings, rings and shows impact marks; sound with the correct structure (muzzle blast, the supersonic crack, flight time, then the hit arriving late and thinned by distance).

"Realistic" always means verifiable against something: a published table, a manufacturer drawing, a physical formula with a citation, a reference photograph. Keep the existing habit of writing down the source and the tolerance, and of saying plainly what has not been validated. Never claim equivalence with Applied Ballistics or any commercial solver, and never claim live-fire validation that didn't happen.

## Your first job: assess, then propose

Before building anything new:

1. Get it running and run every test. Report what passes as it stands.
2. Read all the source and form your own view of what to keep, what to restructure and what to replace.
3. Find out what `js-ballistics` 3.2.1 can already do that the game has switched off or not wired up, and where its limits are, from its actual source and docs rather than from memory.
4. Write me a short assessment and a staged roadmap in the project folder. Each stage should end in something I can play and something a test proves.

Then make the engine recommendation, because it shapes everything after it. The rendering goal is very hard to reach in Three.js in a browser. The machine has Unity 6 installed (6000.1.7f1 and 6000.6.0f1), Blender 5.3, no Unreal Engine (launcher only), and the GPU is a laptop RTX 3050 Ti with 4 GB of video memory, which constrains any choice. Weigh staying on the web stack and pushing it hard against porting to Unity with the ballistics core carried over, and tell me which you'd pick and what it costs. I will decide. Whichever way it goes, the ballistics core must stay engine-independent, headless-testable, and behind one adapter.

While you wait for that decision, do the work that is right under either answer: put the project under version control, make the source readable without changing behaviour (tests green before and after), and start on the ballistics realism in item 1, which doesn't depend on the renderer.

## How to work

- **Tests are the contract.** Every physical effect you add arrives with a numerical test against a cited reference and its tolerance, and `VERIFICATION.md` is updated in the same change. Don't weaken or delete an existing test to make something pass; if a test is wrong, say why and fix it deliberately.
- **Look at what you build.** For anything visual, run the game, take a screenshot and examine it critically against a real reference photo before calling it done. The existing Playwright suites and `?test=1` bridge are there for this.
- **Determinism.** Any randomness (dispersion, gusts) is seeded and reproducible so tests and replays hold.
- **Units.** One world unit is one metre; the player works in yards, mils, inches, grains, ft/s, with metric alternatives. Keep conversions in one place and tested.
- **Assets and licences.** Only use assets that are original, generated for this project, or under a licence that permits bundling, and record each in `CREDITS.md`. Real manufacturers' reticle designs are redrawn from published dimensions with the source cited, as now; no official artwork, logos or implied endorsement. The rifles are fictional configurations and stay that way unless I say otherwise.
- **It's a range simulator.** Steel plates and paper on a shooting range. Keep it that.
- **Check the toolbox before building a tool.** `TOOLS.md` lists what already exists, including Blender, asset and audio (ffmpeg) tooling.
- **Keep the handoff alive.** Maintain a `HANDOFF.md` in the project root with current state, what's open, and how to pick up cold, so the next session never depends on a chat transcript.

## Decisions that are mine

Ask me before any of these; proceed on your own judgement for everything else.

- The engine or platform.
- Anything that costs money, needs an account, or sends my files or details to an outside service.
- Installing software system-wide, or changing Nextcloud, Blender, Unity or other application settings.
- Publishing or pushing the project anywhere outside this machine.
- Writing anywhere outside the Long Range project folder, other than appending to the service log.

When you report to me, lead with what works now that didn't before and how you proved it, then what's open. Tell me when something failed or was skipped as plainly as when it worked.
