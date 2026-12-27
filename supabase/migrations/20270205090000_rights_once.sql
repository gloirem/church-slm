-- Speed (owner, 27 Dec 2026: "start with free improvements"). No rule changes: who may see or do what is
-- exactly as before; only the number of times the same question is asked.
--   1. app.my_grants looks at each church's modules once, not once per role held.
--   2. my_permissions, the roles a person may give, and the pages Comptes and Accès work out every
--      permission in one pass (app.my_grants_all) instead of about a hundred.
--   3. Read functions ask "which branches may I see?" once per query instead of once per row.
-- supabase/tests/rights_once.test.sql compares the new answers with the former definitions.

create or replace function app.my_grants(p_permission text)
returns table (organization_id uuid, scope_type text, region_id uuid, branch_id uuid)
language sql stable security definer set search_path = '' as $$
  with pm as materialized (
    select p.code, p.scope_kind, p.module_code from public.permissions p where p.code = p_permission
  ), held as materialized (
    select ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id
    from public.role_assignments ra
    join public.profiles pr         on pr.id = ra.profile_id and pr.status = 'active'
    join public.roles r             on r.id = ra.role_id and r.archived_at is null
    join public.role_permissions rp on rp.role_id = ra.role_id and rp.permission_code = p_permission
    where ra.profile_id = (select auth.uid())
      and ra.revoked_at is null
      and ra.valid_from <= now()
      and (ra.valid_to is null or ra.valid_to > now())
      and (rp.scope_ceiling is null or app.scope_rank(ra.scope_type) <= app.scope_rank(rp.scope_ceiling))
  ), open_to as materialized (
    select o.id
    from public.organizations o cross join pm
    where o.id in (select h.organization_id from held h)
      and o.status = 'active' and pm.scope_kind = 'tenant'
      and app._module_enabled(o.id, pm.module_code)
  )
  select h.organization_id, h.scope_type, h.region_id, h.branch_id
  from held h cross join pm
  where (h.scope_type = 'platform' and pm.scope_kind = 'platform')
     or (h.scope_type <> 'platform' and h.organization_id in (select id from open_to))
$$;

/** Every permission of the signed-in person, with its scope: app.my_grants for all permissions at once. */
create function app.my_grants_all()
returns table (permission_code text, organization_id uuid, scope_type text, region_id uuid, branch_id uuid)
language sql stable security definer set search_path = '' as $$
  with held as materialized (
    select ra.role_id, ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id
    from public.role_assignments ra
    join public.profiles pr on pr.id = ra.profile_id and pr.status = 'active'
    join public.roles r     on r.id = ra.role_id and r.archived_at is null
    where ra.profile_id = (select auth.uid())
      and ra.revoked_at is null
      and ra.valid_from <= now()
      and (ra.valid_to is null or ra.valid_to > now())
  ), open_to as materialized (
    select o.id, m.module_code
    from public.organizations o
    cross join (select distinct p.module_code from public.permissions p where p.scope_kind = 'tenant') m
    where o.id in (select h.organization_id from held h)
      and o.status = 'active'
      and app._module_enabled(o.id, m.module_code)
  )
  select distinct rp.permission_code, h.organization_id, h.scope_type, h.region_id, h.branch_id
  from held h
  join public.role_permissions rp on rp.role_id = h.role_id
  join public.permissions pm      on pm.code = rp.permission_code
  where (rp.scope_ceiling is null or app.scope_rank(h.scope_type) <= app.scope_rank(rp.scope_ceiling))
    and ((h.scope_type = 'platform' and pm.scope_kind = 'platform')
      or (h.scope_type <> 'platform' and pm.scope_kind = 'tenant'
          and exists (select 1 from open_to t where t.id = h.organization_id and t.module_code = pm.module_code)))
$$;
revoke all on function app.my_grants_all() from public;

create or replace function public.my_permissions(org_id uuid)
returns table (permission_code text, scope_type text, region_id uuid, branch_id uuid)
language sql stable security definer set search_path = '' as $$
  select distinct g.permission_code, g.scope_type, g.region_id, g.branch_id
  from app.my_grants_all() g
  where g.organization_id = org_id
  order by 1, 2, 3, 4
$$;

/**
 * For one church, where the signed-in person holds each permission: the same answers as
 * app.permission_org_ids, app.region_ids and app.branch_ids, for every permission at once.
 */
