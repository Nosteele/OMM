# OMM player generator (Option D)

- `schema.sql`: Postgres tables (`players`, `player_hidden`, `player_mastery`, `clubs`). Tested on Postgres 16.
- `generate.py`: makes players from the Option D rules and writes `<out>.sql` and `<out>.json`.
- `seed.sql` / `seed.json`: a 12,000-player launch pool (seed 7, for 1,000 clubs).
- `rookies_sample.*`: an example 600-player weekly rookie class (ages 17-19).

Load: `psql -f schema.sql`, then `psql -f seed.sql`.
Weekly rookies: export taken handles, then
`python3 generate.py --count 600 --rookies --class-week YYYY-MM-DD --taken handles.txt --out rookies_YYYYMMDD`.

Rules: `player_hidden` (true potential, dev rate, temperament, band) must never be sent to the app.
The app reads players only through the backend API; only the server writes.
Champion ids are placeholders (`champ_mid_3`) until the match sim's roster is final: pass `--champions champions.json`.
