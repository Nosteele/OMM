# OMM server (dev)

ASP.NET Core 8 API over the shared Postgres player database, plus a browser test screen for the
**Free Agents market**. The app (Unity, later) will call the same API; it never touches the database.

## Run it

Needs the .NET 8 SDK and Podman Desktop, Docker, or a local Postgres 16.

**Easiest:** double-click `start-omm.bat` (Windows) or `start-omm.command` (Mac) in the repo root. It starts
Postgres with Podman or Docker, waits for the seed to load, runs the API and opens the browser. Pass `--reset`
to wipe and reload the database.

By hand:

```sh
cd server
docker compose up -d                 # or: podman compose up -d; Postgres on :5432 with schema + 12,000-player seed + market migration
dotnet run --project src/Omm.Api     # http://localhost:5080
```

Open http://localhost:5080, tap **+ Club** to make a test club, then browse and sign.
First start of the database takes ~30 seconds while the seed loads.

Without Docker: create a database `omm`, then
`psql -d omm -f ../tools/player-gen/schema.sql -f ../tools/player-gen/seed.sql -f db/001_market.sql`,
and set `ConnectionStrings__Omm` if your login differs from `appsettings.json`.

## Tests

```sh
dotnet test    # uses OMM_TEST_DB, default Host=localhost;Database=omm_test;Username=postgres;Password=postgres
```

The compose file creates `omm_test` as a copy of the seeded database. Tests sign and release real rows,
so never point them at a database you care about. They cover: hidden values never leave the API, filters
and sorting, sign/release round trip, four clubs racing for one player (exactly one wins), roster limit,
wage cap, and bad input.

## API

| Method | Path | Notes |
|---|---|---|
| GET | `/api/free-agents` | `role, q, minOvr, minPot, maxAge, maxWage, champion, sort=ovr\|pot\|age\|wage\|handle, dir, limit (≤100), offset` |
| GET | `/api/players/{id}` | Public card: stats, traits, champion pool, contract, history |
| GET | `/api/champions?role=` | Champion ids present in the pool |
| GET | `/api/rules` | Roster limit, wage cap, max contract length |
| GET/POST | `/api/clubs` | List / create (`{name}`) |
| GET | `/api/clubs/{id}` | Roster, payroll, cap |
| POST | `/api/clubs/{id}/signings` | `{playerId, seasons}` → 409 `taken`, `roster_full`, `over_cap`, `already_yours`, `retired` |
| POST | `/api/clubs/{id}/releases` | `{playerId}` → back to free agency |

## Rules enforced by the server

- Nothing from `player_hidden` (true potential, dev rate, temperament, band) is ever selected for a response.
- A signing is one transaction: the club row is locked for the roster/cap check, the player row is locked
  for ownership, so two clubs can never get the same player.
- Roster limit 8, wage cap 8,000 coins/season, contracts 1–3 seasons (`Market` section of `appsettings.json`).
- Players sign instantly at their listed wage. Offers, the interest meter and the 2-hour bid window come later.

## Not yet

- **No accounts.** Any caller can act for any club. Club endpoints must sit behind auth (Sign in with Apple/Google) before this is exposed anywhere public.
- Release cooldown (no-return window), divisions-scaled cap, buyouts, trades.
