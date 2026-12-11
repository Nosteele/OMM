-- Player profiles: one row per player per finished match (league fixtures and CPU friendlies). Safe to run twice.
-- Rows are written by the server when a match is recorded: league fixtures from the server's own sim, friendlies
-- from the reported result (home side only: a friendly's CPU side is a pick-up five, not a real team).
-- Career, season, champion and club totals on the player sheet are all sums over this table.
create table if not exists player_match_stats (
  id           bigserial primary key,
  player_id    uuid not null references players(id) on delete cascade,
  fixture_id   uuid references fixtures(id) on delete cascade,
  match_id     uuid references matches(id) on delete cascade,
  kind         text not null check (kind in ('league','playoff','friendly')),
  split_id     integer references splits(id) on delete set null,   -- the Split it was played in (season = its season)
  club_id      uuid references clubs(id) on delete set null,       -- the club they played for; null = a CPU side
  team_name    text not null,
  opponent     text not null,
  role         text not null,
  champion_id  text not null,                                      -- sim champion id (champions.json)
  win          boolean not null,
  kills        smallint not null,
  deaths       smallint not null,
  assists      smallint not null,
  cs           smallint not null,
  gold         integer not null,
  damage       integer not null,
  healed       integer not null default 0,
  level        smallint not null,
  items        text[] not null default '{}',
  duration_s   integer not null,
  played_at    timestamptz not null,
  check ((fixture_id is null) <> (match_id is null))
);
create unique index if not exists pms_fixture_idx on player_match_stats (fixture_id, player_id) where fixture_id is not null;
create unique index if not exists pms_match_idx on player_match_stats (match_id, player_id) where match_id is not null;
create index if not exists pms_player_idx on player_match_stats (player_id, played_at desc);

-- League fixtures whose player lines are recorded (or that the backfill tried and couldn't reproduce).
-- New fixtures set it when they're played; the API backfills older finished ones by re-running their stored input.
alter table fixtures add column if not exists stats_done boolean not null default false;
