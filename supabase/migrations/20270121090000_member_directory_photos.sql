-- CHURCH OS · Members as in SLM App 7.5: search by first letters, age, gender,
-- profession, qualification, studies; families shown; photos and membership
-- cards.

-- ---------------------------------------------------------------------------
-- 1. Member photos: a private file per person, path "<church>/<person>/<file>".
--    Changed only by the church office (like the name); seen by those who may
--    see the person, and by the person themself.
-- ---------------------------------------------------------------------------
alter table public.persons add column photo_path text check (photo_path is null or char_length(photo_path) <= 300);

create or replace function app.guard_person_update() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_staff boolean;
begin
  if not app.is_api_user() then return new; end if;
  v_staff := app.has_permission('persons.edit', old.organization_id, old.primary_branch_id);
  if (new.primary_branch_id, new.profile_id, new.person_type, new.household_id, new.household_role)
       is distinct from (old.primary_branch_id, old.profile_id, old.person_type, old.household_id, old.household_role)
     and not v_staff then
    raise exception 'branch, login link, person type and household need persons.edit' using errcode = '42501';
  end if;
  if ((new.first_name, new.last_name, new.other_names, new.date_of_birth, new.gender, new.married_on, new.photo_path)
        is distinct from (old.first_name, old.last_name, old.other_names, old.date_of_birth, old.gender, old.married_on, old.photo_path)
      or new.custom_fields is distinct from old.custom_fields)
     and not v_staff then
    raise exception 'name, dates of birth and marriage, gender, photo and extra fields are changed by the church office' using errcode = '42501';
  end if;
  if (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    if not app.has_permission('persons.archive', old.organization_id, old.primary_branch_id) then
      raise exception 'archiving needs persons.archive' using errcode = '42501';
    end if;
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;

create function app.member_photo_readable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.persons p
    where p.photo_path = p_path
      and (p.primary_branch_id = any (app.branch_ids('persons.view')) or p.id = any (app.my_person_ids())))
$$;

