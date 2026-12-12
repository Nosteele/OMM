# OMM server (dev)

ASP.NET Core 8 API over the shared Postgres player database, plus a phone-sized browser test app with five
tabs: **Team** (your club, starting five, bench, record), **Free agents** (the market), **League** (the weekly ladder),
**Champions** (the champion guide) and **Match** (play vs CPU). The app (Unity, later) will call the same API; it never touches the database.

## Run it

Needs the .NET 8 SDK, Node.js 18+ (the server sims league matches with the app's own `sim.js`), and Podman Desktop,
Docker, or a local Postgres 16.

**Easiest:** double-click `start-omm.bat` (Windows) or `start-omm.command` (Mac) in the repo root. It starts
Postgres with Podman or Docker, waits for the seed to load, runs the API and opens the browser. Pass `--reset`
to wipe and reload the database.

By hand:

```sh
cd server
docker compose up -d                 # or: podman compose up -d; Postgres on :5432 with schema + 12,000-player seed + market migration
dotnet run --project src/Omm.Api     # http://localhost:5080
```

Open http://localhost:5080, name a club on the welcome card (or **+ Club**) and follow the tutorial: sign one player per role,
confirm the starting five, pick a game plan and a draft plan (the AFK strategy for league matches), play the CPU,
and read the three-page league walkthrough. Database updates apply themselves: on startup the API runs every `db/*.sql` not yet recorded in the
`schema_migrations` table (the tests do the same on `omm_test`), so after a pull just start it again.
First start of the database takes ~30 seconds while the seed loads.

Without Docker: create a database `omm`, then
`psql -d omm -f ../tools/player-gen/schema.sql -f ../tools/player-gen/seed.sql` (the API applies `db/*.sql` itself),
and set `ConnectionStrings__Omm` if your login differs from `appsettings.json`.

## Money

Wages are coins **per week**. Every Sunday rollover pays tier income and a payout for the club's final place, and takes
each rostered player's weekly wage; wins pay coins as soon as they're played. There's no wage cap: to sign someone the
bank must hold `Market:WageWeeks` (4) weeks of the wage bill with them on it, so a club's **wage room** is
`balance / 4 - wageBill` a week. Releasing costs nothing. A bank below zero blocks signings until it recovers. Tap
**Bank** in the header for the whole picture. (`db/007_weekly_wages.sql` converted the old per-Season wages to weekly.)

## Champion guide

The **Champions** tab lists every champion; tap one for its ability (cooldown, numbers, and when the match AI casts it),
strengths and weaknesses, class matchups, build order with item stats, base stats, and a stage that plays its attack and
ability with the match's own animations. It also opens from a player's **Champions** tab and by pressing and holding a
champion in the draft plan picker (or its **Guide** button). Numbers come from `champions.json`, which `build-match.js`
writes from `sim.js`; the written strengths, weaknesses and "when the AI uses it" lines live in `wwwroot/champion-guide.js`
and follow `tryAbility()` and the class tables in `sim.js`, so update them when those change.

## Database updates

Each change to the schema is a new `db/NNN_name.sql`, written to be safe to run twice. The files are built into the API
(`Migrations.cs`), and on startup it runs the ones this database hasn't recorded in `schema_migrations`, in name order,
each in a transaction, under an advisory lock. A database from before the table existed replays them all once.

## Tests

```sh
dotnet test    # uses OMM_TEST_DB, default Host=localhost;Database=omm_test;Username=postgres;Password=postgres
```

Browser tests for onboarding (creating a club from every tab and layout, and the whole tutorial), the player sheet and the champion guide run against a running
API: `cd tests/ui && npm install && npx playwright install chromium webkit && npm test` (`OMM_URL`, `OMM_BROWSERS` to change; `OMM_CHROMIUM` points at another Chromium binary). They also cover the draft plan editor's champion picker on every layout and the tutorial card's Hide, Why?, Skip step and End tutorial.

The compose file creates `omm_test` as a copy of the seeded database. Tests sign and release real rows,
so never point them at a database you care about. They cover: hidden values never leave the API, filters
and sorting, sign/release round trip, four clubs racing for one player (exactly one wins), roster limit,
affordability (no wage cap: the bank must hold 4 weeks of wages) and the wage room, bad input, the ladder rules (pyramid, round robin, pot draw, tie-breaks, DST-safe kickoffs)
and one full ladder run: draw, lineup lock, 7 rounds simmed on the server, playoffs, rollover with promotion and
relegation, Starter Leagues (full week and cut short) and graduation into the bottom tier, the tutorial steps, the Season break, and player profiles (lines from friendlies and league games, totals, team history, and the backfill of older league games). The test classes run one at a time; the ladder run takes about a minute.

## API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/free-agents` | `role, q, minOvr, minPot, maxAge, maxWage, champion, sort=ovr\|pot\|age\|wage\|handle, dir, limit (≤100), offset` |
| GET | `/api/players/{id}` | Public card: stats, traits, champion pool, contract, history |
| GET | `/api/players/{id}/career?scope=` | Player profile from recorded matches (`scope=all\|league\|friendly`): totals, by Season, per champion, team history (contracts and CPU spells, each with its games) and the last 20 games |
| GET | `/api/champions?role=` | Champion ids present in the pool |
| GET | `/api/rules` | Roster limit, starting balance, max contract length, `wageWeeks` (weeks of wages the bank must hold to sign) |
| GET/POST | `/api/clubs` | List / create (`{name}`) |
| GET | `/api/clubs/{id}` | Roster, `balance`, `wageBill` (coins per week), `wageRoom` (weekly wage it can still add). Marks the manager as seen (dormancy) |
| GET | `/api/clubs/{id}/finances` | The Bank sheet: balance, wage bill and room, next payday with tier income, place payout range and win coins, wages by player, recent coins |
| POST | `/api/clubs/{id}/signings` | `{playerId, seasons}` → 409 `taken`, `roster_full`, `cant_afford`, `in_the_red`, `already_yours`, `retired` |
| POST | `/api/clubs/{id}/releases` | `{playerId}` → back to free agency |
| PUT | `/api/clubs/{id}/lineup` | `{playerIds}`: at most one per role; unlisted roles use the best OVR. Club responses carry `lineup` (Top→Support), `wins`, `losses` |
| POST | `/api/clubs/{id}/matches` | `{mode:"cpu"}` → seed, home five, CPU five (one per role, near your starters' OVR). 409 `lineup_incomplete`; `pvp` → 501 for now |
| GET | `/api/matches/{id}` | Match setup |
| POST | `/api/clubs/{id}/matches/{matchId}/result` | `{winner(0 home/1 away), homeKills, awayKills, homeTowers, awayTowers, durationS, players?}`, once → 409 `already_reported`. `players`: one stat line per home starter (`playerId, champion, kills, deaths, assists, cs, gold, damage, healed, level, items`), recorded on their profiles; 400 `bad_lines` if they don't fit the match |
| GET | `/api/clubs/{id}/matches?limit=` | Finished matches, newest first, from the club's side |
| GET | `/api/ladder` | Current Split and each tier's leagues, managers and CPU seats |
| GET | `/api/clubs/{id}/league` | The club's league this week: table with zones, all fixtures, next kickoff and lock time, balance, game plan, `revealed` |
| POST | `/api/clubs/{id}/league/reveal` | Marks this week's draw as seen (the app plays the reveal first) |
| PUT | `/api/clubs/{id}/game-plan` | `{aggr: safe\|balanced\|aggressive, focus: objectives\|teamfight\|split}` → 409 `locked` within 10 min of a kickoff |
| GET/PUT | `/api/clubs/{id}/draft-plan` | Draft plan for league matches (see below). PUT cleans rather than rejects and returns the stored plan; 400 `bad_plan` if the body isn't an object, 409 `locked` within 10 min of a kickoff |
| GET/PUT | `/api/clubs/{id}/tutorial` | New-manager tutorial (see below). PUT `{seen: step}` marks an optional step read or skipped, `{done: true}` ends it; 400 `bad_step` |
| GET | `/api/clubs/{id}/history` | Finished Splits (tier, place, move, coins) and recent coin ledger |
| GET | `/api/leagues/{id}` | Any league: seats, table, fixtures |
| GET | `/api/fixtures/{id}` | One fixture plus `input`, the exact sim input, for replays |
| GET/POST | `/api/dev/clock` | Dev only. `{advanceMinutes}` or `{to}` moves the league clock and runs everything that falls due |
| POST | `/api/dev/league/reset?benchExisting=` | Dev only. Wipes the ladder; `benchExisting=true` makes every existing club dormant |

`PUT /lineup` also answers 409 `locked` in the 10 minutes before one of the club's league kickoffs.

## League ladder

Design: weekly Splits inside four-week Seasons ([design doc](https://claude.ai/artifact/QZHeWF24i6rs4aAxbnhfT6)).

- **Clock.** One league clock (`League:TimeZone`, default America/New_York). A Split runs Monday to Sunday: 7 regular
  rounds at 12:00 and 20:00 Monday to Wednesday plus Thursday 20:00, semifinals (best of 3) Saturday 20:00, final
  (best of 5) and third place Sunday 20:00, rollover Sunday 23:00. `LeagueTicker` runs due steps every 30 s; each step is
  idempotent and holds a Postgres advisory lock. If the server was off for whole weeks it skips ahead instead of replaying them.
- **Pyramid.** Apex 1 league, Premier 2, Elite 4, Pro 8, Challenger 16, Contender 32, Open as many as needed, 8 clubs each.
  Built top down from the active clubs; the lowest active tier acts as Open. CPU house clubs (five public players near
  the tier's strength, never signed) fill empty seats and never take a promotion.
- **The draw.** Each tier is ranked (tier, last finish, strength) and split into 8 pots; each league takes one club from
  each pot. The draw is sealed until the manager opens the League tab, which plays the reveal.
- **Matches.** At kickoff the server sims every due fixture with `sim/runner.js` (a pool of Node processes running
  `prototype/phase0/src/sim.js`): both drafts by the draft AI from the seed, each side's saved five and game plan
  (best OVR fills gaps; a role with nobody gets a trialist 10 OVR below the team average). The fixture stores the exact
  sim input, and the app's replay of it reproduces the server's result (covered by a test).
- **Replays.** The stored input is a replay record: it also holds `simVersion` (a hash of `sim.js`, see `sim/version.js`)
  and `result` with a fingerprint of the finished match. `build-match.js` keeps one replay page per sim version in
  `wwwroot/replays/<version>.html`, and the app opens the page for the version a match was played on, so a match replays
  on the exact sim that played it even after the sim changes. **Commit new replay pages and never delete old ones.**
  Before it plays, the page runs the match once off screen and checks the fingerprint (older results without one are
  checked on winner, kills, towers and length). If it doesn't match, the page says the replay can't be shown exactly,
  gives the real result, and only plays a re-run, labelled "not the real game", if asked. The sim avoids `Math.hypot`,
  `Math.sin` and the like, which may round differently in Safari and Chrome. `tests/ui/replay.test.mjs` covers all of
  this without the API: `cd tests/ui && npm run test:replay`.
- **Rollover.** Places 1-4 from the playoffs, 5-8 from the table. The champion goes up (the best-placed human if a CPU won);
  7th and 8th of the table go down, except a club promoted last week (the next human above goes instead). At the Season
  break Apex and Premier send 5th-8th down and Premier and Elite send both finalists up.
- **Money, no wage cap.** New clubs start with 10,000 coins. Income: coins per win, Split payout by place, tier income,
  promotion bonus, a half-income parachute on relegation. Wages are paid a quarter of the Season wage each Split.
  A signing must leave the bank able to cover the whole wage bill for the rest of the Season (`cant_afford`); a club
  below zero can't sign (`in_the_red`). Every coin is in `club_ledger`.
- **Season break** (end of week 4): players age a year and grow or decline (growth curve from `stat-gen/growth.py`,
  stats shift together so OVR moves by the same amount), contracts lose a Season and expired players become free agents,
  veterans may retire, and free agents' asking wages follow their new OVR.
- **Managers.** A new club's first Split is a **Starter League** (below), then it joins the next weekly draw. A club not
  opened for 14 days goes dormant at rollover and comes back two tiers lower (early in the week it takes over a CPU seat
  in the bottom tier, keeping that seat's results).

## Starter League and tutorial

A new manager never drops into a real league mid-week. Their first Split is a private **Starter League**: their club
and 7 CPU clubs (52 to 71 OVR, soft opener to about what the 10,000-coin start buys), simmed by the server like any league.

- **Schedule.** Rounds at 12:00 and 20:00 every day, up to 7 (a full round robin), the last by Sunday 22:00, each at least
  15 minutes after the club was created. Created early in the week it is a full 7 rounds; later it is cut to what fits
  (Friday night: the 4 weekend slots). With fewer than 3 slots left it plays 3 rounds an hour apart; after about
  21:45 on Sunday there is no Starter League and the club just enters the draw. A club created after Sunday's rollover
  plays its Starter League over the coming week.
- **No playoffs, promotion or relegation.** Paid like the bottom tier: coins per win, a payout by final place and the
  tier income at rollover, minus a quarter of the Season's wages.
- **Then the ladder.** At the rollover the club enters the next draw in the **bottom tier**, ranked behind clubs that
  finished a real league there and then by strength. The Starter League shows in the club's history but not on the ladder.
- **Tutorial** (`GET /tutorial`). Six steps, each worked out from the club's real state, so the app only displays it:
  `sign` (a player for every role), `lineup` (starting five saved), `plan` (a game plan saved), `draft` (a draft plan
  saved), `match` (a CPU friendly finished) and `league` (read the walkthrough: Starter League, the weekly ladder,
  coins and lock times). `plan`, `draft`, `match` and `league` can be skipped. Once every
  step is done it stays done. Clubs that existed before `005_starter.sql` count as finished.

In Development the League tab has a dev clock (+1 hour, +12 hours, +1 day, +1 week) to play a week out in a minute.

## Draft plan

League matches are drafted by the server at kickoff, so each club saves a draft plan (League tab → Draft plan → Edit).
It is free and rule-based, and `sim.js` (`planChoice`) runs it the same way on the server and in the app:

1. **Answers** first: "if they have picked X, take Y" (when Y fills an open role), in order.
2. **Pick order**: the next pick goes to the first role in the order that is still open, taking the first available
   champion from that role's **priority list**. With *avoid countered* on, a listed champion their picks already
   counter is skipped when the list has another option.
3. **Bans**: an ordered ban list. The draft has no ban phases yet, so it is stored and used as soon as `DRAFT_ORDER`
   gets `ban` steps (checked with a 3-bans-per-side order).
4. Anything the plan leaves open (lists used up, no plan) goes to the draft AI. CPU sides always use the AI.

The fixture input keeps the draft log (`input.draft`: each step, the champion and which rule picked it) and, for a
planned side, the `lineup` that keeps each champion on the role it was picked for, so replays match the server.
The editor's champion data (`wwwroot/champions.json`, `wwwroot/sprites.js`) is built by `node build-match.js`; the API
reads `champions.json` to clean plans, so rebuild after adding champions. A champion that leaves the pool simply drops
out of saved plans.

## Match tab

`wwwroot/match.html` and `wwwroot/replays/<sim version>.html` are built from `prototype/phase0/src` by `node build-match.js`
(rerun after any sim or UI change there, and commit the new replay page).
The shell creates the match on the server, then loads `match.html` in a frame; a small bridge reads the match from the
parent page and hands it to the prototype's `OMM_EMBED` hook. The DB still has placeholder champion ids (`champ_mid_3`),
so the bridge maps each onto a sim champion of that role; regenerate the seed with the sim's ids to drop that step.

CPU results are reported by the client, which is fine for exhibitions. For PvP the server must lock both lineups at
creation (the `matches` table already holds both) and run the deterministic sim itself from the seed.

## Rules enforced by the server

- Nothing from `player_hidden` (true potential, dev rate, temperament, band) is ever selected for a response.
- A signing is one transaction: the club row is locked for the roster/money check, the player row is locked
  for ownership, so two clubs can never get the same player.
- Roster limit 8, no wage cap (signings must be affordable from the club's balance), contracts 1–3 Seasons
  (`Market` section of `appsettings.json`).
- Players sign instantly at their listed wage. Offers, the interest meter and the 2-hour bid window come later.

## Not yet

- **No accounts.** Any caller can act for any club. Club endpoints must sit behind auth (Sign in with Apple/Google) before this is exposed anywhere public.
- Release cooldown (no-return window), buyouts, trades.
- League follow-ups: rookie class at the Season break (the generator is Python, not wired in yet), the re-sign window
  before contracts expire, push notifications, and economy tuning (money currently grows fast at the top).

## Player profiles

Every finished match writes one row per player to `player_match_stats` (db/006): league fixtures from the server's own sim
(both sides, CPU seats too), friendlies from the lines the app reports (the home five only; the CPU side is a pick-up five).
The player sheet's Career, Champions and Matches tabs read `/api/players/{id}/career`. League games played before this
existed are backfilled on startup: the API re-runs each stored `fixtures.input` and keeps the lines only if the replay
reproduces the stored result (winner, kills, towers, duration); games that don't reproduce, and friendlies from before, have
no lines.
