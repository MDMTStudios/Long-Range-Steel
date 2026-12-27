# Long Range: assessment and roadmap

2026-12-26, Claude Opus 5.6

## Recommendation: move to Unity 6, for Windows

Keep the web game as the working reference, and carry the ballistics over with its tests. **The decision is Daniel's.**

Why:

- Your third and fourth goals (real glass, real place) are mostly rendering work: textured terrain to 2,500 yards, vegetation, sky, shadows, haze, a second high-magnification view through the scope. Unity has terrain, level-of-detail, vegetation, lighting and sound tools for this. In Three.js we would build most of them ourselves.
- The part worth keeping is small and separable. The ballistics, collision and range data have no dependency on Three.js.
- Unity 6 and Blender are already installed, and earlier sessions have driven Unity on this machine.

What it costs:

| Cost | Detail |
|---|---|
| Licence | Unity Personal is free only below $200,000 "Total Finances" over the last 12 months. For a company that means its total revenue and funding; for an individual not working for a client, only what the Unity project itself brings in. Above the limit, Personal may not be used at all, even for prototypes, and Unity Pro is listed from $2,310 a year. **Whether this is your own project or DM Machine and Tool LLC's decides which applies.** ([terms](https://unity.com/legal/editor-terms-of-service/software), [prices](https://unity.com/products/pricing-updates)) |
| Rewrite | The scene, menus, scope view and sound are rebuilt. They are the parts due for replacement anyway. |
| Ballistics port | Rewritten in C# and tested against trajectories exported from the current solver. The web version stays as the referee. |
| Tests | The five browser suites do not carry over. The numerical ones are translated. |
| Convenience | No more opening it in a browser. It becomes a Windows program with slower builds. |
| Disk | C: has 57 GB free. A Unity project with photographic textures takes many gigabytes and its cache must stay out of Nextcloud. |

The main risk is the graphics card. 4 GB of video memory rules out simply turning everything up. Unity's high-end renderer (HDRP) and its lighter one (URP) should be compared with **one range on this laptop** before committing the other three. I have not measured either.

**Stay on the web instead if** you want to share the game by link, or if the Pro licence would apply and you don't want to pay it. The ballistics, wind reading and optics can still become excellent there. The scenery would end up good, not photographic.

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
- The scope: magnification is 58° divided by zoom rather than a real scope's field of view, and there is no eye box, parallax, focus or mirage.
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
| Wind that changes along the path | Yes, layers by distance (200 worked) | Not yet |
| Wind that changes during flight | No | Can be done with layers sampled at the bullet's arrival time |
| Vertical wind | No | Not possible without our own integrator |
| Custom drag curves | Yes, any Mach table | Not yet |
| Air changing with height | Yes | Already active |
| Other drag shapes (G2, G5, G6, G8, GI, GS) | Yes | Not offered |
| Dispersion, dynamic stability, tumbling | No | Dispersion is ours to add |

Limits to remember: it is a point-mass model, spin drift is a fitted formula rather than simulated spin, and it hung on its own vacuum setting.

**A licence point:** `js-ballistics` is ISC, but the engine inside it is LGPL v3. That is fine for private use. It needs proper notices before anything is published.

## Roadmap

Each stage ends in something to play and something a test proves. Stages 1 to 3 are right under either engine.

| Stage | You can play | A test proves |
|---|---|---|
| **1. The bullet** (mostly done today) | Switch each effect on and off and see the solution move. Still to come: cant with a bubble level, drag curves through transonic | Each effect against a cited formula or a second integrator (done for the effects now on) |
| **2. Honest shots** | Muzzle velocity spread, rifle precision and wobble as settings; a hit-probability readout; replay of any shot | Same seed gives the same shots; group sizes and hit rates match the statistics entered |
| **3. Wind as the skill** | Wind that varies along the range and gusts; flags at some distances; a meter that reads only at your position; the range card becomes an optional aid | A uniform wind field matches today's results; halves of the range add up correctly; seeded gusts repeat |
| **4. One range, one engine** | One range rebuilt in the chosen engine, with a real scope: true field of view, eye box, parallax, zero stop | C# and web trajectories agree; reticle subtension measured in the picture; frame rate and video memory on this laptop |
| **5. Reading conditions** | Mirage that shows wind, plants and dust that move with it, bullet trace, splash | Mirage and plant movement take their direction from the same wind field the bullet flies in |
| **6. Sound and steel** | Muzzle blast, supersonic crack, late thin ring; plates that swing by where they were hit | Arrival times against geometry; swing against momentum |
| **7. The other ranges and rifles** | All four ranges and three rifles at the stage 4 standard | Every target reachable, on budget for memory and frame rate |

## Your decisions

1. **Engine:** Unity 6, or stay on the web?
2. **If Unity:** is this your personal project or the company's? It decides the licence.
3. **Your rifle:** real dope from a rifle you shoot (cartridge, velocity, twist, drops at distance) would be the best check this project could have. Bullet lengths too: mine are estimates.
