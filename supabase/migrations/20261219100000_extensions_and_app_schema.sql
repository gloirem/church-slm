-- Phase 1 foundation · 01 · extensions, private schema, privilege defaults, generic triggers.
-- Design: 02-database-security.md §1, §6.1.

-- ---------------------------------------------------------------------------
-- Extensions (kept out of `public`, Supabase convention).
-- gen_random_uuid() and sha256() are built in, so pgcrypto is not needed.
-- ---------------------------------------------------------------------------
create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;   -- name search on persons

-- ---------------------------------------------------------------------------
-- Private schema for helpers. It must NOT be added to the API's exposed schemas.
-- `authenticated` needs USAGE because RLS policy expressions are evaluated with
-- the caller's privileges; `anon` gets nothing here.
-- ---------------------------------------------------------------------------
create schema if not exists app;
revoke all on schema app from public;
grant usage on schema app to authenticated;

-- ---------------------------------------------------------------------------
-- Default deny for everything this migration role creates from now on.
-- Supabase ships default privileges that GRANT ALL on new public tables,
-- functions and sequences to anon/authenticated; PostgreSQL itself grants
-- EXECUTE on new functions to PUBLIC. Both are switched off so that every grant
-- in these migrations is explicit. (The per-schema form cannot remove the global
-- PUBLIC execute default, hence the first, schema-less statement.)
-- ---------------------------------------------------------------------------
alter default privileges revoke execute on functions from public;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Generic helpers that do not depend on any table.
-- ---------------------------------------------------------------------------

-- Scope ordering: an assignment at a wider scope covers the narrower ones.
create function app.scope_rank(p_scope text) returns int
language sql immutable parallel safe set search_path = '' as $$
  select case p_scope
    when 'platform' then 5 when 'organization' then 4 when 'region' then 3
    when 'branch' then 2 when 'ministry' then 1 end
$$;

-- True when the statement comes through the API as an end user. SECURITY INVOKER
-- on purpose: inside a SECURITY DEFINER function current_user is the owner, so
-- vetted RPCs (and service-role/back-office sessions) are not "API users".
create function app.is_api_user() returns boolean
language sql stable set search_path = '' as $$
  select current_user in ('authenticated', 'anon')
$$;

-- created_by / updated_by / updated_at are stamped server-side so a client
-- cannot forge them. Columns are optional per table (looked up through jsonb).
create function app.stamp() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_cols jsonb := to_jsonb(new);
begin
  if tg_op = 'INSERT' then
    if v_cols ? 'created_by' and v_uid is not null then new.created_by := v_uid; end if;
  else
    if v_cols ? 'created_by' then new.created_by := old.created_by; end if;
    if v_cols ? 'created_at' then new.created_at := old.created_at; end if;
  end if;
  if v_cols ? 'updated_by' and v_uid is not null then new.updated_by := v_uid; end if;
  if v_cols ? 'updated_at' then new.updated_at := now(); end if;
  return new;
end $$;

-- A row never changes tenant. Applies to every role, including service_role.
create function app.lock_tenant_key() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception '%.organization_id is immutable', tg_table_name using errcode = '42501';
  end if;
  return new;
end $$;

-- Append-only tables: no UPDATE, DELETE or TRUNCATE for anyone (table owner
-- included). Retention/erasure jobs must go through a reviewed migration.
create function app.append_only() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only (% rejected)', tg_table_name, tg_op using errcode = '42501';
end $$;

grant execute on function app.scope_rank(text), app.is_api_user() to authenticated;
