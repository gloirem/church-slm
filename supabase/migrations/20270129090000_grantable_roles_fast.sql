-- Comptes: the invitation form had vanished for the owner. Working out which
-- roles he may give asked app.can_grant 150 times (30 roles, church-wide and in
-- each local church), over ten seconds, past the eight-second limit. The same
-- rule is now worked out once per permission. app.can_grant itself, which
-- guards every write, is unchanged.

-- For each living role: may the caller give it church-wide, and in which local
-- churches? Same answer as app.can_grant for those two scopes.
create function app.grantable_roles(p_organization_id uuid)
returns table (role_id uuid, church_wide boolean, branches uuid[])
language sql stable security definer set search_path = '' as $$
  with held as materialized (
    select p.code, p_organization_id = any (app.permission_org_ids(p.code)) as church_wide, app.branch_ids(p.code) as branches
    from (select 'access.manage'::text as code union select rp.permission_code from public.role_permissions rp) p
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
$$;
revoke all on function app.grantable_roles(uuid) from public;

create or replace function public.gov_grantable_roles(p_organization_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.code), '[]'::jsonb) from (
    select r.code, jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name, 'max_scope', r.max_scope,
             'organization', g.church_wide,
             'branches', (select coalesce(jsonb_agg(b.id), '[]'::jsonb) from public.branches b where b.id = any (g.branches) and b.archived_at is null)) as j
    from app.grantable_roles(p_organization_id) g join public.roles r on r.id = g.role_id
    where app.is_active() and p_organization_id = any (app.org_ids()) and r.code not in ('member', 'super_administrator')
  ) x
  where (x.j ->> 'organization')::boolean or jsonb_array_length(x.j -> 'branches') > 0
$$;

-- The register and Comptes use it too, and show the last sign-in.
create or replace function public.gov_access_register(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id;
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not (o = any (app.permission_org_ids('access.view')) or cardinality(app.region_ids('access.view')) > 0
          or exists (select 1 from public.branches b where b.organization_id = o and b.id = any (app.branch_ids('access.view')))) then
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
        and app.gov_sees_assignment(ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id)),
    'members_with_access', (select count(*) from public.role_assignments ra join public.roles r on r.id = ra.role_id
      where ra.organization_id = o and ra.revoked_at is null and (ra.valid_to is null or ra.valid_to > now()) and r.code = 'member'
        and app.gov_sees_assignment(ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id)),
    'invitations', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', i.id, 'email', i.email, 'role_name', r.name, 'role_code', r.code, 'scope_type', i.scope_type, 'branch_name', b.name,
        'expires_at', i.expires_at, 'invited_by', (select g.display_name from public.profiles g where g.id = i.invited_by)) order by i.created_at desc), '[]'::jsonb)
      from public.invitations i join public.roles r on r.id = i.role_id left join public.branches b on b.id = i.branch_id
      where i.organization_id = o and i.status = 'pending' and i.expires_at > now() and r.code <> 'member'
        and app.gov_sees_assignment(i.organization_id, i.scope_type, i.region_id, i.branch_id)),
    'ended', (select coalesce(jsonb_agg(x.j order by x.at desc), '[]'::jsonb) from (
      select jsonb_build_object('id', ra.id, 'name', coalesce(nullif(btrim(pr.display_name), ''), u.email), 'role_name', r.name, 'scope_type', ra.scope_type,
               'branch_name', b.name, 'ended_at', coalesce(ra.revoked_at, ra.valid_to),
               'ended_by', (select g.display_name from public.profiles g where g.id = ra.revoked_by)) as j, coalesce(ra.revoked_at, ra.valid_to) as at
      from public.role_assignments ra join public.roles r on r.id = ra.role_id join public.profiles pr on pr.id = ra.profile_id
      left join auth.users u on u.id = ra.profile_id left join public.branches b on b.id = ra.branch_id
      where ra.organization_id = o and r.code <> 'member' and coalesce(ra.revoked_at, ra.valid_to) between now() - interval '90 days' and now()
        and app.gov_sees_assignment(ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id)
      order by 2 desc limit 50) x)
  );
end $$;

create or replace function public.admin_accounts(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id;
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not (o = any (app.permission_org_ids('access.view')) or cardinality(app.region_ids('access.view')) > 0
          or exists (select 1 from public.branches b where b.organization_id = o and b.id = any (app.branch_ids('access.view')))) then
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
                    and app.gov_sees_assignment(ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id))
  ) a);
end $$;
