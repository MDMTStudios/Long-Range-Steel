# Main menu and campaign plan

Written 2026-12-27. **Built the same day:** the main menu, Training, Settings with all its pages, and graphics settings (steps 1 and 2). Campaign itself is not built, and the DLC page is empty. Points marked **Daniel** wait for his answer.

## Main menu

Opening the game shows three choices: **Campaign**, **Training**, **Settings**.

| Screen | What it holds | Where that is today |
|---|---|---|
| Campaign | List of matches, the best score for each, continue | new |
| Training | Choose a range, free practice or plate challenge, wind, weather, start. Plays exactly as now | left side of the menu, and Range conditions |
| Settings: Rifles | The workbench: rifles, your own rifle, drag curve, reticle, saved setups | Rifle / Cartridge / Reticle button |
| Settings: Graphics | Picture quality, shadows, show speed | quality is automatic today; only Show speed exists |
| Settings: Sound | Mute, volume | Mute only |
| Settings: Realism | Ballistic effects, shot spread, sway, eye position, range card guidance, tracer, vapor | mixed into Range conditions |
| Settings: Controls | Keyboard and touch help | menu |
| Settings: DLC | Download campaigns, or delete their files | new, asked for by Daniel |

- Pause during play stays one screen: return, restart, settings, main menu. Leaving a match unfinished asks first.
- Settings changed in the main menu apply to Training. Campaign fixes its own wind, weather and realism, so scores compare.
- Everything already saved on a phone (settings, setups, own rifle) must survive the update.

## Campaign

Steel plates and paper on a range, as a season of matches.

- A **match** is a few **stages**. A stage gives a range, plates in a set order, a round count, a time limit, and weather. Wind is unknown: flags and the meter only.
- Score: hits, with first-round hits worth more. After each stage the shot review shows what caused each miss: wind call, hold, rifle or velocity.
- The season starts near and calm on Dust Basin, then Highland Meadow and Redrock Canyon, and ends at 2,500 yards on Granite Pass.
- Weather and wind come from a seed fixed per stage, so a retry is the same test and best scores are fair.

**Daniel:**

1. How the next match opens: a passing score, or everything open with medals to earn.
2. The rifle: your own setup from the start, or a supplied rifle at first with others earned.
3. Range card: the full firing solution as in Training, or only distance and meter, so you work from a drop card.

## DLC: campaigns to download

- The first campaign comes with the game. Later ones are listed on the DLC page with name, length and size: **Download**, **Delete**, **Update**.
- A campaign is one data file: matches, stages, plates, weather, texts. It never contains code, and every number is checked against limits before use, so a bad file cannot break the game or change the ballistics.
- The list and the files are in the public GitHub repository, with a SHA-256 for each file. The Android app downloads them the way it downloads updates; the browser version needs GitHub's file address allowed in `index.html`.
- Files stay on the device and play without internet. Deleting a campaign frees its space and keeps its scores.
- New ranges are drawn by code, so a new landscape comes with a game update. A campaign uses the ranges the game has.

## How it is built

1. **Menu.** Split the one menu in `src/main.ts` into screens; Training keeps the same controls and ids, so today's tests keep checking the same things. New tests: every screen by mouse, keyboard and touch, in both phone orientations, and old saved settings load unchanged.
2. **Graphics settings.** Quality levels in `src/scene.ts` (Automatic stays the default): resolution, shadow size. Picture speed measured at each level.
3. **Campaign rules**, `src/campaign.ts`, without screen or graphics code: matches, stages, scoring, opening the next match, saving. Tested headless: a fixed list of shots gives a known score; damaged save data never breaks the game.
4. **Campaign play.** Stage briefing, timer, plate order, result screen. It uses the same shot, wind and ballistics code as Training.
5. **Check that it can be won.** An automatic shooter with perfect wind calls must pass every stage, and one that ignores the wind must fail the hard ones.

Changing the range reloads the page today (`#map-select`). A match over several ranges must keep its progress across that reload.

6. **DLC page** with real files, once there is a second campaign: tested with a damaged file, no internet, a full device, delete and download again.

Steps 3 to 6 follow Daniel's answers above. Each step can be released to the phone by itself.

## 2026-12-27: the campaign is Ferry Nine

Daniel pointed to the campaign GPT had started (`C:\DonkeyCAM\output\pdf\Ferry-Nine`, left untouched) and decided: only mission 1 for now, and the targets are people, as GPT wrote it. That replaces the range-match design above for the campaign; the three open choices there no longer apply.

Built: mission 1, *Dead Air*, playable from the Campaign screen (`src/mission/`, files in `long-range-steel/public/campaign/`, copied from GPT's `HD` folder plus a `story.json` taken from its mission PDF). GPT's missing `reactions.json` was not needed: the fall is chosen from the direction the bullet came from.

Open, Daniel's to decide:
- Whether the campaign's files may be published. The repository and its releases are public, and GPT's own note says to keep the material local. Until then they are ignored by git and left out of the app, so the phone app has the Campaign screen but not the mission.
- Whether the public README's "steel plates and paper" line changes when it is published.

Not done: the cue sheet's sounds, any sound of a hit, DLC download and delete, missions 2 to 10, a real-phone speed check.


## 2026-12-27: mission 1 changes asked by Daniel

Targets exist all ride and come out of cover; patrol boat about 180 m out; scope is the Trijicon Credo 1-8x28 MRAD. Done, see `long-range-steel/README.md` (Campaign).