create function app.held_in(p_organization_id uuid)
returns table (code text, church_wide boolean, regions uuid[], branches uuid[])
language sql stable security definer set search_path = '' as $$
  with g as materialized (select * from app.my_grants_all())
  select c.code,
    exists (select 1 from g where g.permission_code = c.code and g.scope_type = 'organization' and g.organization_id = p_organization_id),
    (select coalesce(array_agg(rg.id), '{}') from public.regions rg
     where rg.organization_id = p_organization_id
       and exists (select 1 from g where g.permission_code = c.code
                     and ((g.scope_type = 'organization' and g.organization_id = rg.organization_id) or (g.scope_type = 'region' and g.region_id = rg.id)))),
    (select coalesce(array_agg(b.id), '{}') from public.branches b
     where b.organization_id = p_organization_id
       and exists (select 1 from g where g.permission_code = c.code
                     and ((g.scope_type = 'organization' and g.organization_id = b.organization_id) or (g.scope_type = 'region' and g.region_id = b.region_id)
                          or (g.scope_type = 'branch' and g.branch_id = b.id))))
  from (select 'access.manage'::text as code union select 'access.view' union select rp.permission_code from public.role_permissions rp) c
$$;
revoke all on function app.held_in(uuid) from public;

-- The roles a person may give: the same rule, on app.held_in.
CREATE OR REPLACE FUNCTION app.grantable_roles(p_organization_id uuid)
 RETURNS TABLE(role_id uuid, church_wide boolean, branches uuid[])
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with held as materialized (
    select h.code, h.church_wide, h.branches from app.held_in(p_organization_id) h
  ), manage as (select h.church_wide, h.branches from held h where h.code = 'access.manage')
  select r.id,
    m.church_wide and app.scope_rank('organization') <= app.scope_rank(r.max_scope)
      and not exists (select 1 from public.role_permissions rp join held h on h.code = rp.permission_code where rp.role_id = r.id and not h.church_wide),
    case when app.scope_rank('branch') <= app.scope_rank(r.max_scope) then
      (select coalesce(array_agg(b.id), '{}') from public.branches b
       where b.organization_id = p_organization_id and b.id = any (m.branches)
         and not exists (select 1 from public.role_permissions rp join held h on h.code = rp.permission_code where rp.role_id = r.id and not b.id = any (h.branches)))
    else '{}'::uuid[] end
  from public.roles r cross join manage m
  where r.archived_at is null and r.max_scope <> 'platform' and (r.organization_id is null or r.organization_id = p_organization_id)
$function$;

