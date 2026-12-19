-- CHURCH OS · Division 01 · increment F · extra fields per church, spreadsheet import.

-- ---------------------------------------------------------------------------
-- 1. Extra fields. Each church defines the additional information it keeps on
-- a person; the values live on the person record. Definitions are managed by
-- whoever holds settings.manage; values follow the person's own rules (staff
-- with persons.edit; never the person themself).
-- ---------------------------------------------------------------------------
create table public.person_field_definitions (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  key             text not null check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  label           jsonb not null check (jsonb_typeof(label) = 'object' and coalesce(btrim(label ->> 'fr'), '') <> ''),
  field_type      text not null default 'text' check (field_type in ('text', 'number', 'date', 'choice')),
  options         jsonb not null default '[]' check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) <= 30),
  sort_order      integer not null default 100 check (sort_order between 1 and 999),
  archived_at     timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (organization_id, id),
  unique (organization_id, key),
  check (field_type <> 'choice' or jsonb_array_length(options) >= 1)
);
create index person_field_definitions_org_idx on public.person_field_definitions (organization_id, sort_order);

-- The key and the type are fixed once created: values already stored depend on them.
create function app.guard_person_field_definition() returns trigger
language plpgsql set search_path = '' as $$
begin
  if app.is_api_user() and (new.key, new.field_type) is distinct from (old.key, old.field_type) then
    raise exception 'the key and type of a field are fixed: archive it and add another' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger person_field_definitions_guard before update on public.person_field_definitions
  for each row execute function app.guard_person_field_definition();
create trigger person_field_definitions_lock_tenant before update on public.person_field_definitions
  for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.person_field_definitions
  for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.person_field_definitions
  for each row execute function app.audit();

grant all on public.person_field_definitions to service_role;
grant select, insert, update on public.person_field_definitions to authenticated;
alter table public.person_field_definitions enable row level security;
create policy person_field_definitions_select on public.person_field_definitions for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]));
create policy person_field_definitions_insert on public.person_field_definitions for insert to authenticated
  with check (organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]));
create policy person_field_definitions_update on public.person_field_definitions for update to authenticated
  using (organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]))
  with check (organization_id = any ((select app.permission_org_ids('settings.manage'))::uuid[]));

alter table public.persons
  add column custom_fields jsonb not null default '{}' check (jsonb_typeof(custom_fields) = 'object');

-- Every value is text, belongs to a field of the same church, and fits the
-- field's type. A value kept from before (field archived since) may stay.
create function app.check_person_custom_fields() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_key text; v_value jsonb; v_text text;
  v_def public.person_field_definitions;
