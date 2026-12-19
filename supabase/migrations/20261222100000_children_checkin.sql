-- CHURCH OS · Division 02 · increment B · children's check-in.
--   child_care_notes        allergies and care notes: readable only with children.care
--   child_checkins          a child handed over at a session, then released
--   child_pickup_attempts   append-only: EVERY attempt to collect a child, released or refused
--   child_incidents         incident reports (children.care), never edited
-- Rules carried here:
--   * a child is released only to a contact recorded on the child's own record
--     and marked "authorised guardian" (Division 01 family links). Being a
--     parent is not enough without that mark;
--   * the collector presents the 6-digit code given at check-in. The code is
--     stored hashed, so staff cannot read it back. After 5 wrong codes the
--     check-in is locked;
--   * a lost code is replaced by an override with a written reason. An
--     override never replaces the authorisation check;
--   * check-in, release and refusals are written by functions only; a refusal
--     is RETURNED, not raised, so that its line in the trail is kept.
-- CHOSEN BY ENGINEERS, AWAITING OWNER CONFIRMATION: all of the above; who holds
-- children.checkin and children.care (seed, PROPOSED); a person known to be 18
-- or older cannot be checked in as a child.

create table public.child_care_notes (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id),
  branch_id       uuid not null,
  person_id       uuid not null,
  allergies       text check (allergies is null or char_length(allergies) <= 300),
  care_notes      text check (care_notes is null or char_length(care_notes) <= 600),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  created_by      uuid,
  updated_by      uuid,
  unique (person_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, person_id) references public.persons (organization_id, id)
);
create index child_care_notes_branch_idx on public.child_care_notes (branch_id);
create index child_care_notes_org_branch_idx on public.child_care_notes (organization_id, branch_id);

create table public.child_checkins (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations (id),
  branch_id              uuid not null,
  session_id             uuid not null,
  child_person_id        uuid not null,
  status                 text not null default 'checked_in' check (status in ('checked_in', 'released')),
  code_hash              text not null check (code_hash ~ '^[0-9a-f]{64}$'),
  dropped_by_name        text check (dropped_by_name is null or char_length(dropped_by_name) <= 160),
  checked_in_at          timestamptz not null default now(),
  checked_in_by          uuid,
  released_at            timestamptz,
  released_by            uuid,
  released_to_relationship_id uuid,
  released_to_name       text,
  release_method         text check (release_method in ('code', 'override')),
  unique (organization_id, id),
  unique (session_id, child_person_id),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, session_id) references public.attendance_sessions (organization_id, id),
  foreign key (organization_id, child_person_id) references public.persons (organization_id, id),
  check ((status = 'released') = (released_at is not null))
);
create index child_checkins_child_idx on public.child_checkins (child_person_id, checked_in_at desc);
create index child_checkins_branch_idx on public.child_checkins (branch_id, status);
create index child_checkins_org_branch_idx on public.child_checkins (organization_id, branch_id);

create table public.child_pickup_attempts (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  checkin_id       uuid not null,
  relationship_id  uuid,
  collector_name   text,
  outcome          text not null check (outcome in ('released', 'released_override', 'refused_not_authorized', 'refused_wrong_code', 'refused_locked')),
  reason           text check (reason is null or char_length(reason) <= 300),
  actor_profile_id uuid,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, checkin_id) references public.child_checkins (organization_id, id)
);
create index child_pickup_attempts_checkin_idx on public.child_pickup_attempts (checkin_id, created_at);
create index child_pickup_attempts_branch_idx on public.child_pickup_attempts (branch_id);
create index child_pickup_attempts_org_branch_idx on public.child_pickup_attempts (organization_id, branch_id);

create table public.child_incidents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  branch_id        uuid not null,
  child_person_id  uuid not null,
  occurred_on      date not null default current_date,
  description      text not null check (char_length(btrim(description)) between 3 and 1000),
  action_taken     text check (action_taken is null or char_length(action_taken) <= 600),
  reported_by      uuid,
  created_at       timestamptz not null default now(),
  foreign key (organization_id, branch_id) references public.branches (organization_id, id),
  foreign key (organization_id, child_person_id) references public.persons (organization_id, id)
);
create index child_incidents_child_idx on public.child_incidents (child_person_id, created_at desc);
create index child_incidents_branch_idx on public.child_incidents (branch_id);
create index child_incidents_org_branch_idx on public.child_incidents (organization_id, branch_id);

create trigger child_pickup_attempts_append_only before update or delete on public.child_pickup_attempts
  for each row execute function app.append_only();
create trigger child_pickup_attempts_no_truncate before truncate on public.child_pickup_attempts
  for each statement execute function app.append_only();
create trigger child_incidents_append_only before update or delete on public.child_incidents
  for each row execute function app.append_only();

