-- CHURCH OS · Duplicates: find them, merge them, or mark them as two
-- different people.
--
-- SLM App 7.5 created a family automatically from each member's spouse
-- fields. When the spouse's name was spelt differently on the two records
-- ("Reagan" / "Reagen"), or one record had no link to the other, 7.5 made a
-- second family, and sometimes a second record for the same person (a visitor
-- who became a member, a person registered twice). The import copied those
-- duplicates. These functions let the church office merge them.
--
-- Merging keeps one record and moves everything attached to the other onto
-- it: family, member record (when the kept one has none), department,
-- attendance, interviews, giving, etc. The other record is archived, not
-- deleted. Each merge is logged in person_merges.

-- ---------------------------------------------------------------------------
-- 1. Log of merges and pairs marked "two different people"
-- ---------------------------------------------------------------------------
create table public.person_merges (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  kind            text not null check (kind in ('person', 'household')),
  kept_id         uuid not null,
  dropped_id      uuid not null,
  kept_label      text,
  dropped_label   text,
  moved           integer not null default 0,
  left_behind     integer not null default 0,
  merged_by       uuid,
  merged_at       timestamptz not null default now()
);
create index person_merges_org_idx on public.person_merges (organization_id, merged_at desc);
alter table public.person_merges enable row level security;
create policy person_merges_select on public.person_merges for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and app.has_permission('persons.edit', organization_id));
grant select on public.person_merges to authenticated;

create table public.duplicate_dismissals (
  organization_id uuid not null references public.organizations (id),
  kind            text not null check (kind in ('person', 'household')),
  first_id        uuid not null,
  second_id       uuid not null check (first_id < second_id),
  dismissed_by    uuid,
  dismissed_at    timestamptz not null default now(),
  primary key (organization_id, kind, first_id, second_id)
);
alter table public.duplicate_dismissals enable row level security;
create policy duplicate_dismissals_select on public.duplicate_dismissals for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[])
         and app.has_permission('persons.edit', organization_id));
grant select on public.duplicate_dismissals to authenticated;
create trigger person_merges_lock_tenant before update on public.person_merges for each row execute function app.lock_tenant_key();
create trigger duplicate_dismissals_lock_tenant before update on public.duplicate_dismissals for each row execute function app.lock_tenant_key();

-- ---------------------------------------------------------------------------
-- 2. Name key: lower case, no accents, no vowels, h or y, no doubled letters.
--    "Reagan" and "Reagen" give the same key; so do "Mahibwe" and "Maibwe".
-- ---------------------------------------------------------------------------
create function app.name_key(p_text text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(regexp_replace(
           translate(lower(coalesce(p_text, '')), 'àâäáãéèêëíìîïóòôöõúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'),
           '[^a-z ]+', ' ', 'g'),
         '(\S)[aeiouhy]+', '\1', 'g'),
       '([a-z])\1+', '\1', 'g'))
$$;

create function app.phone_key(p_phone text) returns text
language sql immutable set search_path = '' as $$
  select nullif(right(regexp_replace(split_part(coalesce(p_phone, ''), '/', 1), '\D', '', 'g'), 9), '')
