# Phase 0: match sim prototype

A throwaway browser prototype that tests one question: is a ~3-minute watched match fun?
You run a pick-and-ban draft against an AI club, choose tactics, watch a 5v5 sim with three coaching calls, and get a post-match report.

## Layout

- `src/sim.js`: the deterministic match sim and draft AI (seeded RNG, 10 ticks per second, no DOM). Runs in the browser and in Node.
- `src/sprites.js`: 32x32 pixel sprites for champions, towers, cores, minions and monsters, drawn in code.
- `src/ui.js` and `src/page.html`: the browser UI (draft, tactics, live canvas map, report).
- `build.js`: inlines everything into one page at `dist/index.html`.
- `test/`: headless Node scripts for balance and pacing.

## Commands

```sh
node build.js                    # build dist/index.html, then open it in a browser
node test/balance.js 100         # 100 AI-vs-AI matches: length, side and champion win rates, tactics
node test/ovr.js 60 5            # win rate for a roster 5 stat points better, same draft
node test/mirror.js 80           # identical teams: checks map/side symmetry
node test/trace.js 5             # event log for one match
```

## Key numbers (100 headless matches)

- Median match length is about 5:00 of game clock, which plays in about 3 minutes at 1x (1x = 1.6 sim seconds per real second).
- Side win rate is about even (48.5% blue over 200 matches with the 10-champion roster; champion win rates 41% to 59%).
- A team 5 points better on every stat wins about 62% with identical drafts.
- About 1 match in 10 reaches the 7:00 cap and is decided on points.

## Notes

- 10 original pixel-art champions, two per role (sprites in `src/sprites.js`, concept gallery: Tollgate, Ferra, Mothwick, Burrowgast, Inkwell, Orrery, Harpa, Cogsley, Pell, Galefinch). No bans: the two teams split all 10 in a snake draft.
- The battlefield is pixel art too: terrain is painted at 2 map units per pixel, the same pixel size as the 2x champion sprites.
- Players carry six stats (MEC, LAN, TF, MAC, CON, COM), each read separately by the sim, plus 0-100 champion mastery (0.85x to 1.10x).
