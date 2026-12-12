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

## Key numbers (200 headless matches, walled 1600-unit map)

- Median match length is about 4:40 of game clock (average 4:39), which plays in about 3 minutes at 1x (1x = 1.6 sim seconds per real second).
- Side win rate is about even: 48% blue over 200 matches, 48% in the mirror test (identical teams). Champion win rates 39% to 59%.
- The higher-OVR team (gap 3+) wins about 59%; a roster 5 stat points better wins 58%.
- About 24 kills and 9 towers per match. 1 match in 100 reaches the 7:00 cap and is decided on points.

## Notes

- 10 original pixel-art champions, two per role (sprites in `src/sprites.js`, concept gallery: Tollgate, Ferra, Mothwick, Burrowgast, Inkwell, Orrery, Harpa, Cogsley, Pell, Galefinch). No bans: the two teams split all 10 in a snake draft.
- The battlefield is pixel art too: terrain is painted at 2 map units per pixel, the same pixel size as the 2x champion sprites.
- The map is 1600 x 1600 units (champions are 64 tall): three lanes, a river on the diagonal with the Colossus and Warden
  pits, and forested cliff walls (`WALLS` in `sim.js`) along the lane edges and through the jungle, leaving gaps and
  one-champion chokepoints. One jungle quadrant is authored and reflected into the other three, so both sides and both
  halves of each side have the same terrain. Walls are real: units can't stand in them and path around them (straight
  when the way is clear, otherwise via a waypoint graph around the walls with routes precomputed at load). Champions
  walk 1.4x faster than on the first 1000-unit map (`PACE`), and towers have 20% more health, to keep matches near 5:00.
- The viewer's camera follows the biggest group of champions (weighted toward fights), with a minimap in the corner
  (tap it to look somewhere for a few seconds) and a **Whole map** button. The camera is presentation only.
- Economy: gold comes from last hits (only the killing blow pays), kills, assists, towers, objectives and a small passive income (more for the jungler and support). Gold does nothing until it is spent at the fountain, so champions recall: when low on health, or when they can afford their next item. Recalling is a 4 second channel that any hit cancels.
- Laning sets how often a champion times the last hit and how hard it trades in lane. Macro sets when it recalls to shop: high Macro goes as soon as the next item is affordable and the wave is cleared, low Macro sits on gold.
- Items: 6 components, 2 boots, 6 core items (one per class) and 4 legendaries, bought down a per-class build order. Stats come from level and items only.
- Players carry six stats (MEC, LAN, TF, MAC, CON, COM), each read separately by the sim, plus 0-100 champion mastery (0.85x to 1.10x).