$$;
-- Lower case, no accents, letters only: "Ismaël" and "ISMAEL" are the same.
create function app.plain_name(p_text text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(translate(lower(coalesce(p_text, '')), 'àâäáãéèêëíìîïóòôöõúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z]+', '', 'g')
$$;
grant execute on function app.name_key(text), app.phone_key(text), app.plain_name(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Merging two people (no permission check: see the public functions)
-- ---------------------------------------------------------------------------
create function app.merge_persons_core(p_keep uuid, p_drop uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.persons; d public.persons;
  km public.members; dm public.members;
  r record; x record;
  v_moved integer := 0; v_left integer := 0;
begin
  select * into k from public.persons where id = p_keep for update;
  select * into d from public.persons where id = p_drop for update;
  if k.id is null or d.id is null or k.id = d.id or k.organization_id <> d.organization_id then
    raise exception 'two different records of the same church are needed' using errcode = '22023';
  end if;
  if k.archived_at is not null or d.archived_at is not null then
    raise exception 'an archived record cannot be merged' using errcode = '22023';
  end if;
  select * into km from public.members where person_id = k.id;
  select * into dm from public.members where person_id = d.id;

  -- The login link can only sit on one record.
  if d.profile_id is not null then
    update public.persons set profile_id = null where id = d.id;
  end if;

  -- The kept record keeps its details; its gaps are filled from the other one.
  update public.persons set
    other_names      = coalesce(k.other_names, d.other_names),
    date_of_birth    = coalesce(k.date_of_birth, d.date_of_birth),
    gender           = coalesce(k.gender, d.gender),
    email            = coalesce(k.email, d.email),
    phone            = coalesce(k.phone, d.phone),
    address          = coalesce(k.address, d.address),
    preferred_locale = coalesce(k.preferred_locale, d.preferred_locale),
    married_on       = coalesce(k.married_on, d.married_on),
    photo_path       = coalesce(k.photo_path, d.photo_path),
    custom_fields    = d.custom_fields || k.custom_fields,
    profile_id       = coalesce(k.profile_id, d.profile_id),
    household_id     = coalesce(k.household_id, d.household_id),
    household_role   = case when k.household_id is null then d.household_role else k.household_role end,
    primary_branch_id = case when km.id is null and dm.id is not null then dm.branch_id else k.primary_branch_id end,
    person_type      = case
                         when km.id is not null or dm.id is not null then 'member'
                         when k.person_type = 'contact' and d.person_type <> 'contact' then d.person_type
                         else k.person_type end
  where id = k.id;

  -- Member record: the other one's moves over when the kept person has none;
  -- when both have one, the other is archived (its number is no longer used).
  if dm.id is not null then
    if km.id is null then
      update public.members set person_id = k.id where id = dm.id;
      v_moved := v_moved + 1;
    else
      update public.members set archived_at = coalesce(archived_at, now()), archived_by = (select auth.uid()) where id = dm.id;
      update public.members set joined_on = least(km.joined_on, dm.joined_on),
                                first_visit_on = least(km.first_visit_on, dm.first_visit_on)
       where id = km.id and (km.joined_on is null or km.first_visit_on is null
                             or dm.joined_on < km.joined_on or dm.first_visit_on < km.first_visit_on);
    end if;
  end if;

  -- Everything else that points to the other record now points to the kept
  -- one. A row that cannot move (it would repeat one the kept person already
  -- has, or the table does not allow the change) stays with the archived record.
  for r in
    select c.conrelid::regclass::text as tbl, a.attname as col
    from pg_constraint c
    cross join lateral unnest(c.conkey, c.confkey) as u(own, ref)
    join pg_attribute a  on a.attrelid = c.conrelid and a.attnum = u.own
    join pg_attribute ra on ra.attrelid = c.confrelid and ra.attnum = u.ref and ra.attname = 'id'
    where c.contype = 'f' and c.confrelid = 'public.persons'::regclass
      and c.conrelid <> 'public.members'::regclass
  loop
    for x in execute format('select ctid from %s where %I = $1', r.tbl, r.col) using d.id loop
      begin
        execute format('update %s set %I = $1 where ctid = $2', r.tbl, r.col) using k.id, x.ctid;
        v_moved := v_moved + 1;
      exception when others then
        v_left := v_left + 1;
      end;
    end loop;
  end loop;

  -- The 7.5 copy now points to the kept record, so a new import does not
  -- bring the duplicate back.
  update public.v75_records set target_id = k.id where target_id = d.id and organization_id = k.organization_id;

  update public.persons set archived_at = now(), archived_by = (select auth.uid()),
                            household_id = null, household_role = null
   where id = d.id;

  insert into public.person_merges (organization_id, kind, kept_id, dropped_id, kept_label, dropped_label, moved, left_behind, merged_by)
  values (k.organization_id, 'person', k.id, d.id,
          k.last_name || ' ' || k.first_name, d.last_name || ' ' || d.first_name, v_moved, v_left, (select auth.uid()));
  return jsonb_build_object('moved', v_moved, 'left_behind', v_left);
end $$;
revoke all on function app.merge_persons_core(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Merging two families: the people of the other family join the kept one;
--    the other family is archived. A second head of family becomes "other".
-- ---------------------------------------------------------------------------
create function app.merge_households_core(p_keep uuid, p_drop uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  k public.households; d public.households; v_moved integer;
begin
  select * into k from public.households where id = p_keep for update;
  select * into d from public.households where id = p_drop for update;
  if k.id is null or d.id is null or k.id = d.id or k.organization_id <> d.organization_id then
    raise exception 'two different families of the same church are needed' using errcode = '22023';
  end if;
  if k.archived_at is not null or d.archived_at is not null then
    raise exception 'an archived family cannot be merged' using errcode = '22023';
  end if;
  update public.persons p
     set household_id = k.id,
         household_role = case when p.household_role = 'head'
                                and exists (select 1 from public.persons h where h.household_id = k.id and h.household_role = 'head')
                               then 'other' else p.household_role end
   where p.household_id = d.id;
  get diagnostics v_moved = row_count;
  update public.households set address = coalesce(k.address, d.address) where id = k.id;
  update public.v75_records set target_id = k.id where target_id = d.id and organization_id = k.organization_id;
  update public.households set archived_at = now(), archived_by = (select auth.uid()) where id = d.id;
  insert into public.person_merges (organization_id, kind, kept_id, dropped_id, kept_label, dropped_label, moved, left_behind, merged_by)
  values (k.organization_id, 'household', k.id, d.id, k.name, d.name, v_moved, 0, (select auth.uid()));
  return jsonb_build_object('moved', v_moved, 'left_behind', 0);
end $$;
revoke all on function app.merge_households_core(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. What the church office calls. Both records must be ones the caller may
--    edit and archive.
-- ---------------------------------------------------------------------------
create function public.merge_persons(p_keep uuid, p_drop uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ok boolean;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select bool_and(app.has_permission('persons.edit', p.organization_id, p.primary_branch_id)
                  and app.has_permission('persons.archive', p.organization_id, p.primary_branch_id))
         and count(*) = 2
    into v_ok
    from public.persons p where p.id in (p_keep, p_drop);
  if not coalesce(v_ok, false) then
    raise exception 'merging needs the permission to edit and archive both records' using errcode = '42501';
  end if;
  return app.merge_persons_core(p_keep, p_drop);
end $$;
revoke all on function public.merge_persons(uuid, uuid) from public, anon;
grant execute on function public.merge_persons(uuid, uuid) to authenticated;

create function public.merge_households(p_keep uuid, p_drop uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_ok boolean;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select bool_and(app.has_permission('persons.edit', h.organization_id, h.branch_id)
                  and app.has_permission('persons.archive', h.organization_id, h.branch_id))
         and count(*) = 2
    into v_ok
    from public.households h where h.id in (p_keep, p_drop);
  if not coalesce(v_ok, false) then
    raise exception 'merging needs the permission to edit and archive both families' using errcode = '42501';
  end if;
  return app.merge_households_core(p_keep, p_drop);
end $$;
revoke all on function public.merge_households(uuid, uuid) from public, anon;
grant execute on function public.merge_households(uuid, uuid) to authenticated;

-- "These are two different people / families": the pair is no longer suggested.
create function public.dismiss_duplicate(p_kind text, p_first uuid, p_second uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_org uuid; v_ok boolean;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  if p_kind = 'person' then
    select min(p.organization_id::text)::uuid,
           bool_and(app.has_permission('persons.edit', p.organization_id, p.primary_branch_id)) and count(*) = 2
             and count(distinct p.organization_id) = 1
      into v_org, v_ok from public.persons p where p.id in (p_first, p_second);
  elsif p_kind = 'household' then
    select min(h.organization_id::text)::uuid,
           bool_and(app.has_permission('persons.edit', h.organization_id, h.branch_id)) and count(*) = 2
             and count(distinct h.organization_id) = 1
      into v_org, v_ok from public.households h where h.id in (p_first, p_second);
  end if;
  if not coalesce(v_ok, false) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  insert into public.duplicate_dismissals (organization_id, kind, first_id, second_id, dismissed_by)
  values (v_org, p_kind, least(p_first, p_second), greatest(p_first, p_second), (select auth.uid()))
  on conflict do nothing;
end $$;
revoke all on function public.dismiss_duplicate(text, uuid, uuid) from public, anon;
grant execute on function public.dismiss_duplicate(text, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Possible duplicates. Runs with the caller's rights (row-level security
--    decides what they see).
--    People: same phone number and a name in common; or the same first and
--    last name, spelling aside (never a man and a woman).
--    Families: the same name, spelling aside.
-- ---------------------------------------------------------------------------
create function public.duplicate_candidates(p_organization_id uuid)
returns table (kind text, reason text, first_id uuid, second_id uuid)
language sql stable set search_path = '' as $$
  with p as (
    select p.id, app.name_key(p.first_name) fk, app.name_key(p.last_name) lk,
           app.plain_name(p.first_name) fp, app.plain_name(p.last_name) lp,
           app.phone_key(p.phone) ph, p.gender
      from public.persons p
     where p.organization_id = p_organization_id and p.archived_at is null
  ),
  pp as (
    select 'person'::text kind,
           case when a.ph is not null and a.ph = b.ph and length(a.ph) = 9 then 'phone' else 'name' end reason,
           a.id first_id, b.id second_id
      from p a join p b on a.id < b.id
     where (a.gender is null or b.gender is null or a.gender = b.gender)
       and ((a.ph is not null and length(a.ph) = 9 and a.ph = b.ph and (a.fk = b.fk or a.lk = b.lk))
            or (a.fk <> '' and a.fk = b.fk and a.lk <> '' and a.lk = b.lk
                and left(a.fp, 3) = left(b.fp, 3) and left(a.lp, 4) = left(b.lp, 4)))
  ),
  h as (
    select h.id, app.name_key(regexp_replace(h.name, '^\s*famille\s+', '', 'i')) nk
      from public.households h
     where h.organization_id = p_organization_id and h.archived_at is null
  ),
  hh as (
    select 'household'::text, 'name'::text, a.id, b.id
      from h a join h b on a.id < b.id
     where a.nk <> '' and a.nk = b.nk
  )
  select c.* from (select * from pp union all select * from hh) c
   where not exists (select 1 from public.duplicate_dismissals d
                      where d.organization_id = p_organization_id and d.kind = c.kind
                        and d.first_id = c.first_id and d.second_id = c.second_id)
$$;
revoke all on function public.duplicate_candidates(uuid) from public, anon;
grant execute on function public.duplicate_candidates(uuid) to authenticated;
