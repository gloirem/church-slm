-- CHURCH OS · Import from SLM App v7.5 (owner's decision, 21 Dec 2026: Church OS
-- replaces 7.5, and all of 7.5's data comes across).
--
-- How it works:
--   1. The owner opens 7.5's encrypted "Copie de consultation" in the import
--      screen and types its password there; it is decrypted in the browser.
--   2. public.v75_stage() keeps every record, untouched, in public.v75_records
--      (one row per 7.5 record), so nothing is lost even where Church OS has
--      no screen for it yet.
--   3. public.v75_apply() fills Church OS from the kept records: churches,
--      departments, families, members (with children, spouse, baptism and
--      departments). Running it again updates what it created and adds what
--      is new; it never deletes.
-- Only holders of data.import at the level of the whole church may do this.

-- ---------------------------------------------------------------------------
-- 1. Kept records
-- ---------------------------------------------------------------------------
create table public.v75_records (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  collection      text not null check (collection ~ '^[a-zA-Z][a-zA-Z0-9_.]{1,40}$'),
  source_id       text not null check (char_length(source_id) between 1 and 300),
  data            jsonb not null check (jsonb_typeof(data) = 'object'),
  snapshot_date   date,
  target_table    text,
  target_id       uuid,
  imported_at     timestamptz not null default now(),
  imported_by     uuid,
  applied_at      timestamptz,
  unique (organization_id, collection, source_id)
);
create index v75_records_org_collection_idx on public.v75_records (organization_id, collection);
create index v75_records_target_idx on public.v75_records (target_id) where target_id is not null;

create trigger v75_records_lock_tenant before update on public.v75_records
  for each row execute function app.lock_tenant_key();
grant all on public.v75_records to service_role;
grant select on public.v75_records to authenticated;
alter table public.v75_records enable row level security;
-- Read-only through the API, for those who may import; written only by the functions below.
create policy v75_records_select on public.v75_records for select to authenticated
  using (organization_id = any ((select app.permission_org_ids('data.import'))::uuid[]));

-- The access log records each import.
alter table public.access_logs drop constraint access_logs_event_check;
alter table public.access_logs add constraint access_logs_event_check
  check (event in ('login', 'login_failed', 'logout', 'export', 'sensitive_read', 'break_glass', 'import'));

-- ---------------------------------------------------------------------------
-- 2. Small helpers
-- ---------------------------------------------------------------------------
create function app.v75_text(p jsonb, p_key text, p_max integer default 300) returns text
language sql immutable set search_path = '' as $$
  select nullif(left(btrim(p ->> p_key), p_max), '')
$$;

create function app.v75_date(p_value text) returns date
language plpgsql immutable set search_path = '' as $$
begin
  if p_value is null or p_value !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' then return null; end if;
  return least(left(p_value, 10)::date, date '2100-01-01');
exception when others then
  return null;
end $$;

-- "Chorale & Louange" → "chorale_louange"
create function app.v75_slug(p_value text) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(left(btrim(regexp_replace(
           translate(lower(coalesce(p_value, '')), 'àâäáãåçéèêëíìîïñóòôöõúùûüýÿœæ', 'aaaaaaceeeeiiiinooooouuuuyyoa'),
           '[^a-z0-9]+', '_', 'g'), '_'), 34), ''), 'x')
$$;

