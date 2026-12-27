# Long Range

A hyper-realistic long-range rifle shooting simulator. Daniel's project; everything for it lives in this folder.

- `long-range-steel\` is the game: TypeScript, Three.js, Vite, `js-ballistics` (WebAssembly point-mass solver). Start with its `README.md` and `VERIFICATION.md`.
- `OPUS HANDOFF PROMPT.md` is the full brief: goals, the realism bar, working rules, and which decisions are Daniel's. Read it before doing anything substantial.
- `C:\Users\danie\Desktop\Cloud\Codex\long-range-steel` is the previous AI's original. Read-only reference; never edit or delete it.
- Shared AI tools and rules: `C:\Users\danie\Desktop\Cloud\DM Machine Tool\AI TOOLBOX` (`README.md`, `CONVENTIONS.md`, `LANES.md`). Its docs still say `D:\DM MACHINE TOOL`; that drive is gone and the content is at the path above. Read the last 20 entries of `SERVICE LOG.txt` before writing and append one entry when a session ends.

## Commands (run in `long-range-steel\`)

```
npm ci
npm run dev -- --port 5173 --strictPort     # http://127.0.0.1:5173/
npm test                                    # numerical tests
npm run build                               # strict type check + production build
npm run test:browser                        # needs the dev server running; BROWSER_CHANNEL=msedge uses Edge
```

## Things to know

- This folder is inside a Nextcloud sync folder whose exclude list does not cover `node_modules`, `dist` or `.git`. Settle that with Daniel before `npm ci` or `git init`.
- The ballistics adapter (`src\ballistics.ts`) is the single path for both the firing solution and the shot. Keep it that way, engine-independent and headless-testable.
- Every physical effect needs a numerical test against a cited reference, and `VERIFICATION.md` updated with it.
- Write only inside this folder. Nothing of Daniel's is deleted; superseded files are archived.
