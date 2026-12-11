-- Draft plan: a club's standing orders for the drafts the server runs at league kickoffs. Safe to run twice.
-- {"v":1,"order":[roles],"roles":{"Top":[champion ids],...},"answers":[{"if":id,"then":id}],"bans":[ids],"avoidCountered":bool}
-- Cleaned by the API (unknown champions, off-role entries and overflow dropped) and by sim.js normalizePlan.
-- null = no plan: the draft AI picks.
alter table clubs add column if not exists draft_plan jsonb;
