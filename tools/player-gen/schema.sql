-- OMM shared player database (Postgres). Option D stat model.
-- Managers never see `band` or anything in player_hidden; the API must not expose them.

create table clubs (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  owner_id    uuid,                       -- auth user id
  created_at  timestamptz not null default now()
);

create table players (
  id          uuid primary key default gen_random_uuid(),
  handle      text not null unique,       -- in-game name, generated
  role        text not null check (role in ('Top','Jungle','Mid','Carry','Support')),
  archetype   text not null,
  age         smallint not null check (age between 15 and 40),
  mec smallint not null check (mec between 1 and 99),
  lan smallint not null check (lan between 1 and 99),
  tf  smallint not null check (tf  between 1 and 99),
  mac smallint not null check (mac between 1 and 99),
  con smallint not null check (con between 1 and 99),
  com smallint not null check (com between 1 and 99),
  ovr         smallint not null,          -- role-weighted, recomputed by server on stat change
  pot_low     smallint not null,          -- visible potential range (narrows with scouting)
  pot_high    smallint not null,
  traits      text[] not null default '{}',
  club_id     uuid references clubs(id),  -- null = free agent
  wage        integer not null,           -- per season, coins
  contract_seasons smallint not null default 0,
  buyout      integer,
  class_week  date,                       -- rookie class it entered with (null = launch pool)
  retired     boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index players_market_idx on players (role, ovr desc) where club_id is null and not retired;

-- Backend-only values. Never returned by the public API.
create table player_hidden (
  player_id   uuid primary key references players(id) on delete cascade,
  true_pot    smallint not null,
  dev_rate    numeric(3,2) not null,      -- 0.60 .. 1.40
  temperament smallint not null,          -- -5 .. +5, OVR shift in playoffs
  band        text not null,              -- population band, internal only
  talent_z    real not null               -- raw roll, for tuning
);

create table player_mastery (
  player_id   uuid references players(id) on delete cascade,
  champion_id text not null,              -- matches the sim's champion ids
  mastery     smallint not null check (mastery between 0 and 100),
  primary key (player_id, champion_id)
);