-- Care notes and incidents are filed in the child's branch; an incident is signed by its author.
create function app.child_record_branch() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row jsonb := to_jsonb(new);
  v_person uuid := coalesce(v_row ->> 'child_person_id', v_row ->> 'person_id')::uuid;
begin
  if tg_op = 'UPDATE' and v_person is distinct from coalesce(to_jsonb(old) ->> 'child_person_id', to_jsonb(old) ->> 'person_id')::uuid then
    raise exception 'this record stays with its child' using errcode = '42501';
  end if;
  new.branch_id := app.person_branch(v_person);
  if new.branch_id is null then
    raise exception 'unknown person' using errcode = '23503';
  end if;
  return new;
end $$;
-- An incident is signed and dated by the database.
create function app.sign_child_incident() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.reported_by := (select auth.uid()); new.created_at := now();
  return new;
end $$;
create trigger child_incidents_sign before insert on public.child_incidents
  for each row execute function app.sign_child_incident();
create trigger child_care_notes_branch before insert or update on public.child_care_notes
  for each row execute function app.child_record_branch();
create trigger child_incidents_branch before insert on public.child_incidents
  for each row execute function app.child_record_branch();

create trigger child_care_notes_lock_tenant before update on public.child_care_notes for each row execute function app.lock_tenant_key();
create trigger child_checkins_lock_tenant before update on public.child_checkins for each row execute function app.lock_tenant_key();
create trigger child_pickup_attempts_lock_tenant before update on public.child_pickup_attempts for each row execute function app.lock_tenant_key();
create trigger child_incidents_lock_tenant before update on public.child_incidents for each row execute function app.lock_tenant_key();
create trigger zz_stamp before insert or update on public.child_care_notes for each row execute function app.stamp();
create trigger audit after insert or update or delete on public.child_checkins for each row execute function app.audit('code_hash');

grant all on public.child_care_notes, public.child_checkins, public.child_pickup_attempts, public.child_incidents to service_role;
grant select, insert, update on public.child_care_notes to authenticated;
grant select on public.child_checkins, public.child_pickup_attempts to authenticated;
grant select, insert on public.child_incidents to authenticated;
alter table public.child_care_notes enable row level security;
alter table public.child_checkins enable row level security;
alter table public.child_pickup_attempts enable row level security;
alter table public.child_incidents enable row level security;

create policy child_care_notes_select on public.child_care_notes for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('children.care'))::uuid[]));
create policy child_care_notes_insert on public.child_care_notes for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('children.care'))::uuid[]));
create policy child_care_notes_update on public.child_care_notes for update to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('children.care'))::uuid[]))
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('children.care'))::uuid[]));
create policy child_checkins_select on public.child_checkins for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('children.checkin'))::uuid[]));
create policy child_pickup_attempts_select on public.child_pickup_attempts for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('children.checkin'))::uuid[]));
create policy child_incidents_select on public.child_incidents for select to authenticated
  using (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('children.care'))::uuid[]));
create policy child_incidents_insert on public.child_incidents for insert to authenticated
  with check (organization_id = any ((select app.org_ids())::uuid[]) and branch_id = any ((select app.branch_ids('children.care'))::uuid[]));

create function app.child_code_hash(p_checkin_id uuid, p_code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_checkin_id::text || ':' || coalesce(p_code, ''), 'UTF8')), 'hex')
$$;

-- Check a child in to an open session. Returns the 6-digit code ONCE: it is what the collector will present.
create function public.check_in_child(p_session_id uuid, p_child_person_id uuid, p_dropped_by_name text default null)
returns table (checkin_id uuid, pickup_code text)
language plpgsql security definer set search_path = '' as $$
declare
  v_session public.attendance_sessions;
  v_child public.persons;
  v_id uuid := gen_random_uuid();
  v_code text := lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select * into v_session from public.attendance_sessions s where s.id = p_session_id;
  if v_session.id is null or not app.has_permission('children.checkin', v_session.organization_id, v_session.branch_id) then
    raise exception 'session not found or not allowed' using errcode = '42501';
  end if;
  if v_session.status <> 'open' then
    raise exception 'this session is closed' using errcode = '23514';
  end if;
  select * into v_child from public.persons p
  where p.id = p_child_person_id and p.organization_id = v_session.organization_id and p.archived_at is null;
  if v_child.id is null then
    raise exception 'unknown child' using errcode = '23503';
  end if;
  if v_child.date_of_birth is not null and v_child.date_of_birth <= current_date - interval '18 years' then
    raise exception 'this person is an adult' using errcode = '23514';
  end if;
  insert into public.child_checkins (id, organization_id, branch_id, session_id, child_person_id, code_hash, dropped_by_name, checked_in_by)
  values (v_id, v_session.organization_id, v_session.branch_id, p_session_id, p_child_person_id,
          app.child_code_hash(v_id, v_code), nullif(btrim(p_dropped_by_name), ''), (select auth.uid()));
  -- The child is present at the session.
  perform set_config('app.attendance_correction', 'on', true);
  insert into public.attendance_records (organization_id, branch_id, session_id, person_id, method)
  values (v_session.organization_id, v_session.branch_id, p_session_id, p_child_person_id, 'staff')
  on conflict (session_id, person_id) do nothing;
  perform set_config('app.attendance_correction', '', true);
  return query select v_id, v_code;
