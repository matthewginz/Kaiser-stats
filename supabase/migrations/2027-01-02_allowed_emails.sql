-- Migration (2027-01-02): emails that are let in automatically at signup.
-- Paste into the Supabase SQL Editor and run. Safe to run more than once, and
-- safe before or after the matching code deploys: until this table exists,
-- every new signup simply waits for an admin (see src/lib/auth/membership.ts).
-- Addresses are added from Settings > Members, never committed to this repo.

create table if not exists allowed_emails (
  email text primary key check (email = lower(btrim(email))),
  added_at timestamptz not null default now()
);

-- Service-role only, like every other table: RLS on with no policies.
alter table allowed_emails enable row level security;
revoke all on allowed_emails from anon, authenticated;
-- Needed explicitly for tables created after 2026-10-30.
grant select, insert, update, delete on allowed_emails to service_role;
notify pgrst, 'reload schema';
