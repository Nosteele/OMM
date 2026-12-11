-- Market additions on top of tools/player-gen/schema.sql.
-- Run after schema.sql (and before or after the seed). Safe to run twice.

-- Public signing history (the "past clubs" line on a player card).
create table if not exists player_moves (
  id          bigserial primary key,
  player_id   uuid not null references players(id) on delete cascade,
  club_id     uuid not null references clubs(id) on delete cascade,
  kind        text not null check (kind in ('sign','release')),
  wage        integer not null,
  seasons     smallint not null,
  created_at  timestamptz not null default now()
);
create index if not exists player_moves_player_idx on player_moves (player_id, created_at desc);

-- Roster lookups by club.
create index if not exists players_club_idx on players (club_id) where club_id is not null;

-- Champion filter on the market.
create index if not exists player_mastery_champ_idx on player_mastery (champion_id, mastery desc);