create function app.member_photo_writable(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[A-Za-z0-9._-]{1,80}$'
     and exists (
       select 1 from public.persons p
       where p.id = split_part(p_path, '/', 2)::uuid
         and p.organization_id = split_part(p_path, '/', 1)::uuid
         and app.has_permission('persons.edit', p.organization_id, p.primary_branch_id))
$$;
revoke all on function app.member_photo_readable(text), app.member_photo_writable(text) from public;
grant execute on function app.member_photo_readable(text), app.member_photo_writable(text) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('member-photos', 'member-photos', false, 3145728, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy "member-photos read" on storage.objects for select to authenticated
  using (bucket_id = 'member-photos' and (select app.member_photo_readable(name)));
create policy "member-photos put" on storage.objects for insert to authenticated
  with check (bucket_id = 'member-photos' and (select app.member_photo_writable(name)));
create policy "member-photos remove" on storage.objects for delete to authenticated
  using (bucket_id = 'member-photos' and (select app.member_photo_writable(name)));

-- ---------------------------------------------------------------------------
-- 2. The member list, as in 7.5. Same reach as search_members (row-level
--    security decides); more filters; the family, age and a few extra fields
--    come back with each line. A short search (1 to 3 letters) finds names
--    that START with those letters, longer ones find them anywhere.
-- ---------------------------------------------------------------------------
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
  p_limit            integer default 25,
  p_offset           integer default 0
) returns table (
  member_id uuid, person_id uuid, member_number text, status text,
  branch_id uuid, branch_name text,
  first_name text, last_name text, other_names text, gender text,
  phone text, email text, joined_on date, archived_at timestamptz,
  date_of_birth date, household_id uuid, household_name text, photo_path text,
  extra jsonb, total_count bigint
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
           'niveau_etudes', p.custom_fields -> 'niveau_etudes', 'fonction', p.custom_fields -> 'fonction')),
         count(*) over ()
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
    and (q.term is null
         or (char_length(q.term) <= 3 and q.digits is null
             and (p.first_name ilike q.term || '%' or p.last_name ilike q.term || '%' or p.other_names ilike q.term || '%'))
         or (char_length(q.term) > 3 and (
                (p.first_name || ' ' || p.last_name) ilike '%' || q.term || '%'
             or (p.last_name || ' ' || p.first_name) ilike '%' || q.term || '%'
             or p.other_names ilike '%' || q.term || '%'
             or m.member_number ilike '%' || q.term || '%'
             or p.email ilike '%' || q.term || '%'))
         or (length(q.digits) >= 3 and regexp_replace(coalesce(p.phone, ''), '\D', '', 'g') like '%' || q.digits || '%')
         or (q.digits is not null and m.member_number ilike '%' || q.term || '%'))
  order by lower(p.last_name), lower(p.first_name), m.member_number
  limit least(greatest(coalesce(p_limit, 25), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0)
$$;
grant execute on function public.member_directory(uuid, text, uuid, text, boolean, date, date, text, integer, integer, text, text, integer, integer) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. "Niveau d'études" from SLM App 7.5 (niveauEtudes), which the first import
--    did not carry. Runs after v75_apply; safe to run again.
-- ---------------------------------------------------------------------------
create function public.v75_apply_extra(p_organization_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare o uuid := p_organization_id; n integer;
begin
  perform app.v75_require(o);
  insert into public.person_field_definitions (organization_id, key, label, field_type, sort_order)
  values (o, 'niveau_etudes', '{"fr": "Niveau d''études", "en": "Level of studies"}', 'text', 502)
  on conflict do nothing;
  update public.persons p
     set custom_fields = p.custom_fields || jsonb_build_object('niveau_etudes', app.v75_text(x.data, 'niveauEtudes', 200))
    from public.v75_records x
   where x.organization_id = o and x.collection = 'membres' and x.target_table = 'persons' and x.target_id = p.id
     and app.v75_text(x.data, 'niveauEtudes', 200) is not null
     and (p.custom_fields ->> 'niveau_etudes') is distinct from app.v75_text(x.data, 'niveauEtudes', 200);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.v75_apply_extra(uuid) from public, anon;
grant execute on function public.v75_apply_extra(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Families, as in 7.5: every family with the names of its people, found by
--    the family name or by the name of anyone in it. Row-level security decides.
-- ---------------------------------------------------------------------------
create function public.household_directory(
  p_organization_id uuid, p_search text default null, p_branch_id uuid default null,
  p_limit integer default 50, p_offset integer default 0
) returns table (household_id uuid, name text, address text, branch_id uuid, branch_name text,
                 people jsonb, total_count bigint)
language sql stable set search_path = '' as $$
  with q as (select nullif(btrim(p_search), '') as term)
  select h.id, h.name, h.address, h.branch_id, b.name,
         (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'first_name', p.first_name, 'last_name', p.last_name,
                                                       'role', p.household_role, 'type', p.person_type,
                                                       'member_id', (select m.id from public.members m where m.person_id = p.id limit 1))
                                    order by case p.household_role when 'head' then 0 when 'spouse' then 1 when 'child' then 2 else 3 end, p.date_of_birth nulls last, p.first_name), '[]'::jsonb)
            from public.persons p where p.household_id = h.id and p.archived_at is null),
         count(*) over ()
  from public.households h
  join public.branches b on b.id = h.branch_id
  cross join q
  where h.organization_id = p_organization_id and h.archived_at is null
    and (p_branch_id is null or h.branch_id = p_branch_id)
    and (q.term is null
         or h.name ilike '%' || q.term || '%'
         or exists (select 1 from public.persons p where p.household_id = h.id and p.archived_at is null
                      and ((p.first_name || ' ' || p.last_name) ilike '%' || q.term || '%'
                           or (p.last_name || ' ' || p.first_name) ilike '%' || q.term || '%')))
  order by lower(h.name)
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0)
$$;
grant execute on function public.household_directory(uuid, text, uuid, integer, integer) to authenticated;