create function app.v75_require(p_organization_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  if not p_organization_id = any (app.permission_org_ids('data.import')) then
    raise exception 'importing data needs data.import for the whole church' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Keep a batch of records of one collection (insert or replace by 7.5 id)
-- ---------------------------------------------------------------------------
create function public.v75_stage(
  p_organization_id uuid, p_collection text, p_rows jsonb, p_snapshot_date date default null
) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  perform app.v75_require(p_organization_id);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'rows must be a list of at most 2000 records' using errcode = '22023';
  end if;
  insert into public.v75_records (organization_id, collection, source_id, data, snapshot_date, imported_by)
  select p_organization_id, p_collection,
         coalesce(nullif(left(r ->> 'id', 300), ''), md5(r::text)),
         r, p_snapshot_date, (select auth.uid())
  from jsonb_array_elements(p_rows) r
  where jsonb_typeof(r) = 'object'
  on conflict (organization_id, collection, source_id) do update
    set data = excluded.data, snapshot_date = excluded.snapshot_date,
        imported_at = now(), imported_by = excluded.imported_by;
  get diagnostics v_count = row_count;
  return v_count;
end $$;
grant execute on function public.v75_stage(uuid, text, jsonb, date) to authenticated;

-- What is kept, per collection, and how much of it is already in Church OS.
create function public.v75_summary(p_organization_id uuid)
returns table (collection text, kept bigint, applied bigint, last_import timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.v75_require(p_organization_id);
  return query
  select r.collection, count(*), count(r.target_id), max(r.imported_at)
  from public.v75_records r
  where r.organization_id = p_organization_id and r.collection not like '%.%'
  group by r.collection order by r.collection;
end $$;
grant execute on function public.v75_summary(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Fill Church OS from the kept records
-- ---------------------------------------------------------------------------
create function public.v75_apply(p_organization_id uuid)
returns table (step text, created integer, updated integer, skipped integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_hq        uuid;
  r           record;
  k           record;
  v_id        uuid;
  v_branch    uuid;
  v_person    uuid;
  v_household uuid;
  v_code      text;
  v_name      text;
  v_n         integer;
  v_created   integer;
  v_updated   integer;
  v_skipped   integer;
  v_status    text;
  v_custom    jsonb;
  v_role      text;
  v_first     text;
  v_last      text;
  v_fields    constant text[][] := array[
    ['profession',      'profession',       'Profession',                  'Profession'],
    ['qualification',   'qualification',    'Qualification',               'Qualification'],
    ['etatCivil',       'etat_civil',       'Situation matrimoniale',      'Marital status'],
    ['typeMariage',     'type_mariage',     'Type de mariage',             'Type of marriage'],
    ['telConjoint',     'tel_conjoint',     'Téléphone du conjoint',       'Spouse''s phone'],
    ['bapteme',         'forme_bapteme',    'Baptême (forme)',             'Baptism (form)'],
    ['affermissement',  'affermissement',   'Affermissement SLM',          'SLM foundations course'],
    ['eglisePrecedente','eglise_provenance','Église de provenance',        'Previous church'],
    ['fonction',        'fonction',         'Fonction exercée',            'Role held'],
    ['quartier',        'quartier',         'Quartier',                    'Neighbourhood'],
    ['ville',           'ville',            'Ville',                       'City'],
    ['province',        'province',         'Province',                    'Province'],
    ['pays',            'pays',             'Pays',                        'Country'],
    ['notes',           'notes_75',         'Notes (SLM App 7.5)',         'Notes (SLM App 7.5)']];
begin
  perform app.v75_require(p_organization_id);

  -- ---- 4.1 Churches (7.5 "branches", matched by name) ---------------------
  select b.id into v_hq from public.branches b
  where b.organization_id = p_organization_id and b.archived_at is null
  order by b.is_headquarters desc, b.created_at limit 1;
  v_created := 0; v_updated := 0; v_skipped := 0;
  for r in
    select x.id, x.source_id, x.target_id, x.data
    from public.v75_records x
    where x.organization_id = p_organization_id and x.collection = 'branches'
    order by (x.data ->> 'statut' = 'Siège') desc, x.data ->> 'nom'
  loop
    v_name := app.v75_text(r.data, 'nom', 120);
    if v_name is null then v_skipped := v_skipped + 1; continue; end if;
    v_id := r.target_id;
    if v_id is null then
      select b.id into v_id from public.branches b
      where b.organization_id = p_organization_id and lower(btrim(b.name)) = lower(v_name) limit 1;
    end if;
    if v_id is null and r.data ->> 'statut' = 'Siège' and v_hq is not null
       and exists (select 1 from public.branches b where b.id = v_hq and b.name ilike '%(placeholder)%') then
      v_id := v_hq;  -- the placeholder headquarters takes the real name
    end if;
    if v_id is null then
      v_code := coalesce(app.v75_text(r.data, 'code', 40), upper(left(app.v75_slug(v_name), 20)));
      v_n := 1;
      while exists (select 1 from public.branches b where b.organization_id = p_organization_id and b.code = v_code) loop
        v_n := v_n + 1;
        v_code := left(coalesce(app.v75_text(r.data, 'code', 36), upper(left(app.v75_slug(v_name), 16))), 36) || '-' || v_n;
      end loop;
      insert into public.branches (organization_id, name, code, is_headquarters, address)
      values (p_organization_id, v_name, v_code, r.data ->> 'statut' = 'Siège' and v_hq is null,
              coalesce(app.v75_text(r.data, 'adresse'), app.v75_text(r.data, 'localisation')))
      returning id into v_id;
      v_hq := coalesce(v_hq, v_id);
      v_created := v_created + 1;
    else
      update public.branches b
         set name = v_name,
             address = coalesce(app.v75_text(r.data, 'adresse'), app.v75_text(r.data, 'localisation'), b.address)
       where b.id = v_id;
      v_updated := v_updated + 1;
    end if;
    update public.v75_records set target_table = 'branches', target_id = v_id, applied_at = now() where id = r.id;
  end loop;
  if v_hq is null then
    raise exception 'the church has no local church to attach people to' using errcode = '23514';
  end if;
  step := 'branches'; created := v_created; updated := v_updated; skipped := v_skipped; return next;

  -- Name of a 7.5 church → Church OS branch (headquarters when unknown).
  drop table if exists pg_temp.v75_branch_map;
  create temporary table v75_branch_map on commit drop as
    select lower(btrim(x.data ->> 'nom')) as name, x.target_id as branch_id
    from public.v75_records x
    where x.organization_id = p_organization_id and x.collection = 'branches' and x.target_id is not null;

  -- ---- 4.2 Departments (7.5 "ministeres") ------------------------------------
  v_created := 0; v_updated := 0; v_skipped := 0;
  for r in
    select x.id, x.target_id, x.data from public.v75_records x
    where x.organization_id = p_organization_id and x.collection = 'ministeres'
  loop
    v_name := app.v75_text(r.data, 'nom', 120);
    if v_name is null then v_skipped := v_skipped + 1; continue; end if;
    v_branch := (select m.branch_id from v75_branch_map m where m.name = lower(btrim(r.data ->> 'branche')));
    v_id := r.target_id;
    if v_id is null then
      select mi.id into v_id from public.ministries mi
      where mi.organization_id = p_organization_id and lower(mi.name) = lower(v_name) limit 1;
    end if;
    if v_id is null then
      v_code := app.v75_slug(v_name); v_n := 1;
      if char_length(v_code) < 2 then v_code := 'dep_' || v_code; end if;
      while exists (select 1 from public.ministries mi where mi.organization_id = p_organization_id and mi.code = v_code) loop
        v_n := v_n + 1; v_code := left(app.v75_slug(v_name), 34) || '_' || v_n;
      end loop;
      insert into public.ministries (organization_id, branch_id, code, name, kind, purpose)
      values (p_organization_id, v_branch, v_code, v_name, 'department', app.v75_text(r.data, 'description', 1000))
      returning id into v_id;
      v_created := v_created + 1;
    else
      update public.ministries mi
         set name = v_name, purpose = coalesce(app.v75_text(r.data, 'description', 1000), mi.purpose)
       where mi.id = v_id;
      v_updated := v_updated + 1;
    end if;
    update public.v75_records set target_table = 'ministries', target_id = v_id, applied_at = now() where id = r.id;
  end loop;
  step := 'ministeres'; created := v_created; updated := v_updated; skipped := v_skipped; return next;

  -- ---- 4.3 Families (7.5 "familles") ----------------------------------------
  v_created := 0; v_updated := 0; v_skipped := 0;
  for r in
    select x.id, x.target_id, x.data,
           (select mm.data ->> 'branche' from public.v75_records mm
             where mm.organization_id = p_organization_id and mm.collection = 'membres'
               and mm.source_id = x.data ->> 'chef') as chef_branch
    from public.v75_records x
    where x.organization_id = p_organization_id and x.collection = 'familles'
  loop
    v_name := app.v75_text(r.data, 'nom', 160);
    if v_name is null then v_skipped := v_skipped + 1; continue; end if;
    v_branch := coalesce((select m.branch_id from v75_branch_map m where m.name = lower(btrim(r.chef_branch))), v_hq);
    if r.target_id is null then
      insert into public.households (organization_id, branch_id, name, address)
      values (p_organization_id, v_branch, v_name, app.v75_text(r.data, 'adresse'))
      returning id into v_id;
      v_created := v_created + 1;
    else
      v_id := r.target_id;
      update public.households h set name = v_name, address = coalesce(app.v75_text(r.data, 'adresse'), h.address) where h.id = v_id;
      v_updated := v_updated + 1;
    end if;
    update public.v75_records set target_table = 'households', target_id = v_id, applied_at = now() where id = r.id;
  end loop;
  step := 'familles'; created := v_created; updated := v_updated; skipped := v_skipped; return next;

  -- ---- 4.4 Members (7.5 "membres") ------------------------------------------
  -- Extra fields for what Church OS has no column for (all text, kept as typed).
  for v_n in 1 .. array_length(v_fields, 1) loop
    insert into public.person_field_definitions (organization_id, key, label, field_type, sort_order)
    values (p_organization_id, v_fields[v_n][2], jsonb_build_object('fr', v_fields[v_n][3], 'en', v_fields[v_n][4]), 'text', 500 + v_n)
    on conflict (organization_id, key) do update set archived_at = null
      where public.person_field_definitions.archived_at is not null;
  end loop;

  v_created := 0; v_updated := 0; v_skipped := 0;
  for r in
    select x.id, x.source_id, x.target_id, x.data,
           (select f.target_id from public.v75_records f
             where f.organization_id = p_organization_id and f.collection = 'familles'
               and f.source_id = x.data ->> 'famille') as household_id,
           (select f.data from public.v75_records f
             where f.organization_id = p_organization_id and f.collection = 'familles'
               and f.source_id = x.data ->> 'famille') as family
    from public.v75_records x
    where x.organization_id = p_organization_id and x.collection = 'membres'
  loop
    v_last  := app.v75_text(r.data, 'nom', 80);
    v_first := coalesce(app.v75_text(r.data, 'prenom', 80), app.v75_text(r.data, 'postnom', 80), v_last);
    if v_last is null then v_skipped := v_skipped + 1; continue; end if;
    v_branch := coalesce((select m.branch_id from v75_branch_map m where m.name = lower(btrim(r.data ->> 'branche'))), v_hq);
    v_status := case r.data ->> 'statut'
                  when 'Inactif' then 'inactive' when 'Transféré' then 'moved'
                  when 'Décédé' then 'deceased' when 'Visiteur' then null else 'active' end;
    v_custom := '{}';
    for v_n in 1 .. array_length(v_fields, 1) loop
      if app.v75_text(r.data, v_fields[v_n][1]) is not null then
        v_custom := v_custom || jsonb_build_object(v_fields[v_n][2], app.v75_text(r.data, v_fields[v_n][1]));
      end if;
    end loop;
    v_name := nullif(concat_ws(' ', app.v75_text(r.data, 'conjointPrenom'), app.v75_text(r.data, 'conjointNom'),
                                    app.v75_text(r.data, 'conjointPostnom')), '');
    v_role := case
                when r.household_id is null then null
                when r.family ->> 'chef' = r.source_id then 'head'
                when r.data ->> 'etatCivil' like 'Mari%' then 'spouse'
                else 'other' end;

    v_person := r.target_id;
    if v_person is null then
      insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, other_names,
                                  date_of_birth, gender, email, phone, address, married_on, household_id, household_role, custom_fields)
      values (p_organization_id, v_branch, case when v_status is null then 'visitor' else 'member' end,
              v_first, v_last, case when v_first = app.v75_text(r.data, 'postnom', 80) then null else app.v75_text(r.data, 'postnom', 80) end,
              app.v75_date(r.data ->> 'dateNaissance'),
              case r.data ->> 'sexe' when 'Homme' then 'male' when 'Femme' then 'female' end,
              case when r.data ->> 'email' ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then lower(left(r.data ->> 'email', 254)) end,
              app.v75_text(r.data, 'telephone', 32),
              nullif(concat_ws(', ', nullif(concat_ws(' ', app.v75_text(r.data, 'avenue'), app.v75_text(r.data, 'numero')), ''),
                               app.v75_text(r.data, 'quartier'), app.v75_text(r.data, 'ville'), app.v75_text(r.data, 'reference')), ''),
              coalesce(app.v75_date(r.data ->> 'dateMariage'), case when v_role in ('head', 'spouse') then app.v75_date(r.family ->> 'dateMariage') end),
              r.household_id, v_role, v_custom)
      returning id into v_person;
      if v_status is not null then
        insert into public.members (organization_id, person_id, branch_id, status)
        values (p_organization_id, v_person, v_branch, v_status);
      end if;
      v_created := v_created + 1;
    else
      update public.persons p
         set first_name = v_first, last_name = v_last,
             date_of_birth = coalesce(app.v75_date(r.data ->> 'dateNaissance'), p.date_of_birth),
             gender = coalesce(case r.data ->> 'sexe' when 'Homme' then 'male' when 'Femme' then 'female' end, p.gender),
             phone = coalesce(app.v75_text(r.data, 'telephone', 32), p.phone),
             married_on = coalesce(app.v75_date(r.data ->> 'dateMariage'), p.married_on),
             household_id = coalesce(r.household_id, p.household_id),
             household_role = coalesce(v_role, p.household_role),
             custom_fields = p.custom_fields || v_custom
       where p.id = v_person;
      if v_status is not null then
        update public.members m set status = v_status where m.person_id = v_person and m.status <> v_status;
        if not found and not exists (select 1 from public.members m where m.person_id = v_person) then
          insert into public.members (organization_id, person_id, branch_id, status)
          values (p_organization_id, v_person, v_branch, v_status);
          update public.persons set person_type = 'member' where id = v_person;
        end if;
      end if;
      v_updated := v_updated + 1;
    end if;
    update public.v75_records set target_table = 'persons', target_id = v_person, applied_at = now() where id = r.id;

    -- Baptism (one per person).
    if app.v75_date(r.data ->> 'dateBapteme') is not null
       and not exists (select 1 from public.baptisms b where b.person_id = v_person and b.archived_at is null) then
      insert into public.baptisms (organization_id, branch_id, person_id, baptized_on, note)
      values (p_organization_id, v_branch, v_person, app.v75_date(r.data ->> 'dateBapteme'), app.v75_text(r.data, 'bapteme'));
    end if;

    -- Spouse outside the church (one written down by name in 7.5).
    if v_name is not null
       and not exists (select 1 from public.person_relationships pr
                       where pr.person_id = v_person and pr.kind = 'spouse' and pr.archived_at is null) then
      insert into public.person_relationships (organization_id, branch_id, person_id, related_name, kind, note)
      values (p_organization_id, v_branch, v_person, left(v_name, 160), 'spouse',
              case when app.v75_text(r.data, 'telConjoint') is not null then left('Tél. ' || app.v75_text(r.data, 'telConjoint'), 300) end);
    end if;

    -- Departments and the role held in each.
    for k in select d ->> 'nom' as nom, coalesce(d ->> 'fonction', '') as fonction
             from jsonb_array_elements(case when jsonb_typeof(r.data -> 'departements') = 'array' then r.data -> 'departements' else '[]' end) d
    loop
      v_id := (select x.target_id from public.v75_records x
               where x.organization_id = p_organization_id and x.collection = 'ministeres'
                 and lower(btrim(x.data ->> 'nom')) = lower(btrim(k.nom)) limit 1);
      if v_id is null or exists (select 1 from public.ministry_members mm
                                 where mm.ministry_id = v_id and mm.person_id = v_person and mm.left_on is null) then
        continue;
      end if;
      insert into public.ministry_members (organization_id, ministry_id, person_id, role, skills)
      values (p_organization_id, v_id, v_person,
              case when k.fonction ~* 'coordinat' then 'coordinator'
                   when k.fonction ~* '(adjoint|vice)' then 'assistant'
                   when k.fonction ~* '(respons|chef|pr[ée]sident|dirige|leader)' then 'leader'
                   when k.fonction ~* 'secr[ée]t' then 'secretary'
                   when k.fonction ~* 'tr[ée]sor' then 'treasurer'
                   else 'member' end,
              nullif(left(btrim(k.fonction), 300), ''));
    end loop;

    -- Children written on the parent's record: one person per child, shared
    -- by both parents of the same family.
    for k in select c from jsonb_array_elements(case when jsonb_typeof(r.data -> 'enfants') = 'array' then r.data -> 'enfants' else '[]' end) c
    loop
      v_last := coalesce(app.v75_text(k.c, 'nom', 80), app.v75_text(r.data, 'nom', 80));
      v_first := coalesce(app.v75_text(k.c, 'prenom', 80), app.v75_text(k.c, 'postnom', 80), v_last);
      v_code := coalesce(r.data ->> 'famille', r.source_id) || '|' || lower(v_last) || '|' || lower(v_first) || '|' || coalesce(k.c ->> 'dateNaissance', '');
      select x.target_id into v_id from public.v75_records x
      where x.organization_id = p_organization_id and x.collection = 'membres.enfant' and x.source_id = left(v_code, 300);
      if v_id is null then
        insert into public.persons (organization_id, primary_branch_id, person_type, first_name, last_name, other_names,
                                    date_of_birth, gender, household_id, household_role)
        values (p_organization_id, v_branch, 'contact', v_first, v_last,
                case when v_first = app.v75_text(k.c, 'postnom', 80) then null else app.v75_text(k.c, 'postnom', 80) end,
                app.v75_date(k.c ->> 'dateNaissance'),
                case when k.c ->> 'sexe' in ('Homme', 'Garçon', 'M') then 'male' when k.c ->> 'sexe' in ('Femme', 'Fille', 'F') then 'female' end,
                r.household_id, case when r.household_id is not null then 'child' end)
        returning id into v_id;
        insert into public.v75_records (organization_id, collection, source_id, data, target_table, target_id, imported_by, applied_at)
        values (p_organization_id, 'membres.enfant', left(v_code, 300), k.c, 'persons', v_id, (select auth.uid()), now());
      end if;
      if not exists (select 1 from public.person_relationships pr
                     where pr.person_id = v_id and pr.related_person_id = v_person and pr.kind = 'parent') then
        insert into public.person_relationships (organization_id, branch_id, person_id, related_person_id, kind)
        values (p_organization_id, v_branch, v_id, v_person, 'parent');
      end if;
    end loop;
  end loop;
  step := 'membres'; created := v_created; updated := v_updated; skipped := v_skipped; return next;

  -- Spouses who are both members of the same family: one link between them,
  -- in place of the name written down.
  v_n := 0;
  for r in
    select a.target_id as a_id, b.target_id as b_id
    from public.v75_records a
    join public.v75_records b
      on b.organization_id = a.organization_id and b.collection = 'membres'
     and b.data ->> 'famille' = a.data ->> 'famille' and a.source_id < b.source_id
    join public.persons pa on pa.id = a.target_id
    join public.persons pb on pb.id = b.target_id
    where a.organization_id = p_organization_id and a.collection = 'membres'
      and coalesce(a.data ->> 'famille', '') <> ''
      and pa.household_role in ('head', 'spouse') and pb.household_role in ('head', 'spouse')
      and pa.household_role <> pb.household_role
  loop
    update public.person_relationships set archived_at = now()
     where person_id in (r.a_id, r.b_id) and kind = 'spouse' and related_person_id is null and archived_at is null;
    if not exists (select 1 from public.person_relationships pr
                   where pr.kind = 'spouse' and pr.archived_at is null
                     and ((pr.person_id, pr.related_person_id) in ((r.a_id, r.b_id), (r.b_id, r.a_id)))) then
      insert into public.person_relationships (organization_id, branch_id, person_id, related_person_id, kind)
      select p_organization_id, p.primary_branch_id, r.a_id, r.b_id, 'spouse' from public.persons p where p.id = r.a_id;
      v_n := v_n + 1;
    end if;
  end loop;
  step := 'couples'; created := v_n; updated := 0; skipped := 0; return next;

  insert into public.access_logs (organization_id, profile_id, event, detail)
  values (p_organization_id, (select auth.uid()), 'import',
          jsonb_build_object('what', 'slm_app_7_5',
                             'kept', (select count(*) from public.v75_records x where x.organization_id = p_organization_id)));
end $$;
grant execute on function public.v75_apply(uuid) to authenticated;
