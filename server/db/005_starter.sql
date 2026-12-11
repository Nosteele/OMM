-- New-manager onboarding: the all-CPU Starter League and the tutorial checklist. Runs on top of 004. Safe to run twice.

-- A Starter League is a private league for one new manager and 7 CPU clubs, inside the running Split. It is not part of
-- the pyramid (no playoffs, no promotion or relegation); the manager joins the next weekly draw in the bottom tier.
alter table leagues add column if not exists starter boolean not null default false;
alter table split_results add column if not exists starter boolean not null default false;

-- Tutorial. Steps are worked out from the club's real state (roster, lineup, draft plan, matches); `tutorial_seen`
-- holds the steps the manager read or skipped. Clubs that exist before this migration count as done.
alter table clubs add column if not exists tutorial_done boolean not null default true;
alter table clubs alter column tutorial_done set default false;
alter table clubs add column if not exists tutorial_seen text[] not null default '{}';
