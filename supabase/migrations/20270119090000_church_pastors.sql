-- CHURCH OS · Administration → Paramètres (as in SLM App v7.5): the church's
-- list of pastors, which the interview form offers ("Pasteurs des églises et
-- pasteurs déclarés dans Paramètres"). Kept by holders of settings.manage;
-- names readable by the church's staff.

create table public.church_pastors (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid,
  name            text not null check (char_length(btrim(name)) between 1 and 120),
  sort_order      integer not null default 100 check (sort_order between 1 and 999),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id)
);
create unique index church_pastors_name_idx on public.church_pastors (organization_id, lower(btrim(name))) where archived_at is null;
create index church_pastors_branch_idx on public.church_pastors (branch_id) where branch_id is not null;

create trigger church_pastors_lock_tenant before update on public.church_pastors
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.church_pastors
  for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.church_pastors
  for each row execute function app.audit();

grant all on public.church_pastors to service_role;
grant select, insert, update on public.church_pastors to authenticated;
alter table public.church_pastors enable row level security;
create policy church_pastors_select on public.church_pastors for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy church_pastors_insert on public.church_pastors for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]));
create policy church_pastors_update on public.church_pastors for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]));

-- The interview form offers these pastors first, then 7.5's and those already used.
create or replace function public.interview_counselors(p_organization_id uuid)
returns table (name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not app.is_active()
     or (cardinality(app.branch_ids('care.appointments.manage')) = 0 and cardinality(app.branch_ids('care.interviews.all')) = 0) then
    raise exception 'for those who record interviews' using errcode = '42501';
  end if;
  return query
  select distinct n
  from (
    select btrim(c.name) as n from public.church_pastors c
    where c.organization_id = p_organization_id and c.archived_at is null
    union all
    select btrim(x.data ->> 'pasteur')
    from public.v75_records x where x.organization_id = p_organization_id and x.collection = 'branches'
    union all
    select btrim(p #>> '{}')
    from public.v75_records x, jsonb_array_elements(case when jsonb_typeof(x.data -> 'pasteurs') = 'array' then x.data -> 'pasteurs' else '[]' end) p
    where x.organization_id = p_organization_id and x.collection = 'config'
    union all
    select btrim(i.counselor_name) from public.pastoral_interviews i
    where i.organization_id = p_organization_id and i.counselor_name is not null
  ) s
  where n is not null and n <> '' and char_length(n) <= 120
  order by n;
end $$;

-- Administration → Églises, as in 7.5: telephone, email, pastor, location and
-- founding date of each local church. Filled once from the 7.5 copy already
-- applied (the church's own data); empty elsewhere.
alter table public.branches
  add column phone       text check (phone is null or char_length(phone) <= 40),
  add column email       text check (email is null or char_length(email) <= 200),
  add column pastor_name text check (pastor_name is null or char_length(pastor_name) <= 120),
  add column location    text check (location is null or char_length(location) <= 200),
  add column founded_on  date;

update public.branches b set
  phone       = coalesce(b.phone, app.v75_text(x.data, 'telephone', 40)),
  email       = coalesce(b.email, app.v75_text(x.data, 'email', 200)),
  pastor_name = coalesce(b.pastor_name, app.v75_text(x.data, 'pasteur', 120)),
  location    = coalesce(b.location, app.v75_text(x.data, 'localisation', 200)),
  address     = coalesce(b.address, app.v75_text(x.data, 'adresse')),
  founded_on  = coalesce(b.founded_on, app.v75_date(x.data ->> 'dateCreation'))
from public.v75_records x
where x.collection = 'branches' and x.target_table = 'branches' and x.target_id = b.id;

-- Administration → Comptes: every login of the church (members included), its
-- person record, and the roles it holds. Same reach as the access register.
create or replace function public.admin_accounts(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o uuid := p_organization_id;
begin
  if not (app.is_active() and o = any (app.org_ids())) then raise exception 'not allowed' using errcode = '42501'; end if;
  if not (o = any (app.permission_org_ids('access.view')) or cardinality(app.region_ids('access.view')) > 0
          or exists (select 1 from public.branches b where b.organization_id = o and b.id = any (app.branch_ids('access.view')))) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return (select coalesce(jsonb_agg(a.j order by a.sort), '[]'::jsonb) from (
    select lower(coalesce(pe.last_name || ' ' || pe.first_name, nullif(btrim(pr.display_name), ''), u.email)) as sort,
      jsonb_build_object(
        'profile_id', pr.id,
        'name', coalesce(pe.first_name || ' ' || pe.last_name, nullif(btrim(pr.display_name), ''), u.email),
        'email', u.email, 'last_seen_at', pr.last_seen_at, 'status', pr.status,
        'person_id', pe.id, 'branch_name', pb.name,
        'is_me', pr.id = (select auth.uid()),
        'roles', (select coalesce(jsonb_agg(jsonb_build_object('id', ra.id, 'role_name', r.name, 'role_code', r.code, 'scope_type', ra.scope_type,
                    'branch_name', b.name,
                    'can_revoke', ra.profile_id <> (select auth.uid()) and app.can_grant(ra.role_id, ra.organization_id, ra.scope_type, ra.region_id, ra.branch_id))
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
revoke all on function public.admin_accounts(uuid) from public, anon;
grant execute on function public.admin_accounts(uuid) to authenticated;
