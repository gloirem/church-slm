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
create extension pgcrypto schema extensions;

alter default privileges for role postgres in schema public grant all on tables    to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;
alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role, postgres;

create table auth.users (
  last_sign_in_at timestamptz,
  id                 uuid primary key default gen_random_uuid(),
  email              text unique,
  email_confirmed_at timestamptz,
  encrypted_password text,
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

-- Storage (Division 10 private documents). The columns the policies use, as on a hosted project:
-- buckets(id, name, public, file_size_limit, allowed_mime_types), objects(bucket_id, name, owner, owner_id, metadata).
-- Hosted projects let the migration role create policies on storage.objects; here postgres owns it.
create schema storage authorization postgres;
grant usage on schema storage to anon, authenticated, service_role;
create table storage.buckets (
  id                 text primary key,
  name               text not null,
  public             boolean not null default false,
  file_size_limit    bigint,
  allowed_mime_types text[],
  owner              uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create table storage.objects (
  id         uuid primary key default gen_random_uuid(),
  bucket_id  text references storage.buckets (id),
  name       text,
  owner      uuid,
  owner_id   text,
  metadata   jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (bucket_id, name)
);
alter table storage.buckets owner to postgres;
alter table storage.objects owner to postgres;
alter table storage.objects enable row level security;
grant all on storage.objects, storage.buckets to anon, authenticated, service_role;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1]
$$;
grant execute on function storage.foldername(text) to anon, authenticated, service_role, postgres;
