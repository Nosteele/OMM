-- Team page and match additions on top of 001_market.sql. Safe to run twice.

-- Starting five, one player id per role in Top, Jungle, Mid, Carry, Support order (null = no starter chosen).
-- The server ignores an entry whose player has left the roster or changed role, and fills gaps with the best OVR.
alter table clubs add column if not exists lineup uuid[];

-- Matches. mode 'cpu' is an exhibition against a CPU side built from public players; 'pvp' comes later
-- (away_club_id set, both lineups locked at creation, result computed by the server from the seed).
create table if not exists matches (
  id            uuid primary key default gen_random_uuid(),
  mode          text not null check (mode in ('cpu','pvp')),
  seed          integer not null,
  home_club_id  uuid not null references clubs(id) on delete cascade,
  away_club_id  uuid references clubs(id) on delete cascade,
  away_name     text not null,
  home_lineup   uuid[] not null,
  away_lineup   uuid[] not null,
  status        text not null default 'pending' check (status in ('pending','done')),
  winner        smallint check (winner in (0,1)),          -- 0 = home, 1 = away
  home_kills    smallint, away_kills smallint,
  home_towers   smallint, away_towers smallint,
  duration_s    integer,
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create index if not exists matches_home_idx on matches (home_club_id, created_at desc);
create index if not exists matches_away_idx on matches (away_club_id, created_at desc) where away_club_id is not null;
