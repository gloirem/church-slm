-- Rights worked out once must equal rights worked out one by one, for every account, on invented and shuffled roles.
begin;
-- The definition of app.my_grants before 20270205090000, kept here as the reference.
create function tests.old_grants(p_permission text) returns table (organization_id uuid, scope_type text, region_id uuid, branch_id uuid)
language sql stable security definer set search_path = '' as $$
  select ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id
  from public.role_assignments ra
  join public.profiles pr         on pr.id = ra.profile_id and pr.status = 'active'
  join public.roles r             on r.id = ra.role_id and r.archived_at is null
  join public.role_permissions rp on rp.role_id = ra.role_id and rp.permission_code = p_permission
  join public.permissions pm      on pm.code = rp.permission_code
  left join public.organizations o on o.id = ra.organization_id
  where ra.profile_id = (select auth.uid()) and ra.revoked_at is null and ra.valid_from <= now() and (ra.valid_to is null or ra.valid_to > now())
    and (rp.scope_ceiling is null or app.scope_rank(ra.scope_type) <= app.scope_rank(rp.scope_ceiling))
    and ((ra.scope_type = 'platform' and pm.scope_kind = 'platform')
      or (ra.scope_type <> 'platform' and pm.scope_kind = 'tenant' and o.status = 'active' and app._module_enabled(ra.organization_id, pm.module_code)))
$$;
create function tests.rights_gaps() returns table (account text, what text, item text) language plpgsql set search_path = '' as $$
declare p record; c record; org record;
begin
  for p in select pr.id from public.profiles pr loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', p.id, 'role', 'authenticated')::text, true);
    for c in select code from public.permissions loop
      if exists ((select * from tests.old_grants(c.code) except all select * from app.my_grants(c.code)) union all (select * from app.my_grants(c.code) except all select * from tests.old_grants(c.code))) then
        return query select p.id::text, 'my_grants', c.code; end if;
    end loop;
    for org in select id from public.organizations loop
      if exists (with o as (select distinct pm.code, g.scope_type, g.region_id, g.branch_id from public.permissions pm cross join lateral tests.old_grants(pm.code) g where g.organization_id = org.id),
                 n as (select * from public.my_permissions(org.id)) (table o except all table n) union all (table n except all table o)) then
        return query select p.id::text, 'my_permissions', org.id::text; end if;
      return query select p.id::text, 'held_in', h.code from app.held_in(org.id) h
        where h.church_wide is distinct from (org.id = any (app.permission_org_ids(h.code)))
           or exists (select 1 from public.branches b where b.organization_id = org.id and (b.id = any (h.branches)) is distinct from (b.id = any (app.branch_ids(h.code))))
           or exists (select 1 from public.regions r where r.organization_id = org.id and (r.id = any (h.regions)) is distinct from (r.id = any (app.region_ids(h.code))));
      return query with n as (select l.profile_id, l.can_help from public.admin_logins(org.id) l),
        o as (select pr.id as profile_id, app.can_help_login(pr.id, org.id) as can_help from public.profiles pr
              where app.is_active() and org.id = any (app.org_ids())
                and (pr.id = p.id or exists (select 1 from public.role_assignments ra where ra.organization_id = org.id and ra.profile_id = pr.id and ra.revoked_at is null
                       and app.gov_sees_assignment(ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id)
                       and app.has_permission('access.view', ra.organization_id, ra.branch_id, ra.region_id))))
        select p.id::text, 'admin_logins', d.profile_id::text from ((table n except all table o) union all (table o except all table n)) d;
    end loop;
  end loop;
end $$;
select tests.row_count('RO01 [+] every account of the fixtures: the same rights, one by one and all at once', $q$ select * from tests.rights_gaps() $q$, 0);

-- Shuffled roles: every scope, ended, future and withdrawn roles, an archived role, ceilings, a suspended church, a church with few modules.
select setseed(0.42);
set local session_replication_role = replica;
insert into public.role_assignments (organization_id, profile_id, role_id, scope_type, region_id, branch_id, ministry_id, valid_from, valid_to, revoked_at)
select * from (
  select case when s.scope <> 'platform' then b.organization_id end, p.id, r.id, s.scope, case when s.scope = 'region' then b.region_id end, case when s.scope = 'branch' then b.id end, case when s.scope = 'ministry' then gen_random_uuid() end,
    now() + case when d.n < 0.1 then interval '10 days' else interval '-10 days' end,
    now() + case when d.n between 0.1 and 0.2 then interval '-1 day' when d.n between 0.2 and 0.3 then interval '1 day' end, case when random() < 0.1 then now() - interval '2 days' end
  from public.profiles p cross join public.branches b cross join public.roles r cross join (values ('platform'), ('organization'), ('region'), ('branch'), ('ministry')) s(scope) cross join lateral (select random() as n where p.id is not null and b.id is not null and r.id is not null and s.scope is not null) d
  where random() < 0.02 and (s.scope <> 'region' or b.region_id is not null)) x
on conflict do nothing;
update public.role_permissions set scope_ceiling = (array['branch', 'region', 'organization'])[1 + floor(random() * 3)::int] where random() < 0.15;
update public.roles set archived_at = now() where id in (select id from public.roles order by random() limit 2);
set local session_replication_role = origin;
select tests.row_count('RO02 [+] the shuffle gave a real variety of roles', $q$ select 1 where (select count(*) from public.role_assignments) > 150 and (select count(distinct scope_type) from public.role_assignments) = 5 $q$, 1);
select tests.row_count('RO03 [+] shuffled roles: the same rights, one by one and all at once', $q$ select * from tests.rights_gaps() $q$, 0);
set local session_replication_role = replica;
update public.organizations set status = 'suspended' where id = tests.org('org1');
set local session_replication_role = origin;
select tests.row_count('RO04 [+] a suspended church opens nothing, either way', $q$ select * from tests.rights_gaps() $q$, 0);
select tests.login('org1_admin');
select tests.rejects('RO05 [-] nobody calls the new inner functions directly', $q$ select * from app.held_in(tests.org('org1')) $q$);
rollback;
