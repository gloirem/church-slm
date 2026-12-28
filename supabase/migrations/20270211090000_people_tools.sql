-- Stage 5 of the church's merged file ("Base de données"): incomplete records, extractions with saved filters,
-- statistics, documents of a member, families named automatically, card validity, wishes marked as sent.

-- ---------------------------------------------------------------------------
-- 1. Columns
-- ---------------------------------------------------------------------------
alter table public.members add column card_valid_until date;
alter table public.ministries add column meeting_time text check (meeting_time is null or char_length(meeting_time) <= 160);
alter table public.branches
  add column addr_number  text check (addr_number is null or char_length(addr_number) <= 12),
  add column addr_avenue  text check (addr_avenue is null or char_length(addr_avenue) <= 120),
  add column addr_quarter text check (addr_quarter is null or char_length(addr_quarter) <= 80),
  add column addr_commune text check (addr_commune is null or char_length(addr_commune) <= 80),
  add column addr_city    text check (addr_city is null or char_length(addr_city) <= 80),
  add column addr_country text check (addr_country is null or addr_country ~ '^[A-Z]{2}$');
-- A family keeps the name worked out from the husband until somebody renames it.
alter table public.households add column named_by_hand boolean not null default false;
create function app.household_named() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.name is distinct from old.name then new.named_by_hand := true; end if;
  return new;
end $$;
create trigger household_named before update of name on public.households for each row execute function app.household_named();
alter table public.membership_requests
  add column acknowledged_at timestamptz,
  add column refusal_reason  text check (refusal_reason is null or char_length(refusal_reason) <= 200);

/** The churches where the reader holds a permission, in one local church at least. */
create function app.orgs_where(p_permission text) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct b.organization_id), '{}') from public.branches b where b.id = any (app.branch_ids(p_permission))
$$;
revoke all on function app.orgs_where(text) from public;
grant execute on function app.orgs_where(text) to authenticated;
alter table public.access_logs drop constraint access_logs_event_check;
alter table public.access_logs add constraint access_logs_event_check check (event in ('login', 'login_failed', 'logout', 'export', 'sensitive_read', 'break_glass', 'import', 'person_file'));

