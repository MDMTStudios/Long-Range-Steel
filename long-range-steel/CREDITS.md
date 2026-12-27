# Credits and data sources

- **Three.js 0.187.0:** MIT; https://github.com/mrdoob/three.js. Runtime license is reproduced in THIRD_PARTY_LICENSES.md.
- **js-ballistics 3.2.1:** ISC, copyright o-murphy; https://github.com/o-murphy/js-ballistics. Published package contains its WebAssembly engine, TypeScript declarations and no declared runtime dependencies. Runtime license is reproduced in THIRD_PARTY_LICENSES.md.
- **bclibc 2.2.1**, the engine compiled into js-ballistics: https://github.com/ballistics-lab/bclibc. Its repository carries the **GNU LGPL v3**, although js-ballistics itself is ISC. Used unchanged; the notice and licence texts are in THIRD_PARTY_LICENSES.md.
- **Vite 8.4.4**, TypeScript 7.1.2, tsx 4.23.16 and Playwright 1.66.1 are development/build/test dependencies. Exact versions and transitive packages are pinned in package-lock.json; their bundled licenses remain in node_modules after `npm ci`.
- Terrain, geometry, rifle configurations, textures, UI and procedural Web Audio effects are authored for this project. No downloaded music, sound samples, commercial weapon models, paid services or external fonts are bundled.

## Preset input provenance

| Cartridge / projectile | Velocity | Diameter | Weight | G7 BC |
|---|---:|---:|---:|---:|
| .308 Winchester / 168 ELD Match | 2700 ft/s | .308 in | 168 gr | .263 |
| 6.5 Creedmoor / 140 ELD Match | 2710 ft/s | .264 in | 140 gr | .326 |
| .300 Winchester Magnum / 195 ELD Match | 2930 ft/s | .308 in | 195 gr | .294 |

Velocity and weight references:

- [.308 Win 168 ELD Match, item 80966](https://www.hornady.com/ammunition/rifle/308-win-168-gr-eld-match).
- [Hornady 2022 Standard Ballistics Chart, page 3, item 81500](https://static.hornady.media/presscenter/docs/1410998060-2022-Standard-Ballistics-Chart.pdf#page=3). The preset deliberately identifies this documented edition rather than assuming future catalogue values.
- [.300 Win Mag 195 ELD Match, item 82180](https://www.hornady.com/ammunition/rifle/300-win-mag-195-gr-eld-match).

Matching G7 coefficients: [Hornady expanded BC table, Mach 2.25 column](https://www.hornady.com/bc). Bullet diameters and matching weights/BCs also appear in the [2024 international catalogue, printed page 73](https://static.hornady.media/presscenter/docs/2024-Hornady-International-Catalog-UK.pdf#page=75).

**Assumptions:** 100 yard zero and 1.5 inch sight height for presets; dry, wind-free ICAO conditions for establishing zero; one constant published BC when BC by speed is off; no powder-temperature correction unless the player enters a rate. Bullet lengths are estimates; twist rates (1:10, 1:8, 1:10) are design values of the fictional rifles. These are game preset assumptions, not claims about a specific rifle. All three rifle designs, capacities and timing values are fictional.

## App icon

`public/icon-*.png`: original drawing, made for this project on 2026-12-27.

## Reticle reference

[Nightforce MIL-XT product description](https://www.nightforceoptics.com/reticles/mil-xt) and [MIL-XT subtension sheet, REV 0923](https://www.nightforceoptics.com/content/files/products/0923_NF_MILXT_Reticle-Sheet.pdf).

The procedural MIL-XT-style renderer uses published numerical subtensions; outer layout and typography are approximations. Main line thickness uses the sheet's ATACR 5–25 value of .030 mil. Nightforce and MIL-XT are their owners' trademarks. The Nightforce reticle design remains its owner's property. No official artwork or logo is embedded, and no endorsement or affiliation is claimed. Classic Mil-Dot and Fine Mil Cross are generic procedural drawings.

## Campaign: Ferry Nine

Story, mission design, the harbor scene, the cabin, boat, service car, the two animated figures, their textures and the coast picture were generated with GPT for Daniel (2026-12-27) and copied from his `C:\DonkeyCAM\output\pdf\Ferry-Nine\HD`. They are not in this repository.

The mission's rifle data: Sierra Bullets (#9377 ballistic coefficients); Trijicon Credo 1-8x28 (CR828-C-2900032) field of view from Trijicon's specification as listed by retailers. Trijicon and Sierra are their owners' names; the reticle drawing is original and its sizes are not the maker's.