CREATE OR REPLACE FUNCTION public.gov_access_register(p_organization_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o uuid := p_organization_id; v_wide boolean; v_regions uuid[]; v_branches uuid[];
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  -- What app.gov_sees_assignment answers for each line, worked out once.
  v_wide := o = any (app.permission_org_ids('access.view'));
  v_regions := app.region_ids('access.view');
  v_branches := app.branch_ids('access.view');
  if not (v_wide or cardinality(v_regions) > 0
          or exists (select 1 from public.branches b where b.organization_id = o and b.id = any (v_branches))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'assignments', (with gr as materialized (select * from app.grantable_roles(o)) select coalesce(jsonb_agg(jsonb_build_object(
        'id', ra.id, 'profile_id', ra.profile_id,
        'name', coalesce((select p.first_name || ' ' || p.last_name from public.persons p where p.profile_id = ra.profile_id and p.organization_id = o and p.archived_at is null limit 1),
                         nullif(btrim(pr.display_name), ''), u.email),
        'email', u.email, 'last_seen_at', greatest(pr.last_seen_at, u.last_sign_in_at),
        'role_id', r.id, 'role_code', r.code, 'role_name', r.name, 'scope_type', ra.scope_type,
        'branch_id', ra.branch_id, 'branch_name', b.name, 'valid_from', ra.valid_from, 'valid_to', ra.valid_to,
        'granted_by', (select g.display_name from public.profiles g where g.id = ra.granted_by),
        'is_me', ra.profile_id = (select auth.uid()),
        'can_revoke', ra.profile_id <> (select auth.uid()) and (case
          when ra.scope_type = 'organization' then exists (select 1 from gr where gr.role_id = ra.role_id and gr.church_wide)
          when ra.scope_type = 'branch' then exists (select 1 from gr where gr.role_id = ra.role_id and ra.branch_id = any (gr.branches))
          else app.can_grant(ra.role_id, ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id) end))
        order by lower(coalesce(pr.display_name, u.email)), r.code), '[]'::jsonb)
      from public.role_assignments ra
      join public.roles r on r.id = ra.role_id
      join public.profiles pr on pr.id = ra.profile_id
      left join auth.users u on u.id = ra.profile_id
      left join public.branches b on b.id = ra.branch_id
      where ra.organization_id = o and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now()) and r.code <> 'member'
        and ((ra.scope_type in ('organization', 'ministry') and v_wide) or ra.region_id = any (v_regions) or ra.branch_id = any (v_branches))),
    'members_with_access', (select count(*) from public.role_assignments ra join public.roles r on r.id = ra.role_id
      where ra.organization_id = o and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now()) and r.code = 'member'
        and ((ra.scope_type in ('organization', 'ministry') and v_wide) or ra.region_id = any (v_regions) or ra.branch_id = any (v_branches))),
    'invitations', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'email', i.email, 'role_name', r.name, 'role_code', r.code, 'scope_type', i.scope_type, 'branch_name', b.name,
        'expires_at', i.expires_at, 'invited_by', (select g.display_name from public.profiles g where g.id = i.invited_by)) order by i.created_at desc), '[]'::jsonb)
      from public.invitations i join public.roles r on r.id = i.role_id left join public.branches b on b.id = i.branch_id
      where i.organization_id = o and i.status = 'pending' and i.expires_at > now() and r.code <> 'member'
        and ((i.scope_type in ('organization', 'ministry') and v_wide) or i.region_id = any (v_regions) or i.branch_id = any (v_branches))),
    'ended', (select coalesce(jsonb_agg(x.j order by x.at desc), '[]'::jsonb) from (
      select jsonb_build_object('id', ra.id, 'name', coalesce(nullif(btrim(pr.display_name), ''), u.email), 'role_name', r.name, 'scope_type', ra.scope_type,
               'branch_name', b.name, 'ended_at', coalesce(ra.revoked_at, ra.valid_to),
               'ended_by', (select g.display_name from public.profiles g where g.id = ra.revoked_by)) as j, coalesce(ra.revoked_at, ra.valid_to) as at
      from public.role_assignments ra join public.roles r on r.id = ra.role_id join public.profiles pr on pr.id = ra.profile_id
      left join auth.users u on u.id = ra.profile_id left join public.branches b on b.id = ra.branch_id
      where ra.organization_id = o and r.code <> 'member' and coalesce(ra.revoked_at, ra.valid_to) between now() - interval '90 days' and now()
        and ((ra.scope_type in ('organization', 'ministry') and v_wide) or ra.region_id = any (v_regions) or ra.branch_id = any (v_branches))
      order by 2 desc limit 50) x)
  );
end $function$;

