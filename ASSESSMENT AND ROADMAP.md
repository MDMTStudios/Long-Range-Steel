# Long Range: assessment and roadmap

2026-12-26, updated 2026-12-27, Claude Opus 5.6

## Decided: stay on the web, and play on phones too

Daniel, 2026-12-27. One web game serves desktop and phone; on Android it is packaged as an APK. The earlier Unity recommendation and its reasons are in `archive\ASSESSMENT AND ROADMAP 2026-12-26.md`.

What that means for the work:

- One set of ballistics and tests serves both, and there is no engine licence.
- Scenery has to be built in Three.js within a phone's limits. Expect good, not photographic; desktop can carry more detail than phones.
- Every new feature needs a touch control and a phone layout, checked by `tests\mobile-browser.mjs`.

## What I found

**Tests as received:** all passed. 26 numerical tests (the notes said 20), the build, and four browser suites. One browser suite failed when I ran four at once and passed twice alone: it has a time-critical step.

**Keep**
- One solver for both the firing solution and the shot, with signs and units pinned by tests.
- Collision swept against the same ground that is drawn, and timing taken from the solver rather than the frame rate.
- The reticles: drawn from published dimensions, with sources and tests.

**Restructure**
- `main.ts` mixes menus, input, game rules and drawing in 200 very dense lines. Game rules need to come out so they can be tested without a browser.
- The active range is a global chosen when the page loads, so ranges cannot change without a reload.

**Replace**
- Terrain, mountains, plants, rifle models, lighting and all sound.
- The scope: on desktop, magnification is 58° divided by zoom rather than a real scope's field of view (phones have the real field since 2026-12-27), and there is no eye box, parallax, focus or mirage.
- Sway: two sine waves, so the pattern repeats and can be learned.

**A bug I fixed:** in strong wind the range card gave no solution on far, angled lanes. In a 20 mph wind that was 13 target and cartridge combinations.

## What the solver can do

From the source of `js-ballistics` 3.2.1 and its C++ engine, `bclibc` 2.2.1.

| Feature | In the solver | In the game |
|---|---|---|
| Spin drift (Litz) | Yes, needs bullet length and twist | **Now on** |
| Earth rotation, horizontal and vertical | Yes | **Now on** |
| BC that changes with speed | Yes | **Now on** |
| Powder temperature | Yes | **Now available** (own one-line formula; you enter the rate) |
| Cant | Yes, elevation axis only | **In the adapter**, windage axis added; no control yet |
| Aerodynamic jump | **No** | **Now on**, added in the adapter |
| Wind that changes along the path | Yes, layers by distance (200 worked) | **On**, 25 m layers |
| Wind that changes during flight | No | **On**, layers sampled at the bullet's arrival time |
| Vertical wind | No | Not possible without our own integrator |
| Custom drag curves | Yes, any Mach table | Not yet |
| Air changing with height | Yes | Already active |
| Other drag shapes (G2, G5, G6, G8, GI, GS) | Yes | Not offered |
| Dispersion, dynamic stability, tumbling | No | **Dispersion now on**, added outside the solver; the others are not modelled |

Limits to remember: it is a point-mass model, spin drift is a fitted formula rather than simulated spin, and it hung on its own vacuum setting.

**A licence point:** `js-ballistics` is ISC, but the engine inside it is LGPL v3. That is fine for private use. It needs proper notices before anything is published.

## Roadmap

Each stage ends in something to play and something a test proves. Each works on desktop and phone.

| Stage | You can play | A test proves |
|---|---|---|
| **1. The bullet** (mostly done today) | Switch each effect on and off and see the solution move. Still to come: cant with a bubble level, drag curves through transonic | Each effect against a cited formula or a second integrator (done for the effects now on) |
| **2. Honest shots** (done 2026-12-27) | Muzzle velocity spread, rifle precision and wobble as settings; a hit-probability readout; replay of any shot | Same seed gives the same shots; group sizes and hit rates match the statistics entered |
| **3. Wind as the skill** (done 2026-12-27) | Wind that varies along the range and gusts; flags at some distances; a meter that reads only at your position; the range card becomes an optional aid | A uniform wind field matches today's results; halves of the range add up correctly; seeded gusts repeat |
| **4. One range done properly** (done 2026-12-27; real phone not measured) | One range rebuilt with real terrain, plants and light, and a real scope: true field of view on desktop too, eye box, parallax, zero stop | Reticle subtension measured in the picture; frame rate and memory on this laptop and on a real phone |
| **5. Reading conditions** | Mirage that shows wind, plants and dust that move with it, bullet trace, splash | Mirage and plant movement take their direction from the same wind field the bullet flies in |
| **6. Sound and steel** | Muzzle blast, supersonic crack, late thin ring; plates that swing by where they were hit | Arrival times against geometry; swing against momentum |
| **7. The other ranges and rifles** | All four ranges and three rifles at the stage 4 standard | Every target reachable, on budget for memory and frame rate |

## Your decisions

1. **Your rifle:** real dope from a rifle you shoot (cartridge, velocity, twist, drops at distance) would be the best check this project could have. Bullet lengths too: mine are estimates.
