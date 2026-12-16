-- LQA Challenge: shared leaderboard and per-user run history.
--
-- Run once in the Supabase SQL editor. Nothing in the app applies this for you.
-- Tested by supabase/rls.test.js (in-memory Postgres, two accounts plus anon).
--
-- Access model in one paragraph:
--   A signed-in user reads and writes only their own profile, and reads and
--   inserts only their own runs. Runs can never be updated or deleted through
--   the API. Everyone, signed in or not, can read the leaderboard view, which
--   exposes a display name and a score and nothing else. Deleting an account
--   goes through one function, delete_my_account().

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  -- Shown publicly on the leaderboard. Chosen by the user; never the raw
  -- GitHub handle unless they keep the prefilled default, never an email.
  display_name  text not null
                check (display_name = btrim(display_name)
                       and char_length(display_name) between 1 and 24),
  created_at    timestamptz not null default now()
);

create table public.runs (
  id                uuid primary key default gen_random_uuid(),
  -- References profiles, not auth.users: no run can exist without a display name.
  user_id           uuid not null default auth.uid()
                    references public.profiles (id) on delete cascade,
  created_at        timestamptz not null default now(),
  played_at         timestamptz not null default now(),
  -- 1090 is the highest reachable score (7 perfect Critical errors + 3 instant
  -- clean passes). src/lib/scoring.test.js fails if the scoring rules move it.
  score             integer not null check (score between 0 and 1090),
  duration_seconds  integer check (duration_seconds between 0 and 86400),
  -- Per-category counts from src/lib/summary.js. Size-capped, shape not enforced.
  category_stats    jsonb not null default '{}'::jsonb
                    check (pg_column_size(category_stats) <= 2048),
  -- Required. Scores from different category sets are not comparable.
  taxonomy_version  text not null check (char_length(taxonomy_version) between 1 and 32),
  -- true  = played while signed in, submitted when the game ended.
  -- false = imported from the browser's localStorage. History only.
  verified          boolean not null default false,
  -- Ten rounds cannot be read and answered in under 10 seconds.
  constraint verified_runs_are_plausible
    check (not verified or (duration_seconds is not null and duration_seconds >= 10))
);

create index runs_best_per_user on public.runs (user_id, taxonomy_version, score desc);

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.runs     enable row level security;

-- Table privileges are granted explicitly, so this file reads the same whatever
-- default grants the project was created with. anon gets nothing on the tables.
revoke all on public.profiles from anon, authenticated;
revoke all on public.runs     from anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert         on public.runs     to authenticated;

-- POLICY 1: a user reads only their own profile.
create policy "profiles: read own"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));

-- POLICY 2: a user creates only their own profile.
create policy "profiles: create own"
  on public.profiles for insert to authenticated
  with check (id = (select auth.uid()));

-- POLICY 3: a user renames only their own profile, and cannot move it to another id.
create policy "profiles: update own"
  on public.profiles for update to authenticated
  using      (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- POLICY 4: a user reads only their own runs.
create policy "runs: read own"
  on public.runs for select to authenticated
  using (user_id = (select auth.uid()));

-- POLICY 5: a user inserts runs only under their own id.
create policy "runs: insert own"
  on public.runs for insert to authenticated
  with check (user_id = (select auth.uid()));

-- Deliberately absent: any UPDATE or DELETE policy on runs, any DELETE policy
-- on profiles, and any policy at all for anon. With RLS on, absent means denied.

-- ---------------------------------------------------------------------------
-- Public leaderboard
-- ---------------------------------------------------------------------------

-- Each user's best verified run per taxonomy version, with their display name.
-- A view, so nothing can be written to it.
--
-- security_invoker = false is deliberate: the view runs with its owner's rights
-- and is the single public window onto data the policies above keep private.
-- It selects display_name, score, taxonomy_version and played_at only. No ids.
-- Supabase's linter flags "security definer view" here; that flag is expected.
create view public.leaderboard
with (security_invoker = false) as
select distinct on (r.user_id, r.taxonomy_version)
       p.display_name,
       r.score,
       r.taxonomy_version,
       r.played_at
from public.runs r
join public.profiles p on p.id = r.user_id
where r.verified
order by r.user_id, r.taxonomy_version, r.score desc, r.played_at asc;

revoke all    on public.leaderboard from anon, authenticated;
grant  select on public.leaderboard to   anon, authenticated;

-- ---------------------------------------------------------------------------
-- Account deletion
-- ---------------------------------------------------------------------------

-- Deletes the caller's sign-in record. The foreign keys cascade from
-- auth.users to profiles to runs, so the display name and all runs go with it.
-- SECURITY DEFINER because users cannot delete from auth.users themselves.
-- It takes no arguments and only ever touches auth.uid(), the caller.
create function public.delete_my_account()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = (select auth.uid());
$$;

revoke all     on function public.delete_my_account() from public, anon;
grant  execute on function public.delete_my_account() to authenticated;