end $$;

-- Release a child. Returns the outcome; a refusal is returned (not raised) so that its line stays in the trail.
create function public.release_child(p_checkin_id uuid, p_relationship_id uuid, p_code text default null, p_override_reason text default null)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_checkin public.child_checkins;
  v_rel public.person_relationships;
  v_name text;
  v_wrong integer;
  v_outcome text;
  v_override boolean := char_length(btrim(coalesce(p_override_reason, ''))) >= 5;
begin
  if (select auth.uid()) is null or not app.is_active() then
    raise exception 'sign-in required' using errcode = '42501';
  end if;
  select * into v_checkin from public.child_checkins c where c.id = p_checkin_id for update;
  if v_checkin.id is null or not app.has_permission('children.checkin', v_checkin.organization_id, v_checkin.branch_id) then
    raise exception 'check-in not found or not allowed' using errcode = '42501';
  end if;
  if v_checkin.status <> 'checked_in' then
    raise exception 'this child has already been released' using errcode = '23514';
  end if;

  -- The collector must be a contact recorded on THIS child's record and marked as authorised guardian.
  select * into v_rel from public.person_relationships r
  where r.id = p_relationship_id and r.person_id = v_checkin.child_person_id
    and r.archived_at is null and r.is_authorized_guardian;
  if v_rel.id is not null then
    select coalesce(p.first_name || ' ' || p.last_name, v_rel.related_name) into v_name
    from (select 1) one left join public.persons p on p.id = v_rel.related_person_id;
  end if;
  select count(*) into v_wrong from public.child_pickup_attempts a
  where a.checkin_id = v_checkin.id and a.outcome = 'refused_wrong_code';

  if v_rel.id is null then
    v_outcome := 'refused_not_authorized';
  elsif v_override then
    v_outcome := 'released_override';
  elsif v_wrong >= 5 then
    v_outcome := 'refused_locked';
  elsif app.child_code_hash(v_checkin.id, btrim(p_code)) is distinct from v_checkin.code_hash then
    v_outcome := 'refused_wrong_code';
  else
    v_outcome := 'released';
  end if;

  insert into public.child_pickup_attempts (organization_id, branch_id, checkin_id, relationship_id, collector_name, outcome, reason, actor_profile_id)
  values (v_checkin.organization_id, v_checkin.branch_id, v_checkin.id, p_relationship_id, v_name, v_outcome,
          case when v_outcome = 'released_override' then btrim(p_override_reason) end, (select auth.uid()));
  if v_outcome in ('released', 'released_override') then
    update public.child_checkins
    set status = 'released', released_at = now(), released_by = (select auth.uid()),
        released_to_relationship_id = v_rel.id, released_to_name = v_name,
        release_method = case when v_outcome = 'released' then 'code' else 'override' end
    where id = v_checkin.id;
  end if;
  return v_outcome;
end $$;

-- The check-in desk for one session: children handed over, with who may collect each of them.
create function public.children_desk(p_session_id uuid)
returns table (checkin_id uuid, child_person_id uuid, first_name text, last_name text, status text,
               checked_in_at timestamptz, released_at timestamptz, released_to_name text, release_method text,
               dropped_by_name text, contacts jsonb)
language sql stable security definer set search_path = '' as $$
  select c.id, p.id, p.first_name, p.last_name, c.status, c.checked_in_at, c.released_at, c.released_to_name, c.release_method,
         c.dropped_by_name,
         coalesce((select jsonb_agg(jsonb_build_object('relationship_id', r.id, 'kind', r.kind,
                                                       'name', coalesce(g.first_name || ' ' || g.last_name, r.related_name))
                                    order by r.created_at)
                   from public.person_relationships r left join public.persons g on g.id = r.related_person_id
                   where r.person_id = p.id and r.archived_at is null and r.is_authorized_guardian), '[]'::jsonb)
  from public.child_checkins c
  join public.persons p on p.id = c.child_person_id
  where c.session_id = p_session_id
    and app.is_active()
    and c.branch_id = any (app.branch_ids('children.checkin'))
  order by c.status, lower(p.last_name), lower(p.first_name)
$$;

grant execute on function
  public.check_in_child(uuid, uuid, text),
  public.release_child(uuid, uuid, text, text),
  public.children_desk(uuid)
to authenticated;