begin
  if tg_op = 'UPDATE' and new.custom_fields = old.custom_fields then return new; end if;
  for v_key, v_value in select * from jsonb_each(new.custom_fields) loop
    if tg_op = 'UPDATE' and old.custom_fields -> v_key = v_value then continue; end if;
    if jsonb_typeof(v_value) <> 'string' then
      raise exception 'extra field % must be text', v_key using errcode = '23514';
    end if;
    v_text := v_value #>> '{}';
    select * into v_def from public.person_field_definitions d
    where d.organization_id = new.organization_id and d.key = v_key and d.archived_at is null;
    if v_def.id is null then
      raise exception 'unknown extra field %', v_key using errcode = '23514';
    end if;
    if char_length(v_text) = 0 or char_length(v_text) > 300
       or (v_def.field_type = 'number' and v_text !~ '^-?[0-9]{1,12}([.][0-9]{1,4})?$')
       or (v_def.field_type = 'date' and v_text !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
       or (v_def.field_type = 'choice' and not v_def.options ? v_text) then
      raise exception 'value not accepted for extra field %', v_key using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;
create trigger persons_custom_fields before insert or update of custom_fields on public.persons
  for each row execute function app.check_person_custom_fields();

-- Own-record path: extra fields join the list a person cannot change themself.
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
  if ((new.first_name, new.last_name, new.other_names, new.date_of_birth, new.gender)
        is distinct from (old.first_name, old.last_name, old.other_names, old.date_of_birth, old.gender)
      or new.custom_fields is distinct from old.custom_fields)
     and not v_staff then
    raise exception 'name, date of birth, gender and extra fields are changed by the church office' using errcode = '42501';
  end if;
  if (new.archived_at, new.archived_by) is distinct from (old.archived_at, old.archived_by) then
    if not app.has_permission('persons.archive', old.organization_id, old.primary_branch_id) then
      raise exception 'archiving needs persons.archive' using errcode = '42501';
    end if;
    new.archived_by := case when new.archived_at is null then null else (select auth.uid()) end;
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Import of a member list (from a spreadsheet saved as CSV). Runs with the
-- caller's own rights through register_member, so the permissions, the
-- numbering and the history are those of a normal registration. A line that
-- looks like somebody already on the register (same e-mail, same phone, or
-- same first and last name) is NOT imported: it is reported for a person to
-- decide. One bad line never stops the others.
-- ---------------------------------------------------------------------------
create function public.import_members(p_organization_id uuid, p_branch_id uuid, p_rows jsonb, p_dry_run boolean default true)
returns table (line integer, outcome text, detail text, member_number text)
language plpgsql set search_path = '' as $$
declare
  v_row jsonb; v_line integer := 0; v_member uuid; v_number text; v_match text;
  v_first text; v_last text; v_phone text; v_email text; v_status text;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 500 then
    raise exception 'between 1 and 500 lines per import' using errcode = '22023';
  end if;
  if not app.has_permission('persons.create', p_organization_id, p_branch_id) then
    raise exception 'missing permission to register members in this branch' using errcode = '42501';
  end if;
  for v_row in select * from jsonb_array_elements(p_rows) loop
    v_line := v_line + 1;
    v_first := nullif(btrim(v_row ->> 'first_name'), '');
    v_last  := nullif(btrim(v_row ->> 'last_name'), '');
    v_phone := nullif(btrim(v_row ->> 'phone'), '');
    v_email := nullif(lower(btrim(v_row ->> 'email')), '');
    v_status := coalesce(nullif(btrim(v_row ->> 'status'), ''), 'active');
    if v_first is null or v_last is null then
      return query select v_line, 'error', 'first name and last name are required', null::text; continue;
    end if;
    if coalesce(v_row ->> 'date_of_birth', '') !~ '^\s*([0-9]{4}-[0-9]{2}-[0-9]{2})?\s*$'
       or coalesce(v_row ->> 'joined_on', '') !~ '^\s*([0-9]{4}-[0-9]{2}-[0-9]{2})?\s*$' then
      return query select v_line, 'error', 'date not recognised (use YYYY-MM-DD)', null::text; continue;
    end if;
    if v_status not in ('active', 'candidate', 'inactive')
       or coalesce(nullif(btrim(v_row ->> 'gender'), ''), 'female') not in ('female', 'male') then
      return query select v_line, 'error', 'status or gender not recognised', null::text; continue;
    end if;
    select d.matched_on into v_match
    from public.person_duplicates(p_organization_id, v_first, v_last, v_phone, v_email) d limit 1;
    if v_match is not null then
      return query select v_line, 'duplicate', v_match, null::text; continue;
    end if;
    if p_dry_run then
      return query select v_line, 'ready', null::text, null::text; continue;
    end if;
    begin
      v_member := public.register_member(
        p_organization_id => p_organization_id, p_branch_id => p_branch_id,
        p_first_name => v_first, p_last_name => v_last,
        p_other_names => nullif(btrim(v_row ->> 'other_names'), ''),
        p_gender => nullif(btrim(v_row ->> 'gender'), ''),
        p_date_of_birth => nullif(btrim(v_row ->> 'date_of_birth'), '')::date,
        p_phone => v_phone, p_email => v_email,
        p_address => nullif(btrim(v_row ->> 'address'), ''),
        p_status => v_status,
        p_joined_on => nullif(btrim(v_row ->> 'joined_on'), '')::date);
      select m.member_number into v_number from public.members m where m.id = v_member;
      return query select v_line, 'created', null::text, v_number;
    exception when others then
      return query select v_line, 'error', sqlerrm, null::text;
    end;
  end loop;
end $$;
grant execute on function public.import_members(uuid, uuid, jsonb, boolean) to authenticated;
