# Phase 0: match sim prototype

A throwaway browser prototype that tests one question: is a ~3-minute watched match fun?
You run a pick-and-ban draft against an AI club, choose tactics, watch a 5v5 sim with three coaching calls (each sends the team to take an objective), and get a post-match report.

## Layout

- `src/sim.js`: the deterministic match sim and draft AI (seeded RNG, 10 ticks per second, no DOM). Runs in the browser and in Node.
- `src/sprites.js`: 32x32 pixel sprites for champions, towers, cores, minions and monsters, drawn in code.
- `src/item-icons.js`: 16x16 pixel icons for the 18 items (item stats, prices and build orders live in `sim.js`).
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
node test/economy.js 60          # last hits, gold, items and recalls per role
```

## Key numbers (100 headless matches)

- Median match length is about 5:00 of game clock, which plays in about 3 minutes at 1x (1x = 1.6 sim seconds per real second).
- Side win rate is about even (47-50% blue over 200 matches with the 10-champion roster; champion win rates about 40% to 60%).
- The higher-OVR team (gap 3+) wins about 60%. A team 15 points better in only Laning or only Macro wins about 64%.
- About 1 match in 50 reaches the 7:00 cap and is decided on points.

## Notes

- 10 original pixel-art champions, two per role (sprites in `src/sprites.js`, concept gallery: Tollgate, Ferra, Mothwick, Burrowgast, Inkwell, Orrery, Harpa, Cogsley, Pell, Galefinch). No bans: the two teams split all 10 in a snake draft.
- The battlefield is pixel art too: terrain is painted at 2 map units per pixel, the same pixel size as the 2x champion sprites.
- Economy: gold comes from last hits (only the killing blow pays), kills, assists, towers, objectives and a small passive income (more for the jungler and support). Gold does nothing until it is spent at the fountain, so champions recall: when low on health, or when they can afford their next item. Recalling is a 4 second channel that any hit cancels.
- Laning sets how often a champion times the last hit and how hard it trades in lane. Macro sets when it recalls to shop: high Macro goes as soon as the next item is affordable and the wave is cleared, low Macro sits on gold.
- Items: 6 components, 2 boots, 6 core items (one per class) and 4 legendaries, bought down a per-class build order. Stats come from level and items only.
- Players carry six stats (MEC, LAN, TF, MAC, CON, COM), each read separately by the sim, plus 0-100 champion mastery (0.85x to 1.10x).
