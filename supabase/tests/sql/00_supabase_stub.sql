-- TEST ONLY. A minimal stand-in for the parts of a Supabase project that the
-- migrations rely on. Run as the throwaway cluster's superuser.
-- It mirrors, as far as we know them, the defaults of a hosted project:
--   * roles anon / authenticated / service_role, and a NON-superuser `postgres`
--     that owns the database and runs the migrations;
--   * auth.users, auth.uid(), auth.jwt() reading request.jwt.claims;
--   * Supabase's permissive default privileges on schema public (GRANT ALL to
--     the API roles) — so the tests prove that our migrations switch them off.

create role anon          nologin noinherit;
create role authenticated nologin noinherit;
create role service_role  nologin noinherit bypassrls;
create role postgres      login createrole createdb;      -- deliberately not superuser, no BYPASSRLS
grant anon, authenticated, service_role to postgres with admin option;

alter database :"DBNAME" owner to postgres;
alter schema public owner to postgres;
grant usage on schema public to anon, authenticated, service_role;

create schema extensions authorization postgres;
grant usage on schema extensions to anon, authenticated, service_role;

alter default privileges for role postgres in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role, postgres;

create table auth.users (
  id                 uuid primary key default gen_random_uuid(),
  email              text unique,
  email_confirmed_at timestamptz,
  raw_user_meta_data jsonb not null default '{}',
  created_at         timestamptz not null default now()
);
-- What the migration role needs on auth.users: reference it, attach a trigger, read it.
grant select, references, trigger on auth.users to postgres;

create function auth.jwt() returns jsonb language sql stable as $$
  select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(auth.jwt() ->> 'sub', '')::uuid
$$;
create function auth.role() returns text language sql stable as $$
  select auth.jwt() ->> 'role'
$$;
grant execute on function auth.jwt(), auth.uid(), auth.role() to anon, authenticated, service_role, postgres;
