-- League ladder: weekly Splits inside four-week Seasons, tiers with promotion and relegation, club money.
-- Runs on top of 002_matches.sql. Safe to run twice.

-- Money replaces the wage cap. Every club has a coin balance; signings must be affordable from it.
alter table clubs add column if not exists balance integer not null default 10000;
-- Game plan used by the server sim for league matches: {"aggr":"safe|balanced|aggressive","focus":"objectives|teamfight|split"}.
alter table clubs add column if not exists game_plan jsonb not null default '{"aggr":"balanced","focus":"teamfight"}';
-- Last time the manager opened the club (drives dormancy). Last Split whose draw reveal the manager has seen.
alter table clubs add column if not exists last_seen_at timestamptz not null default now();
alter table clubs add column if not exists draw_seen_split integer;

-- Contract expiry and retirement show up on a player's history.
alter table player_moves drop constraint if exists player_moves_kind_check;
alter table player_moves add constraint player_moves_kind_check check (kind in ('sign','release','expire','retire'));

create table if not exists seasons (
  id          serial primary key,
  number      integer not null unique,
  starts_at   timestamptz not null
);

-- One Split = one league week. starts_at = Monday 00:00 league time; ends_at = Sunday 23:00 (rollover).
create table if not exists splits (
  id          serial primary key,
  season_id   integer not null references seasons(id) on delete cascade,
  week        smallint not null check (week between 1 and 4),
  starts_at   timestamptz not null,
  ends_at     timestamptz not null,
  state       text not null default 'regular' check (state in ('regular','playoffs','closed')),
  unique (season_id, week)
);
create index if not exists splits_starts_idx on splits (starts_at desc);

-- A club's place on the ladder. tier 0 = Apex ... 6 = Open. Missing row = a new club, placed in the bottom tier.
create table if not exists club_ladder (
  club_id       uuid primary key references clubs(id) on delete cascade,
  tier          smallint not null default 6,
  active        boolean not null default true,     -- false = dormant (left the ladder after 2 idle Splits)
  shield        boolean not null default false,    -- promoted last Split: can't be relegated this Split
  last_place    smallint,                          -- final place (1-8) in the last finished Split
  updated_at    timestamptz not null default now()
);

create table if not exists leagues (
  id          uuid primary key default gen_random_uuid(),
  split_id    integer not null references splits(id) on delete cascade,
  tier        smallint not null,
  number      integer not null,
  unique (split_id, tier, number)
);

-- 8 seats per league. A seat is a human club or a CPU house club (cpu_name + cpu_lineup, never signed).
-- Fixtures point at seats, so a new manager who takes over a CPU seat mid-week keeps that seat's results.
create table if not exists league_seats (
  league_id   uuid not null references leagues(id) on delete cascade,
  split_id    integer not null references splits(id) on delete cascade,
  seat        smallint not null check (seat between 0 and 7),
  pot         smallint not null,
  club_id     uuid references clubs(id) on delete set null,
  cpu_name    text,
  cpu_lineup  uuid[],
  primary key (league_id, seat)
);
create unique index if not exists league_seats_club_idx on league_seats (split_id, club_id) where club_id is not null;

-- Regular rounds 1-7, then playoff series: stage semi (round 1 = 1st v 4th, round 2 = 2nd v 3rd), final, third.
-- Each game of a series is its own row (game 1..n); games after the series is decided are 'skipped'.
create table if not exists fixtures (
  id            uuid primary key default gen_random_uuid(),
  league_id     uuid not null references leagues(id) on delete cascade,
  stage         text not null check (stage in ('regular','semi','final','third')),
  round         smallint not null,
  game          smallint not null default 1,
  kickoff_at    timestamptz not null,
  home_seat     smallint not null,
  away_seat     smallint not null,
  status        text not null default 'scheduled' check (status in ('scheduled','done','skipped')),
  winner        smallint check (winner in (0,1)),          -- 0 = home seat, 1 = away seat
  home_kills    smallint, away_kills smallint,
  home_towers   smallint, away_towers smallint,
  duration_s    integer,
  home_club_id  uuid references clubs(id) on delete set null,   -- who actually played (null = CPU)
  away_club_id  uuid references clubs(id) on delete set null,
  home_name     text, away_name text,
  input         jsonb,                                        -- exact sim input (rosters, picks, tactics, seed) for replays
  played_at     timestamptz,
  unique (league_id, stage, round, game)
);
create index if not exists fixtures_due_idx on fixtures (kickoff_at) where status = 'scheduled';

-- Every coin in or out of a club, newest last. clubs.balance is kept in step in the same transaction.
create table if not exists club_ledger (
  id          bigserial primary key,
  club_id     uuid not null references clubs(id) on delete cascade,
  split_id    integer references splits(id) on delete set null,
  amount      integer not null,
  reason      text not null,
  created_at  timestamptz not null default now()
);
create index if not exists club_ledger_club_idx on club_ledger (club_id, id desc);

-- Final standing of every human club in every finished Split (club history page).
create table if not exists split_results (
  split_id    integer not null references splits(id) on delete cascade,
  club_id     uuid not null references clubs(id) on delete cascade,
  tier        smallint not null,
  league_id   uuid not null references leagues(id) on delete cascade,
  place       smallint not null,
  wins        smallint not null,
  losses      smallint not null,
  move        text not null check (move in ('up','stay','down')),
  coins       integer not null,
  primary key (split_id, club_id)
);