CREATE OR REPLACE FUNCTION public.admin_accounts(p_organization_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare o uuid := p_organization_id; v_wide boolean; v_regions uuid[]; v_branches uuid[];
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  -- What app.gov_sees_assignment answers for each line, worked out once.
  v_wide := o = any (app.permission_org_ids('access.view'));
  v_regions := app.region_ids('access.view');
  v_branches := app.branch_ids('access.view');
  if not (v_wide or cardinality(v_regions) > 0
          or exists (select 1 from public.branches b where b.organization_id = o and b.id = any (v_branches))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (with gr as materialized (select * from app.grantable_roles(o)) select coalesce(jsonb_agg(a.j order by a.sort), '[]'::jsonb) from (
    select lower(coalesce(pe.last_name || ' ' || pe.first_name, nullif(btrim(pr.display_name), ''), u.email)) as sort,
      jsonb_build_object(
        'profile_id', pr.id,
        'name', coalesce(pe.first_name || ' ' || pe.last_name, nullif(btrim(pr.display_name), ''), u.email),
        'email', u.email, 'last_seen_at', greatest(pr.last_seen_at, u.last_sign_in_at), 'status', pr.status,
        'person_id', pe.id, 'branch_name', pb.name,
        'is_me', pr.id = (select auth.uid()),
        'roles', (select coalesce(jsonb_agg(jsonb_build_object('id', ra.id, 'role_name', r.name, 'role_code', r.code, 'scope_type', ra.scope_type,
                    'branch_name', b.name,
                    'can_revoke', ra.profile_id <> (select auth.uid()) and (case
          when ra.scope_type = 'organization' then exists (select 1 from gr where gr.role_id = ra.role_id and gr.church_wide)
          when ra.scope_type = 'branch' then exists (select 1 from gr where gr.role_id = ra.role_id and ra.branch_id = any (gr.branches))
          else app.can_grant(ra.role_id, ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id) end))
                    order by r.code), '[]'::jsonb)
                  from public.role_assignments ra join public.roles r on r.id = ra.role_id left join public.branches b on b.id = ra.branch_id
                  where ra.organization_id = o and ra.profile_id = pr.id and ra.revoked_at is null
                    and (ra.valid_to is null or ra.valid_to > now()) and r.code <> 'member')
      ) as j
    from public.profiles pr
    left join auth.users u on u.id = pr.id
    left join lateral (select p.id, p.first_name, p.last_name, p.primary_branch_id from public.persons p
                       where p.profile_id = pr.id and p.organization_id = o and p.archived_at is null limit 1) pe on true
    left join public.branches pb on pb.id = pe.primary_branch_id
    where exists (select 1 from public.role_assignments ra where ra.organization_id = o and ra.profile_id = pr.id
                    and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now())
                    and ((ra.scope_type in ('organization', 'ministry') and v_wide) or ra.region_id = any (v_regions) or ra.branch_id = any (v_branches)))
  ) a);
end $function$;

/** Same lines as before; "can help" follows app.can_help_login, which stays the rule for the action itself. */
create or replace function public.admin_logins(p_organization_id uuid)
returns table (profile_id uuid, phone text, internal_email boolean, can_help boolean)
language sql stable security definer set search_path = '' as $$
  with ok as materialized (
    select (select auth.uid()) as me where app.is_active() and p_organization_id = any (app.org_ids())
  ), held as materialized (
    select h.* from app.held_in(p_organization_id) h where exists (select 1 from ok)
  ), v as materialized (select * from held where code = 'access.view'),
  seen as materialized (
    select distinct ra.profile_id
    from public.role_assignments ra cross join v
    where ra.organization_id = p_organization_id and ra.revoked_at is null
      and ((ra.scope_type in ('organization', 'ministry') and v.church_wide) or ra.region_id = any (v.regions) or ra.branch_id = any (v.branches))
      and case when ra.branch_id is not null then ra.branch_id = any (v.branches)
               when ra.region_id is not null then ra.region_id = any (v.regions)
               else v.church_wide end
  )
  select pr.id, l.phone, app.is_internal_email(u.email),
    pr.id <> ok.me
    and exists (select 1 from public.role_assignments ra where ra.profile_id = pr.id and ra.organization_id = p_organization_id and ra.revoked_at is null)
    and not exists (
      select 1 from public.role_assignments ra
      where ra.profile_id = pr.id and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now())
        and (ra.organization_id is distinct from p_organization_id
             or exists (
               select 1 from held h
               where (h.code = 'access.manage' or h.code in (select rp.permission_code from public.role_permissions rp where rp.role_id = ra.role_id))
                 and not case when ra.branch_id is not null then ra.branch_id = any (h.branches)
                              when ra.region_id is not null then ra.region_id = any (h.regions)
                              else h.church_wide end)))
  from ok cross join public.profiles pr
  left join public.login_phones l on l.profile_id = pr.id
  left join auth.users u on u.id = pr.id
  where pr.id = ok.me or pr.id in (select s.profile_id from seen s)
$$;

create or replace function app.overseen_ministry_ids(p_permission text)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(m.id), '{}')
  from public.ministries m
  where (m.branch_id is null and m.organization_id = any ((select app.permission_org_ids(p_permission))::uuid[]))
     or m.branch_id = any ((select app.branch_ids(p_permission))::uuid[])
$$;

create or replace function app.gov_scope(p_permission text, p_org uuid, p_branch uuid)
returns uuid[] language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(b.id), '{}')
  from public.branches b
  where b.organization_id = p_org and b.archived_at is null
    and b.id = any ((select app.branch_ids(p_permission))::uuid[])
    and (p_branch is null or b.id = p_branch)
$$;

-- In every read function written in SQL, `x = any (app.branch_ids('…'))` asked the question again for each row.
-- `any ((select app.branch_ids('…'))::uuid[])` asks it once per query, as the row-level policies already do.
-- Only calls with no argument or a fixed text are touched: their answer cannot change within a query.
do $do$
declare f record; v_new text;
begin
  for f in
    select p.oid, pg_get_functiondef(p.oid) as def
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace join pg_language l on l.oid = p.prolang
    where n.nspname in ('app', 'public') and p.prokind = 'f' and l.lanname = 'sql' and p.provolatile = 's'
  loop
    v_new := regexp_replace(f.def, 'any\s*\(\s*(app\.\w+\((?:''[^'']*'')?\))\s*\)', 'any ((select \1)::uuid[])', 'g');
    if v_new <> f.def then execute v_new; end if;
  end loop;
end $do$;
