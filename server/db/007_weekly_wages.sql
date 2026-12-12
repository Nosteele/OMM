-- Wages are per week. Money moves once a week (the Sunday rollover pays income and takes wages), so a wage is now
-- quoted in the same unit: coins per week, paid in full every Sunday. Before this, wages were "per Season" and a
-- quarter was taken each week, which made the numbers on screen not match the bank.
-- Converts the old Season wages (players.wage and the signing history) to a quarter, rounded to 5 coins, at least 5.
-- Safe to run twice: the column comment records that the conversion has happened.
do $$
begin
  if coalesce(col_description('players'::regclass,
       (select attnum from pg_attribute where attrelid = 'players'::regclass and attname = 'wage')), '') <> 'coins per week' then
    update players set wage = greatest(5, round(wage / 20.0)::int * 5);
    update player_moves set wage = greatest(5, round(wage / 20.0)::int * 5);
    comment on column players.wage is 'coins per week';
  end if;
end $$;