-- ---------------------------------------------------------------------------
-- 2. Tables
-- ---------------------------------------------------------------------------
-- Filters of the Extractions page, shared by the church office.
create table public.people_filters (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  name            text not null check (char_length(btrim(name)) between 1 and 80),
  query           jsonb not null check (jsonb_typeof(query) = 'object' and pg_column_size(query) <= 8000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid
);
create unique index people_filters_name_idx on public.people_filters (organization_id, lower(btrim(name)));
create trigger people_filters_lock_tenant before update on public.people_filters for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.people_filters for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.people_filters for each row execute function app.audit();
alter table public.people_filters enable row level security;
revoke all on public.people_filters from anon, authenticated;
grant all on public.people_filters to service_role;
grant select, insert, update, delete on public.people_filters to authenticated;
create policy people_filters_select on public.people_filters for select to authenticated using (organization_id = any ((select app.org_ids())::uuid[]) and organization_id = any ((select app.orgs_where('persons.view'))::uuid[]));
create policy people_filters_insert on public.people_filters for insert to authenticated with check (organization_id = any ((select app.org_ids())::uuid[]) and organization_id = any ((select app.orgs_where('persons.edit'))::uuid[]));
create policy people_filters_update on public.people_filters for update to authenticated using (organization_id = any ((select app.org_ids())::uuid[]) and organization_id = any ((select app.orgs_where('persons.edit'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and organization_id = any ((select app.orgs_where('persons.edit'))::uuid[]));
create policy people_filters_delete on public.people_filters for delete to authenticated using (organization_id = any ((select app.org_ids())::uuid[]) and organization_id = any ((select app.orgs_where('persons.edit'))::uuid[]));

-- Documents of a person: identity papers, certificates, forms. Only for whoever may edit the record, because an
-- identity paper says more than the register does.
create table public.person_files (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  person_id       uuid not null,
  name            text not null check (char_length(btrim(name)) between 1 and 120),
  data            text not null check (data ~ '^data:(image/jpeg|application/pdf);base64,[A-Za-z0-9+/=]+$' and char_length(data) <= 2800000),
  added_by        uuid,
  added_by_name   text,
  created_at      timestamptz not null default now(),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index person_files_person_idx on public.person_files (organization_id, person_id, created_at);
create trigger person_files_lock_tenant before update on public.person_files for each row execute function app.lock_tenant_key();
alter table public.person_files enable row level security;
revoke all on public.person_files from anon, authenticated;
grant all on public.person_files to service_role;
grant select on public.person_files to authenticated;
create policy person_files_select on public.person_files for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.persons p where p.id = person_id and p.primary_branch_id = any ((select app.branch_ids('persons.edit'))::uuid[])));

-- Wishes already sent, so that two people do not write to the same member.
create table public.celebration_sends (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  person_id       uuid not null,
  kind            text not null check (kind in ('birthday', 'wedding', 'baptism')),
  occurs_on       date not null,
  sent_by         uuid,
  sent_at         timestamptz not null default now(),
  unique (person_id, kind, occurs_on),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index celebration_sends_org_idx on public.celebration_sends (organization_id, person_id);
create trigger celebration_sends_lock_tenant before update on public.celebration_sends for each row execute function app.lock_tenant_key();
alter table public.celebration_sends enable row level security;
revoke all on public.celebration_sends from anon, authenticated;
grant all on public.celebration_sends to service_role;
grant select on public.celebration_sends to authenticated;
create policy celebration_sends_select on public.celebration_sends for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and exists (select 1 from public.persons p where p.id = person_id and p.primary_branch_id = any ((select app.branch_ids('persons.view'))::uuid[])));

-- ---------------------------------------------------------------------------
-- 3. Who misses what: the same list as in the church's file.
-- ---------------------------------------------------------------------------
create function app.missing_details(p_person uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select array_remove(array[
    case when p.gender is null then 'gender' end,
    case when nullif(btrim(p.phone), '') is null then 'phone' end,
    case when p.primary_branch_id is null then 'branch' end,
    case when p.date_of_birth is null then 'born' end,
    case when p.custom_fields ->> 'etat_civil' = 'Marié(e)'
          and not exists (select 1 from public.person_relationships r where r.organization_id = p.organization_id and r.kind = 'spouse' and r.archived_at is null
                            and p.id in (r.person_id, r.related_person_id)) then 'spouse' end,
    case when p.custom_fields ->> 'etat_civil' = 'Marié(e)' and nullif(btrim(p.custom_fields ->> 'nb_enfants'), '') is null then 'children' end], null)
  from public.persons p where p.id = p_person
$$;
/** Whether a person is in this department, or in any of them (null). */
create function app.in_department(p_person uuid, p_department uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.ministry_members mm join public.ministries g on g.id = mm.ministry_id
                  where mm.person_id = p_person and mm.left_on is null and g.status = 'active' and (p_department is null or g.id = p_department))
$$;
revoke all on function app.missing_details(uuid), app.in_department(uuid, uuid), app.household_named() from public;
grant execute on function app.missing_details(uuid), app.in_department(uuid, uuid) to authenticated;

-- The register: incomplete or complete records, a department or none, and a search that also looks in the address and the trade.
drop function public.member_directory(uuid, text, uuid, text, boolean, date, date, text, integer, integer, text, text, jsonb, integer, integer);
create function public.member_directory(
  p_organization_id  uuid,
  p_search           text default null,
  p_branch_id        uuid default null,
  p_status           text default null,
  p_include_archived boolean default false,
  p_joined_from      date default null,
  p_joined_to        date default null,
  p_gender           text default null,
  p_age_min          integer default null,
  p_age_max          integer default null,
  p_field_key        text default null,
  p_field_value      text default null,
  p_fields jsonb default null,
  p_incomplete boolean default null,
  p_complete boolean default null,
  p_department text default null,
  p_limit            integer default 25,
  p_offset           integer default 0
) returns table (
  member_id uuid, person_id uuid, member_number text, status text,
  branch_id uuid, branch_name text,
  first_name text, last_name text, other_names text, gender text,
  phone text, email text, joined_on date, archived_at timestamptz,
  date_of_birth date, household_id uuid, household_name text, photo_path text,
  extra jsonb, missing text[], total_count bigint
)
language sql stable set search_path = '' as $$
  with q as (
    select nullif(btrim(p_search), '') as term,
           nullif(regexp_replace(coalesce(p_search, ''), '\D', '', 'g'), '') as digits,
           nullif(btrim(p_field_value), '') as field_value
  )
  select m.id, p.id, m.member_number, m.status, m.branch_id, b.name,
         p.first_name, p.last_name, p.other_names, p.gender, p.phone, p.email,
         m.joined_on, m.archived_at, p.date_of_birth, p.household_id, h.name, p.photo_path,
         jsonb_strip_nulls(jsonb_build_object(
           'profession', p.custom_fields -> 'profession', 'qualification', p.custom_fields -> 'qualification',
           'niveau_etudes', p.custom_fields -> 'niveau_etudes', 'fonction', p.custom_fields -> 'fonction',
           'situation_pro', p.custom_fields -> 'situation_pro', 'activite', p.custom_fields -> 'activite',
           'quartier', p.custom_fields -> 'quartier', 'ville', p.custom_fields -> 'ville')),
         app.missing_details(p.id), count(*) over ()
  from public.members m
  join public.persons p  on p.id = m.person_id
  join public.branches b on b.id = m.branch_id
  left join public.households h on h.id = p.household_id
  cross join q
  where m.organization_id = p_organization_id
    and (p_branch_id is null or m.branch_id = p_branch_id)
    and (p_status is null or m.status = p_status)
    and (p_include_archived or m.archived_at is null)
    and (p_joined_from is null or m.joined_on >= p_joined_from)
    and (p_joined_to is null or m.joined_on <= p_joined_to)
    and (p_gender is null or p.gender = p_gender)
    and (p_age_min is null or (p.date_of_birth is not null and p.date_of_birth <= (current_date - make_interval(years => p_age_min))::date))
    and (p_age_max is null or (p.date_of_birth is not null and p.date_of_birth > (current_date - make_interval(years => p_age_max + 1))::date))
    and (p_field_key is null or q.field_value is null
         or (p_field_key ~ '^[a-z_]{1,40}$' and p.custom_fields ->> p_field_key ilike '%' || q.field_value || '%'))
    and (p_fields is null or app.fields_match(p.custom_fields, p_fields))
    and (coalesce(p_incomplete, false) is false or cardinality(app.missing_details(p.id)) > 0)
    and (p_complete is not true or cardinality(app.missing_details(p.id)) = 0)
    and (p_department is null or case when p_department = 'none' then not app.in_department(p.id, null)
         else p_department ~ '^[0-9a-f-]{36}$' and app.in_department(p.id, p_department::uuid) end)
    and (q.term is null
         or (char_length(q.term) <= 3 and q.digits is null
             and (p.first_name ilike q.term || '%' or p.last_name ilike q.term || '%' or p.other_names ilike q.term || '%'))
         or (char_length(q.term) > 3 and (
                (p.first_name || ' ' || p.last_name) ilike '%' || q.term || '%'
             or (p.last_name || ' ' || p.first_name) ilike '%' || q.term || '%'
             or p.other_names ilike '%' || q.term || '%'
             or m.member_number ilike '%' || q.term || '%'
             or p.email ilike '%' || q.term || '%'
             or strpos(app.fold(concat_ws(' ', p.address, p.custom_fields ->> 'quartier', p.custom_fields ->> 'profession', p.custom_fields ->> 'fonction', p.custom_fields ->> 'ville', p.custom_fields ->> 'province')), app.fold(q.term)) > 0))
         or (length(q.digits) >= 3 and regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') like '%' || q.digits || '%')
         or (q.digits is not null and m.member_number ilike '%' || q.term || '%'))
  order by lower(p.last_name), lower(p.first_name), m.member_number
  limit least(greatest(coalesce(p_limit, 25), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0)
$$;
revoke all on function public.member_directory(uuid, text, uuid, text, boolean, date, date, text, integer, integer, text, text, jsonb, boolean, boolean, text, integer, integer) from public, anon;
grant execute on function public.member_directory(uuid, text, uuid, text, boolean, date, date, text, integer, integer, text, text, jsonb, boolean, boolean, text, integer, integer) to authenticated;

drop function public.export_people(uuid, text[], text, uuid, text, date, date, text, integer, integer, jsonb);
create function public.export_people(
  p_organization_id uuid, p_columns text[], p_search text default null, p_branch_id uuid default null, p_status text default null,
  p_joined_from date default null, p_joined_to date default null, p_gender text default null,
  p_age_min integer default null, p_age_max integer default null, p_fields jsonb default null,
  p_incomplete boolean default null, p_complete boolean default null, p_department text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_branches uuid[]; v_columns text[]; v_rows jsonb;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select coalesce(array_agg(b.id), '{}') into v_branches
  from public.branches b
  where b.organization_id = p_organization_id and b.id = any ((select app.branch_ids('persons.export'))::uuid[]);
  if cardinality(v_branches) = 0 then
    raise exception 'missing permission to export members' using errcode = '42501';
  end if;
  select coalesce(array_agg(distinct c), '{}') into v_columns
  from unnest(p_columns) c
  where c in ('member_number', 'last_name', 'first_name', 'other_names', 'gender', 'date_of_birth', 'phone', 'email', 'address',
              'branch', 'status', 'joined_on', 'household', 'married_on')
     or c in ('f_situation_pro', 'f_profession', 'f_activite')
     or c in (select 'f_' || d.key from public.person_field_definitions d where d.organization_id = p_organization_id and d.archived_at is null);
  if cardinality(v_columns) = 0 then raise exception 'no column chosen' using errcode = '22023'; end if;

  select coalesce(jsonb_agg(x.chosen order by x.a, x.b, x.c), '[]'::jsonb) into v_rows from (
    with q as (
      select nullif(btrim(p_search), '') as term, nullif(regexp_replace(coalesce(p_search, ''), '\D', '', 'g'), '') as digits
    )
    select lower(p.last_name) as a, lower(p.first_name) as b, m.member_number as c,
      (select coalesce(jsonb_object_agg(e.key, e.value), '{}'::jsonb) from jsonb_each(
          jsonb_build_object('member_number', m.member_number, 'last_name', p.last_name, 'first_name', p.first_name, 'other_names', p.other_names,
            'gender', p.gender, 'date_of_birth', p.date_of_birth, 'phone', p.phone, 'email', p.email, 'address', p.address,
            'branch', b.name, 'status', m.status, 'joined_on', m.joined_on, 'household', h.name, 'married_on', p.married_on)
          || coalesce((select jsonb_object_agg('f_' || c.key, c.value) from jsonb_each(p.custom_fields) c), '{}'::jsonb)) e
        where e.key = any (v_columns)) as chosen
    from public.members m
    join public.persons p  on p.id = m.person_id
    join public.branches b on b.id = m.branch_id
    left join public.households h on h.id = p.household_id
    cross join q
    where m.organization_id = p_organization_id
      and m.branch_id = any (v_branches)
      and m.archived_at is null
      and (p_branch_id is null or m.branch_id = p_branch_id)
      and (p_status is null or m.status = p_status)
      and (p_joined_from is null or m.joined_on >= p_joined_from)
      and (p_joined_to is null or m.joined_on <= p_joined_to)
      and (p_gender is null or p.gender = p_gender)
      and (p_age_min is null or (p.date_of_birth is not null and p.date_of_birth <= (current_date - make_interval(years => p_age_min))::date))
      and (p_age_max is null or (p.date_of_birth is not null and p.date_of_birth > (current_date - make_interval(years => p_age_max + 1))::date))
      and (p_fields is null or app.fields_match(p.custom_fields, p_fields))
      and (coalesce(p_incomplete, false) is false or cardinality(app.missing_details(p.id)) > 0)
      and (p_complete is not true or cardinality(app.missing_details(p.id)) = 0)
      and (p_department is null or case when p_department = 'none' then not app.in_department(p.id, null)
           else p_department ~ '^[0-9a-f-]{36}$' and app.in_department(p.id, p_department::uuid) end)
      and (q.term is null
           or (char_length(q.term) <= 3 and q.digits is null
               and (p.first_name ilike q.term || '%' or p.last_name ilike q.term || '%' or p.other_names ilike q.term || '%'))
           or (char_length(q.term) > 3 and (
                  (p.first_name || ' ' || p.last_name) ilike '%' || q.term || '%'
               or (p.last_name || ' ' || p.first_name) ilike '%' || q.term || '%'
               or p.other_names ilike '%' || q.term || '%'
               or m.member_number ilike '%' || q.term || '%'
               or p.email ilike '%' || q.term || '%'
               or strpos(app.fold(concat_ws(' ', p.address, p.custom_fields ->> 'quartier', p.custom_fields ->> 'profession', p.custom_fields ->> 'fonction', p.custom_fields ->> 'ville', p.custom_fields ->> 'province')), app.fold(q.term)) > 0))
           or (length(q.digits) >= 3 and regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') like '%' || q.digits || '%')
           or (q.digits is not null and m.member_number ilike '%' || q.term || '%'))
    order by 1, 2, 3
    limit 5000) x;

  insert into public.access_logs (organization_id, profile_id, event, detail)
  values (p_organization_id, (select auth.uid()), 'export',
          jsonb_strip_nulls(jsonb_build_object('what', 'members', 'rows', jsonb_array_length(v_rows), 'columns', to_jsonb(v_columns),
            'branch_id', p_branch_id, 'status', p_status, 'search', nullif(btrim(p_search), ''), 'joined_from', p_joined_from, 'joined_to', p_joined_to,
            'gender', p_gender, 'age_min', p_age_min, 'age_max', p_age_max, 'fields', p_fields, 'incomplete', p_incomplete, 'complete', p_complete, 'department', p_department)));
  return v_rows;
end $$;
revoke all on function public.export_people(uuid, text[], text, uuid, text, date, date, text, integer, integer, jsonb, boolean, boolean, text) from public, anon;
grant execute on function public.export_people(uuid, text[], text, uuid, text, date, date, text, integer, integer, jsonb, boolean, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Everybody at once, members and visitors, for the extractions, the statistics and the families.
--    Only the local churches where the reader may see people.
-- ---------------------------------------------------------------------------
create function public.people_sheet(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_branches uuid[];
begin
  if (select auth.uid()) is null or not app.is_active() then raise exception 'sign-in required' using errcode = '42501'; end if;
  select coalesce(array_agg(b.id), '{}') into v_branches from public.branches b
   where b.organization_id = p_organization_id and b.id = any (app.branch_ids('persons.view'));
  if cardinality(v_branches) = 0 then raise exception 'missing permission to view people' using errcode = '42501'; end if;
  return (
    with who as (
      select p.*, m.id as member_id, m.member_number, m.joined_on, m.card_valid_until,
             case when m.id is null then 'visitor' else m.status end as state, coalesce(m.branch_id, p.primary_branch_id) as at_branch
      from public.persons p left join public.members m on m.person_id = p.id
      where p.organization_id = p_organization_id and p.archived_at is null and p.primary_branch_id = any (v_branches)
        and (m.id is not null or p.person_type = 'visitor') and m.archived_at is null
    ),
    spouses as (
      select x.a, min(x.name) as name, min(x.other::text)::uuid as other from (
        select r.person_id as a, r.related_person_id as other, coalesce(concat_ws(' ', q.last_name, q.other_names, q.first_name), r.related_name) as name
          from public.person_relationships r left join public.persons q on q.id = r.related_person_id and q.primary_branch_id = any (v_branches)
         where r.organization_id = p_organization_id and r.kind = 'spouse' and r.archived_at is null
        union all
        select r.related_person_id, r.person_id, concat_ws(' ', q.last_name, q.other_names, q.first_name)
          from public.person_relationships r join public.persons q on q.id = r.person_id and q.primary_branch_id = any (v_branches)
         where r.organization_id = p_organization_id and r.kind = 'spouse' and r.archived_at is null and r.related_person_id is not null) x
      group by x.a
    ),
    kids as (
      -- A child is linked from either side, or is a child of the family of the husband or the wife.
      select k.parent, count(distinct k.child) as n, jsonb_agg(distinct concat_ws(' ', c.last_name, c.other_names, c.first_name)) as names
      from (select r.related_person_id as parent, r.person_id as child from public.person_relationships r where r.organization_id = p_organization_id and r.kind = 'parent' and r.archived_at is null and r.related_person_id is not null
            union select r.person_id, r.related_person_id from public.person_relationships r where r.organization_id = p_organization_id and r.kind = 'child' and r.archived_at is null and r.related_person_id is not null
            union select a.id, c.id from public.persons a join public.persons c on c.household_id = a.household_id and c.household_role = 'child' and c.id <> a.id and c.archived_at is null
                   where a.organization_id = p_organization_id and a.household_role in ('head', 'spouse')) k
      join public.persons c on c.id = k.child and c.archived_at is null and c.primary_branch_id = any (v_branches)
      group by k.parent
    ),
    deps as (
      select mm.person_id, jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'duty', coalesce(mm.skills, ''), 'role', mm.role) order by g.name) as list
      from public.ministry_members mm join public.ministries g on g.id = mm.ministry_id and g.status = 'active'
      where mm.organization_id = p_organization_id and mm.left_on is null group by mm.person_id
    ),
    water as (select b.person_id, min(b.baptized_on) as day from public.baptisms b where b.organization_id = p_organization_id and b.archived_at is null group by b.person_id)
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', w.id, 'member', w.member_id, 'number', w.member_number, 'state', w.state, 'last', w.last_name, 'other', w.other_names, 'first', w.first_name,
      'gender', w.gender, 'born', w.date_of_birth, 'phone', w.phone, 'email', w.email, 'address', w.address, 'branch', b.name, 'branchId', w.at_branch,
      'joined', w.joined_on, 'married', w.married_on, 'baptized', water.day, 'household', w.household_id, 'family', h.name, 'familyRole', w.household_role,
      'fields', coalesce(w.custom_fields, '{}'::jsonb), 'spouse', s.name, 'spouseId', s.other, 'children', coalesce(k.n, 0), 'childNames', coalesce(k.names, '[]'::jsonb),
      'departments', coalesce(d.list, '[]'::jsonb), 'photo', w.photo_path is not null, 'card', w.card_valid_until,
      'missing', to_jsonb(app.missing_details(w.id))) order by lower(w.last_name), lower(w.other_names) nulls first, lower(w.first_name), w.id), '[]'::jsonb)
    from who w
    join public.branches b on b.id = w.at_branch
    left join public.households h on h.id = w.household_id and h.archived_at is null
    left join spouses s on s.a = w.id
    left join kids k on k.parent = w.id
    left join deps d on d.person_id = w.id
    left join water on water.person_id = w.id);
end $$;
revoke all on function public.people_sheet(uuid) from public, anon;
grant execute on function public.people_sheet(uuid) to authenticated;

/** Writes that a list was taken out of the app. Refused without the right to export. */
create function public.log_people_extract(p_organization_id uuid, p_what text, p_rows integer, p_query jsonb) returns uuid[]
language plpgsql security definer set search_path = '' as $$
declare v_branches uuid[];
begin
  if (select auth.uid()) is null or not app.is_active() then raise exception 'sign-in required' using errcode = '42501'; end if;
  select coalesce(array_agg(b.id), '{}') into v_branches from public.branches b
   where b.organization_id = p_organization_id and b.id = any (app.branch_ids('persons.export'));
  if cardinality(v_branches) = 0 then raise exception 'missing permission to export members' using errcode = '42501'; end if;
  if p_what not in ('extraction', 'phones') then raise exception 'unknown list' using errcode = '22023'; end if;
  insert into public.access_logs (organization_id, profile_id, event, detail)
  values (p_organization_id, (select auth.uid()), 'export', jsonb_build_object('what', p_what, 'rows', p_rows, 'query', p_query));
  -- The local churches whose people may leave the app.
  return v_branches;
end $$;
revoke all on function public.log_people_extract(uuid, text, integer, jsonb) from public, anon;
grant execute on function public.log_people_extract(uuid, text, integer, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Families still missing: created together, or not at all. The plan is worked out by the app and shown first.
--    Row-level security decides who may write; a person who already has a family is never moved.
-- ---------------------------------------------------------------------------
create function public.create_families(p_organization_id uuid, p_plan jsonb) returns integer
language plpgsql set search_path = '' as $$
declare f jsonb; v_house uuid; v_name text; v_made integer := 0; v_moved integer;
begin
  if jsonb_typeof(p_plan) <> 'array' or jsonb_array_length(p_plan) > 500 then raise exception 'invalid plan' using errcode = '22023'; end if;
  for f in select * from jsonb_array_elements(p_plan) loop
    v_house := (f ->> 'household')::uuid;
    v_name := btrim(coalesce(f ->> 'name', ''));
    if v_house is null then
      select h.id into v_house from public.households h
       where h.organization_id = p_organization_id and h.archived_at is null and app.fold(h.name) = app.fold(v_name) limit 1;
    end if;
    if v_house is null then
      insert into public.households (organization_id, branch_id, name) values (p_organization_id, (f ->> 'branch')::uuid, left(v_name, 120)) returning id into v_house;
      v_made := v_made + 1;
    end if;
    update public.persons p set household_id = v_house, household_role = x.role
      from jsonb_to_recordset(f -> 'people') as x(id uuid, role text)
     where p.id = x.id and p.organization_id = p_organization_id and p.household_id is null;
    get diagnostics v_moved = row_count;
    if v_moved = 0 then raise exception 'nobody to place in this family' using errcode = '42501'; end if;
  end loop;
  return v_made;
end $$;
revoke all on function public.create_families(uuid, jsonb) from public, anon;
grant execute on function public.create_families(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Documents, cards, wishes, requests
-- ---------------------------------------------------------------------------
create function app.may_edit_person(p_person uuid) returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v_org uuid;
begin
  select p.organization_id into v_org from public.persons p
   where p.id = p_person and p.archived_at is null and p.organization_id = any (app.org_ids()) and p.primary_branch_id = any (app.branch_ids('persons.edit'));
  if v_org is null or (select auth.uid()) is null or not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  return v_org;
end $$;
revoke all on function app.may_edit_person(uuid) from public;

create function public.add_person_file(p_person uuid, p_name text, p_data text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_org uuid := app.may_edit_person(p_person); v_id uuid;
begin
  if (select count(*) from public.person_files f where f.person_id = p_person) >= 15 then raise exception 'too many files' using errcode = '23514'; end if;
  insert into public.person_files (organization_id, person_id, name, data, added_by, added_by_name)
  values (v_org, p_person, left(coalesce(nullif(btrim(coalesce(p_name, '')), ''), 'Document'), 120), p_data, (select auth.uid()), app.my_name()) returning id into v_id;
  insert into public.access_logs (organization_id, profile_id, event, detail)
  values (v_org, (select auth.uid()), 'person_file', jsonb_build_object('action', 'added', 'person_id', p_person, 'name', left(btrim(coalesce(p_name, '')), 120)));
  return v_id;
end $$;
create function public.remove_person_file(p_file uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare f public.person_files;
begin
  select * into f from public.person_files where id = p_file;
  if not found then raise exception 'not allowed' using errcode = '42501'; end if;
  perform app.may_edit_person(f.person_id);
  delete from public.person_files where id = p_file;
  insert into public.access_logs (organization_id, profile_id, event, detail)
  values (f.organization_id, (select auth.uid()), 'person_file', jsonb_build_object('action', 'removed', 'person_id', f.person_id, 'name', f.name));
  return f.person_id;
end $$;
/** Marks a wish as sent, or takes the mark back. */
create function public.mark_celebration(p_person uuid, p_kind text, p_occurs_on date, p_sent boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_org uuid;
begin
  select p.organization_id into v_org from public.persons p
   where p.id = p_person and p.archived_at is null and p.organization_id = any (app.org_ids()) and p.primary_branch_id = any (app.branch_ids('persons.view'));
  if v_org is null or (select auth.uid()) is null or not app.is_active() then raise exception 'not allowed' using errcode = '42501'; end if;
  if p_occurs_on not between current_date - 7 and current_date + 370 then raise exception 'invalid date' using errcode = '22023'; end if;
  if p_sent then
    insert into public.celebration_sends (organization_id, person_id, kind, occurs_on, sent_by) values (v_org, p_person, p_kind, p_occurs_on, (select auth.uid()))
    on conflict (person_id, kind, occurs_on) do update set sent_at = now(), sent_by = excluded.sent_by;
  else
    delete from public.celebration_sends s where s.person_id = p_person and s.kind = p_kind and s.occurs_on = p_occurs_on;
  end if;
  return p_sent;
end $$;
/** The card is good until 31 December of next year. */
create function public.renew_member_card(p_member uuid) returns date
language plpgsql security definer set search_path = '' as $$
declare v_person uuid; v_until date := make_date(extract(year from current_date)::int + 1, 12, 31);
begin
  select m.person_id into v_person from public.members m where m.id = p_member and m.archived_at is null;
  perform app.may_edit_person(v_person);
  update public.members set card_valid_until = v_until where id = p_member;
  return v_until;
end $$;
revoke all on function public.add_person_file(uuid, text, text), public.remove_person_file(uuid), public.mark_celebration(uuid, text, date, boolean), public.renew_member_card(uuid) from public, anon;
grant execute on function public.add_person_file(uuid, text, text), public.remove_person_file(uuid), public.mark_celebration(uuid, text, date, boolean), public.renew_member_card(uuid) to authenticated;

create or replace function public.membership_requests_waiting(p_organization_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_view uuid[] := app.branch_ids('persons.view'); v_edit uuid[] := app.branch_ids('persons.edit');
begin
  if (select auth.uid()) is null or not app.is_active() or not p_organization_id = any (app.org_ids()) then raise exception 'not allowed' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'id', q.id, 'first_name', q.first_name, 'last_name', q.last_name, 'phone', q.phone, 'email', q.email, 'message', q.message,
      'branch', b.name, 'sent_at', q.created_at, 'acknowledged_at', q.acknowledged_at, 'can_decide', q.branch_id = any (v_edit),
      'matches', (select coalesce(jsonb_agg(jsonb_build_object('person_id', x.id, 'name', x.name, 'phone', x.phone, 'status', x.status) order by x.same_phone desc, x.name), '[]'::jsonb)
                    from (select p.id, concat_ws(' ', p.last_name, p.other_names, p.first_name) as name, p.phone, m.status,
                                 right(regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9) as same_phone
                            from public.persons p left join public.members m on m.person_id = p.id and m.archived_at is null
                           where p.organization_id = q.organization_id and p.archived_at is null and p.primary_branch_id = any (v_edit)
                             and (right(regexp_replace(coalesce(p.phone, ''), '[^0-9]', '', 'g'), 9) = right(regexp_replace(q.phone, '[^0-9]', '', 'g'), 9)
                                  or (app.plain_name(p.first_name) = app.plain_name(q.first_name)
                                      and app.plain_name(q.last_name) in (app.plain_name(p.last_name), app.plain_name(p.other_names), app.plain_name(p.last_name || coalesce(p.other_names, '')))))
                           order by same_phone desc limit 5) x)) order by q.created_at), '[]'::jsonb)
    from public.membership_requests q join public.branches b on b.id = q.branch_id
   where q.organization_id = p_organization_id and q.status = 'pending' and q.branch_id = any (v_view));
end $$;

/** The office has answered on WhatsApp that the request arrived. */
create function public.acknowledge_membership_request(p_id uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_at timestamptz;
begin
  update public.membership_requests q set acknowledged_at = coalesce(q.acknowledged_at, now())
   where q.id = p_id and q.status = 'pending' and (select auth.uid()) is not null and app.is_active() and app.has_permission('persons.edit', q.organization_id, q.branch_id)
  returning q.acknowledged_at into v_at;
  if v_at is null then raise exception 'request not found or not allowed' using errcode = '42501'; end if;
  return v_at;
end $$;
/** Refuses a request with its reason. */
create function public.refuse_membership_request(p_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  perform public.decide_membership_request(p_id, false, null);
  update public.membership_requests set refusal_reason = nullif(left(btrim(coalesce(p_reason, '')), 200), '') where id = p_id;
  return p_id;
end $$;
revoke all on function public.acknowledge_membership_request(uuid), public.refuse_membership_request(uuid, text) from public, anon;
grant execute on function public.acknowledge_membership_request(uuid), public.refuse_membership_request(uuid, text) to authenticated;

-- Celebrations: also the spouse's telephone, and whether the wish was sent.
drop function public.upcoming_celebrations(uuid, integer);
create function public.upcoming_celebrations(p_organization_id uuid, p_days integer default 30)
returns table (
  kind text, person_id uuid, member_id uuid, first_name text, last_name text,
  partner_name text, phone text, occurs_on date, years integer, partner_phone text, sent_on date
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_branches uuid[];
  v_today    date;
  v_days     integer := least(greatest(coalesce(p_days, 30), 0), 366);
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select coalesce(array_agg(b.id), '{}') into v_branches
  from public.branches b
  where b.organization_id = p_organization_id and b.id = any (app.branch_ids('persons.view'));
  if cardinality(v_branches) = 0 then
    raise exception 'missing permission to view people' using errcode = '42501';
  end if;
  select (now() at time zone o.timezone)::date into v_today
  from public.organizations o where o.id = p_organization_id;

  return query
  with people as (
    select p.id, m.id as member_id, p.first_name, p.last_name, p.phone,
           p.date_of_birth, p.married_on, p.primary_branch_id, p.custom_fields
    from public.persons p
    left join public.members m on m.person_id = p.id and m.archived_at is null
    where p.organization_id = p_organization_id
      and p.archived_at is null
      and p.primary_branch_id = any (v_branches)
      and (m.id is null or m.status not in ('moved', 'deceased'))
  ),
  spouses as (
    -- Each spouse link, read in both directions.
    select r.person_id as a, r.related_person_id as b, r.related_name as outside_name
    from public.person_relationships r
    where r.organization_id = p_organization_id and r.kind = 'spouse' and r.archived_at is null
    union all
    select r.related_person_id, r.person_id, null
    from public.person_relationships r
    where r.organization_id = p_organization_id and r.kind = 'spouse' and r.archived_at is null
      and r.related_person_id is not null
  ),
  dates as (
    select 'birthday'::text as kind, p.id, p.member_id, p.first_name, p.last_name,
           null::text as partner, p.phone, p.date_of_birth as d, null::text as partner_phone
    from people p where p.date_of_birth is not null
    union all
    select 'wedding', p.id, p.member_id, p.first_name, p.last_name,
           (select coalesce(sp.outside_name, case when q.primary_branch_id = any (v_branches) then q.first_name || ' ' || q.last_name end)
              from spouses sp left join public.persons q on q.id = sp.b and q.archived_at is null
             where sp.a = p.id order by sp.outside_name nulls first limit 1),
           p.phone, p.married_on,
           coalesce((select coalesce(q.phone, r.related_phone) from public.person_relationships r
                       left join public.persons q on q.id = case when r.person_id = p.id then r.related_person_id else r.person_id end
                                                  and q.archived_at is null and q.primary_branch_id = any (v_branches)
                      where r.organization_id = p_organization_id and r.kind = 'spouse' and r.archived_at is null and p.id in (r.person_id, r.related_person_id)
                      order by q.phone nulls last limit 1), nullif(btrim(p.custom_fields ->> 'tel_conjoint'), ''))
    from people p
    where p.married_on is not null
      -- A linked couple with the same date appears once.
      and not exists (select 1 from spouses sp join people q on q.id = sp.b
                       where sp.a = p.id and q.married_on = p.married_on and q.id < p.id)
    union all
    select 'baptism', p.id, p.member_id, p.first_name, p.last_name, null, p.phone, min(b.baptized_on), null::text
    from people p join public.baptisms b on b.person_id = p.id and b.archived_at is null
    group by p.id, p.member_id, p.first_name, p.last_name, p.phone
  ),
  coming as (
    select dt.*, app.next_anniversary(dt.d, v_today) as n from dates dt where dt.d <= v_today
  )
  select c.kind, c.id, c.member_id, c.first_name, c.last_name, c.partner, c.phone, c.n,
         (extract(year from c.n) - extract(year from c.d))::integer, c.partner_phone,
         (select s.sent_at::date from public.celebration_sends s where s.person_id = c.id and s.kind = c.kind and s.occurs_on = c.n)
  from coming c
  where c.n - v_today <= v_days and c.n > c.d
  order by c.n, lower(c.last_name), lower(c.first_name), c.kind
  limit 2000;
end $$;
revoke all on function public.upcoming_celebrations(uuid, integer) from public, anon;
grant execute on function public.upcoming_celebrations(uuid, integer) to authenticated;

-- A person sent to the bin takes the documents and the wishes along, and brings them back.
create or replace function app.recycle_kinds() returns table (kind text, tbl text, permission text, branch_column text, label text, owned text[], detach text[])
language sql immutable set search_path = '' as $$
  values
    ('person', 'persons', 'persons.archive', 'primary_branch_id', 'r.first_name || '' '' || r.last_name',
      array['members', 'member_status_history', 'baptisms', 'person_relationships', 'followups', 'followup_contacts', 'membership_applications', 'consent_records', 'comm_consents',
            'ministry_members', 'small_group_members', 'care_reminders', 'volunteer_profiles', 'person_files', 'celebration_sends'], array[]::text[]),
    ('household', 'households', 'persons.archive', 'branch_id', 'r.name', array[]::text[], array['persons.household_id']),
    ('event', 'events', 'events.manage', 'branch_id', 'r.title', array['ev_plans', 'ev_budget_lines', 'ev_programme', 'ev_team', 'event_site_info', 'resource_bookings'], array['operational_tasks.event_id']),
    ('service', 'attendance_sessions', 'attendance.manage', 'branch_id', 'coalesce(nullif(r.title, ''''), r.kind) || '' · '' || to_char(r.held_on, ''DD/MM/YYYY'')',
      array['attendance_records', 'attendance_corrections', 'service_items', 'service_assignments'], array[]::text[]),
    ('ministry', 'ministries', 'ministries.manage', 'branch_id', 'r.name',
      array['ministry_members', 'ministry_activities', 'ministry_attendance', 'ministry_meeting_items', 'ministry_objectives', 'ministry_reports', 'ministry_tasks', 'ministry_task_comments',
            'ministry_announcements', 'ministry_budgets', 'ministry_budget_lines'], array[]::text[]),
    ('ministry_activity', 'ministry_activities', 'ministries.manage', null, 'r.title', array['ministry_attendance', 'ministry_meeting_items'], array['ministry_tasks.activity_id']),
    ('reading_plan', 'reading_plans', 'reading.manage', null, 'r.title', array['reading_plan_days'], array[]::text[]),
    ('formation', 'formation_programmes', 'reading.manage', null, 'r.title', array['formation_steps'], array[]::text[]),
    ('interview', 'pastoral_interviews', 'interview', null, '''Entretien du '' || to_char(r.interview_on, ''DD/MM/YYYY'')', array[]::text[], array['interview_bookings.interview_id']),
    ('small_group', 'small_groups', 'groups.manage', 'branch_id', 'r.name', array['small_group_members', 'small_group_meetings', 'small_group_attendance'], array[]::text[]),
    ('pathway', 'discipleship_pathways', 'discipleship.manage', null, 'r.name', array['pathway_stages'], array[]::text[]),
    ('campaign', 'evangelism_campaigns', 'evangelism.manage', 'branch_id', 'r.title', array['campaign_locations', 'evangelism_assignments', 'evangelism_resources'], array[]::text[]),
    ('mission', 'mission_projects', 'evangelism.manage', 'branch_id', 'r.title', array['mission_participants'], array[]::text[]),
    ('prayer_campaign', 'prayer_campaigns', 'evangelism.manage', 'branch_id', 'r.title', array['prayer_commitments'], array[]::text[]),
    ('course', 'academy_courses', 'academy.manage', null, 'r.title',
      array['academy_modules', 'academy_lessons', 'academy_assessments', 'academy_questions', 'academy_resources', 'academy_prerequisites', 'academy_programme_courses', 'academy_fees'], array[]::text[]),
    ('class', 'academy_classes', 'academy.manage', 'branch_id', 'r.title', array['academy_class_instructors', 'academy_sessions', 'academy_announcements'], array[]::text[]),
    ('programme', 'academy_programmes', 'academy.manage', null, 'r.title', array['academy_programme_courses', 'academy_fees'], array[]::text[]),
    ('message', 'comm_messages', 'comms.manage', 'branch_id', 'coalesce(nullif(r.subject, ''''), left(r.body, 60))', array['comm_message_people'], array[]::text[]),
    ('document', 'gov_documents', 'governance.manage', 'branch_id', 'r.title', array['gov_document_versions', 'gov_document_readers'], array[]::text[]),
    ('meeting', 'gov_meetings', 'governance.manage', 'branch_id', 'r.title', array['gov_agenda_items', 'gov_meeting_invitees'], array[]::text[]),
    ('risk', 'gov_risks', 'governance.manage', 'branch_id', 'r.title', array['gov_risk_reviews'], array[]::text[]),
    ('asset', 'gov_assets', 'governance.manage', 'branch_id', 'r.name', array['gov_asset_events'], array[]::text[]),
    ('compliance', 'gov_compliance_items', 'governance.manage', 'branch_id', 'r.title', array[]::text[], array[]::text[]),
    ('social_case', 'social_cases', 'social', null, 'r.number', array['social_assessments', 'social_case_events', 'social_followups'], array[]::text[]),
    ('beneficiary', 'social_beneficiaries', 'social', null, 'r.full_name', array['social_register_entries', 'social_register_reviews'], array[]::text[]),
    ('register_entry', 'social_register_entries', 'social', null, 'r.register || '' · '' || to_char(r.started_on, ''DD/MM/YYYY'')', array['social_register_reviews'], array[]::text[]),
    ('partner', 'social_partners', 'social', null, 'r.name', array[]::text[], array[]::text[]),
    ('branch', 'branches', 'structure.manage', null, 'r.name', array['settings', 'church_pastors'], array[]::text[]),
    ('fin_project', 'fin_projects', 'finance.manage', 'branch_id', 'r.name', array['fin_pledges'], array[]::text[]),
    ('pledge', 'fin_pledges', 'finance.manage', null, 'coalesce(r.pledger_name, ''Promesse'') || '' · '' || r.amount', array[]::text[], array[]::text[]),
    ('recurring', 'fin_recurring_items', 'finance.manage', null, 'r.label', array[]::text[], array[]::text[]),
    ('resource', 'resources', 'facilities.manage', 'branch_id', 'r.name', array['maintenance_records', 'resource_bookings'], array[]::text[]),
    ('guest', 'guest_speakers', 'planning.manage', null, 'r.name', array[]::text[], array[]::text[]),
    ('preaching', 'preaching_schedule', 'planning.manage', 'branch_id', 'to_char(r.service_date, ''DD/MM/YYYY'') || '' · '' || coalesce(r.title, r.service_label, '''')', array[]::text[], array[]::text[]),
    ('task', 'operational_tasks', 'tasks.manage', 'branch_id', 'r.title', array[]::text[], array[]::text[])
$$;
