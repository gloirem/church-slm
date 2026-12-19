-- TEST ONLY. Tiny assertion kit: every assertion returns one line starting with
-- PASS or FAIL; run.sh counts them. Statements under test are passed as text and
-- executed with the CURRENT role (the functions are SECURITY INVOKER), so they
-- hit RLS exactly as an API request would.

create schema tests;
grant usage on schema tests to anon, authenticated;

-- ---- identity switching (transaction-local: use inside begin … rollback) ----
create function tests.uid(p_email text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from auth.users where email = p_email || '@example.test'
$$;

-- Become the API role `authenticated` with this user's JWT claims.
create function tests.login(p_email text) returns void language plpgsql as $$
declare v_uid uuid;
begin
  perform set_config('role', 'none', true);
  v_uid := tests.uid(p_email);
  if v_uid is null then raise exception 'unknown test user %', p_email; end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_uid, 'role', 'authenticated', 'email', p_email || '@example.test')::text, true);
  perform set_config('role', 'authenticated', true);
end $$;

create function tests.anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  perform set_config('role', 'anon', true);
end $$;

-- Back to the session (fixture) role. Used only for fixture changes inside a test.
create function tests.owner() returns void language plpgsql as $$
begin
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- ---- fixture lookups (so tests read by name, not by uuid) ----
create function tests.org(p_slug text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.organizations where slug = p_slug $$;
create function tests.branch(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.branches where code = p_code $$;
create function tests.region(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.regions where code = p_code $$;
create function tests.person(p_last_name text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.persons where last_name = p_last_name $$;
create function tests.role(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.roles where code = p_code $$;
create function tests.plan(p_code text) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.plans where code = p_code $$;
-- The ten tables the public website reads (nine of Phase 2 plus
-- website_sections). The ONLY tables on which anon holds a privilege (SELECT)
-- and a policy (<table>_public_select).
create function tests.public_content_tables() returns text[]
language sql immutable as $$
  select array['organization_public_profiles', 'media_assets', 'website_pages', 'website_navigation',
               'sermon_series', 'sermons', 'announcements', 'events', 'service_schedules',
               'website_sections']
$$;
create function tests.sha(p_token text) returns text
language sql immutable as $$ select encode(sha256(convert_to(p_token, 'UTF8')), 'hex') $$;

-- ---- assertions ----
create function tests.report(p_ok boolean, p_name text, p_detail text default null) returns text
language sql as $$
  select case when p_ok then 'PASS  ' else 'FAIL  ' end || p_name
         || case when p_ok or p_detail is null then '' else '   <-- ' || p_detail end
$$;

-- The query returns exactly p_want rows (an error is a failure).
create function tests.row_count(p_name text, p_sql text, p_want bigint) returns text
language plpgsql as $$
declare v_got bigint;
begin
  execute format('select count(*) from (%s) q', p_sql) into v_got;
  return tests.report(v_got = p_want, p_name, format('expected %s rows, got %s', p_want, v_got));
exception when others then
  return tests.report(false, p_name, format('unexpected error %s: %s', sqlstate, sqlerrm));
end $$;

-- The write statement succeeds and touches exactly p_want rows. p_want = 0 is
-- how RLS refuses an UPDATE/DELETE: silently, by matching nothing.
create function tests.affects(p_name text, p_sql text, p_want bigint) returns text
language plpgsql as $$
declare v_got bigint;
begin
  execute p_sql;
  get diagnostics v_got = row_count;
  return tests.report(v_got = p_want, p_name, format('expected %s rows affected, got %s', p_want, v_got));
exception when others then
  return tests.report(false, p_name, format('unexpected error %s: %s', sqlstate, sqlerrm));
end $$;

-- The statement must fail, with this SQLSTATE (42501 = insufficient privilege /
-- RLS violation, 23503 = foreign key, 23514 = check/invariant). The statement's
-- effects are rolled back either way.
create function tests.rejects(p_name text, p_sql text, p_sqlstate text default '42501') returns text
language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    return tests.report(sqlstate = p_sqlstate, p_name,
                        format('expected SQLSTATE %s, got %s: %s', p_sqlstate, sqlstate, sqlerrm));
  end;
  return tests.report(false, p_name, 'statement succeeded but should have been rejected');
end $$;

-- A read is "denied" when it errors with 42501 or returns no row.
create function tests.sees_nothing(p_name text, p_sql text) returns text
language plpgsql as $$
declare v_got bigint;
begin
  execute format('select count(*) from (%s) q', p_sql) into v_got;
  return tests.report(v_got = 0, p_name, format('expected 0 rows, got %s', v_got));
exception
  when insufficient_privilege then return tests.report(true, p_name);
  when others then return tests.report(false, p_name, format('unexpected error %s: %s', sqlstate, sqlerrm));
end $$;

-- Total number of rows the current role can read across ALL public tables,
-- optionally leaving out the named ones (the public-content tables of Phase 2,
-- whose visibility is tested row by row in cms.test.sql).
create function tests.visible_rows_everywhere(p_except text[] default '{}') returns bigint
language plpgsql as $$
declare t text; v_n bigint; v_total bigint := 0;
begin
  for t in select tablename from pg_tables where schemaname = 'public' and tablename <> all (p_except) loop
    begin
      execute format('select count(*) from public.%I', t) into v_n;
      v_total := v_total + v_n;
    exception when insufficient_privilege then null;
    end;
  end loop;
  return v_total;
end $$;

grant execute on all functions in schema tests to anon, authenticated;
