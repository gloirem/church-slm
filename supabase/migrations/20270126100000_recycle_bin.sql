-- Records created by mistake: delete them, and bring them back (owner, 20 and
-- 22 Dec 2026).
--
-- One mechanism for the whole platform. Each kind of record names the right that
-- deletes it, the rows that belong to it and leave with it, and the links that
-- are simply undone. Anything else that points to the record is real history
-- (a payment, a registration, a check-in…): the deletion is then refused and the
-- reason is given. A deleted record is kept whole in recycle_bin and can be put
-- back exactly as it was.
create table public.recycle_bin (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations (id),
  kind             text not null,
  record_id        uuid not null,
  label            text not null,
  reason           text check (reason is null or char_length(reason) <= 500),
  content          jsonb not null,
  attached         integer not null default 0,
  deleted_by       uuid,
  deleted_by_name  text,
  deleted_at       timestamptz not null default now(),
  restored_at      timestamptz,
  restored_by      uuid,
  restored_by_name text,
  purged_at        timestamptz
);
create index recycle_bin_org_idx on public.recycle_bin (organization_id, deleted_at desc);
alter table public.recycle_bin enable row level security;
-- The content is a copy of the record: it is read through recycle_list only, without it.
revoke all on public.recycle_bin from anon, authenticated;
grant all on public.recycle_bin to service_role;
create policy recycle_bin_none on public.recycle_bin for select to authenticated using (false);
create trigger recycle_bin_lock_tenant before update on public.recycle_bin for each row execute function app.lock_tenant_key();
create trigger audit after insert or update or delete on public.recycle_bin for each row execute function app.audit('content');

create function app.recycle_kinds() returns table (kind text, tbl text, permission text, branch_column text, label text, owned text[], detach text[])
language sql immutable set search_path = '' as $$
  values
    ('person', 'persons', 'persons.archive', 'primary_branch_id', 'r.first_name || '' '' || r.last_name',
      array['members', 'member_status_history', 'baptisms', 'person_relationships', 'followups', 'followup_contacts', 'membership_applications', 'consent_records', 'comm_consents',
            'ministry_members', 'small_group_members', 'care_reminders', 'volunteer_profiles'], array[]::text[]),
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

-- May the reader delete (or bring back) this very row?
create function app.recycle_allowed(p_permission text, p_branch_column text, p_row jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select app.is_active() and (p_row ->> 'organization_id')::uuid = any (app.org_ids()) and case
    when p_permission = 'social' then (p_row ->> 'organization_id')::uuid = any (app.social_lead_org_ids())
    when p_permission = 'interview' then app.can_see_interview((p_row ->> 'branch_id')::uuid, (p_row ->> 'counselor_profile_id')::uuid, (p_row ->> 'created_by')::uuid)
    when p_branch_column is not null and p_row ->> p_branch_column is not null then (p_row ->> p_branch_column)::uuid = any (app.branch_ids(p_permission))
    else (p_row ->> 'organization_id')::uuid = any (app.permission_org_ids(p_permission))
  end
$$;

-- Records whose guards say "kept": being the owner of the button is not enough.
create function app.recycle_refusal(p_kind text, p_row jsonb) returns text
language sql stable security definer set search_path = '' as $$
  select case p_kind
    when 'person' then case when p_row ->> 'profile_id' is not null then 'account' end
    when 'message' then case when p_row ->> 'status' <> 'draft' then 'sent' end
    when 'document' then case when exists (select 1 from public.gov_document_versions v where v.document_id = (p_row ->> 'id')::uuid and v.status <> 'draft') then 'approved' end
    when 'meeting' then case when p_row ->> 'minutes_status' = 'approved' then 'approved' end
    when 'branch' then case when (p_row ->> 'is_headquarters')::boolean then 'headquarters' end
    when 'beneficiary' then null
  end
$$;

-- The rows that leave with a record, level by level. `rows` keeps each row whole.
create function app.recycle_collect(p_tbl text, p_row jsonb, p_owned text[], p_detach text[], out rows jsonb, out links jsonb, out blockers jsonb)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_level jsonb := jsonb_build_object(p_tbl, jsonb_build_array(p_row)); v_next jsonb; f record; v_found jsonb; v_new jsonb; v_cond text; v_depth integer := 0;
begin
  rows := v_level; links := '[]'; blockers := '{}';
  while v_level <> '{}'::jsonb and v_depth < 8 loop
    v_next := '{}'; v_depth := v_depth + 1;
    for f in
      select c.relname::text as parent, d.relname::text as child, k.conkey, k.confkey, k.conrelid, k.confrelid
      from pg_catalog.pg_constraint k join pg_catalog.pg_class c on c.oid = k.confrelid join pg_catalog.pg_class d on d.oid = k.conrelid
      where k.contype = 'f' and k.connamespace = 'public'::regnamespace and v_level ? c.relname::text
      order by 2, k.conname
    loop
      select string_agg(format('to_jsonb(x) ->> %L = p ->> %L', a.attname, b.attname), ' and ') into v_cond
      from unnest(f.conkey, f.confkey) u(ck, pk)
      join pg_catalog.pg_attribute a on a.attrelid = f.conrelid and a.attnum = u.ck
      join pg_catalog.pg_attribute b on b.attrelid = f.confrelid and b.attnum = u.pk;
      execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where exists (select 1 from jsonb_array_elements($1) p where %s)', f.child, v_cond)
        into v_found using v_level -> f.parent;
      -- Rows already leaving are not found twice.
      select coalesce(jsonb_agg(e), '[]'::jsonb) into v_new from jsonb_array_elements(v_found) e
      where not exists (select 1 from jsonb_array_elements(coalesce(rows -> f.child, '[]'::jsonb)) o where o = e);
      continue when v_new = '[]'::jsonb;
      if f.child = any (p_owned) then
        rows := jsonb_set(rows, array[f.child], coalesce(rows -> f.child, '[]'::jsonb) || v_new);
        v_next := jsonb_set(v_next, array[f.child], coalesce(v_next -> f.child, '[]'::jsonb) || v_new);
      elsif exists (select 1 from unnest(f.conkey) ck join pg_catalog.pg_attribute a on a.attrelid = f.conrelid and a.attnum = ck where f.child || '.' || a.attname = any (p_detach)) then
        links := links || (select jsonb_agg(jsonb_build_object('t', f.child, 'c', a.attname, 'id', e ->> 'id', 'v', e ->> a.attname::text))
                           from jsonb_array_elements(v_new) e, unnest(f.conkey) ck join pg_catalog.pg_attribute a on a.attrelid = f.conrelid and a.attnum = ck where f.child || '.' || a.attname = any (p_detach));
      else
        blockers := jsonb_set(blockers, array[f.child], to_jsonb(coalesce((blockers ->> f.child)::integer, 0) + jsonb_array_length(v_new)));
      end if;
    end loop;
    v_level := v_next;
  end loop;
end $$;

create function app.recycle_row(p_organization_id uuid, p_kind text, p_id uuid, out k_tbl text, out k_owned text[], out k_detach text[], out r jsonb, out label text)
language plpgsql stable security definer set search_path = '' as $$
declare k record;
begin
  select * into k from app.recycle_kinds() x where x.kind = p_kind;
  if not found then raise exception 'unknown kind' using errcode = '22023'; end if;
  execute format('select to_jsonb(r), left(coalesce(%s, ''—''), 200) from public.%I r where r.id = $1 and r.organization_id = $2', k.label, k.tbl) into r, label using p_id, p_organization_id;
  if r is null or not app.recycle_allowed(k.permission, k.branch_column, r) then raise exception 'not allowed' using errcode = '42501'; end if;
  k_tbl := k.tbl; k_owned := k.owned; k_detach := k.detach;
end $$;

-- What would happen: said before anything is deleted.
create function public.recycle_preview(p_organization_id uuid, p_kind text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v record; c record;
begin
  select * into v from app.recycle_row(p_organization_id, p_kind, p_id);
  select * into c from app.recycle_collect(v.k_tbl, v.r, v.k_owned, v.k_detach);
  return jsonb_build_object('label', v.label, 'refusal', app.recycle_refusal(p_kind, v.r), 'blockers', c.blockers,
    'links', jsonb_array_length(c.links),
    'attached', (select coalesce(jsonb_object_agg(key, jsonb_array_length(value)), '{}'::jsonb) from jsonb_each(c.rows) where key <> v.k_tbl));
end $$;

-- Deleting and putting back move whole rows. The tables' own triggers (numbers,
-- histories, notices) must not run again for them, so they are off for these
-- tables inside this transaction only, which holds the tables meanwhile. The
-- links between tables stay checked throughout.
create function app.recycle_triggers(p_tables text[], p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare t text;
begin
  perform set_config('lock_timeout', '4s', true);
  for t in select distinct x from unnest(p_tables) x order by x loop
    execute format('alter table public.%I %s trigger user', t, case when p_on then 'enable' else 'disable' end);
  end loop;
end $$;

create function public.recycle_delete(p_organization_id uuid, p_kind text, p_id uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v record; c record; v_tables text[]; v_left text[]; t text; l record; v_before integer; v_n integer; v_bin uuid;
begin
  select * into v from app.recycle_row(p_organization_id, p_kind, p_id);
  select array_agg(x) into v_tables from unnest(array[v.k_tbl] || v.k_owned || (select coalesce(array_agg(split_part(d, '.', 1)), '{}') from unnest(v.k_detach) d)) x;
  perform app.recycle_triggers(v_tables, false);
  -- Read again now that nobody else can write.
  select * into v from app.recycle_row(p_organization_id, p_kind, p_id);
  select * into c from app.recycle_collect(v.k_tbl, v.r, v.k_owned, v.k_detach);
  if c.blockers <> '{}'::jsonb or app.recycle_refusal(p_kind, v.r) is not null then raise exception 'other records depend on it' using errcode = '23514'; end if;
  insert into public.recycle_bin (organization_id, kind, record_id, label, reason, content, attached, deleted_by, deleted_by_name)
  values (p_organization_id, p_kind, p_id, v.label, nullif(left(btrim(coalesce(p_reason, '')), 500), ''), jsonb_build_object('rows', c.rows, 'links', c.links),
          (select coalesce(sum(jsonb_array_length(value)), 0)::integer - 1 from jsonb_each(c.rows)), (select auth.uid()), app.my_name())
  returning id into v_bin;
  for l in select * from jsonb_to_recordset(c.links) as x(t text, c text, id uuid) loop
    execute format('update public.%I set %I = null where id = $1', l.t, l.c) using l.id;
  end loop;
  -- Children before parents: a table still pointed at is tried again.
  select array_agg(key) into v_left from jsonb_object_keys(c.rows) key;
  while cardinality(v_left) > 0 loop
    v_before := cardinality(v_left);
    foreach t in array v_left loop
      begin
        execute format('delete from public.%I x where to_jsonb(x) in (select e from jsonb_array_elements($1) e)', t) using c.rows -> t;
        get diagnostics v_n = row_count;
        if v_n <> jsonb_array_length(c.rows -> t) then raise exception 'the record changed meanwhile' using errcode = '40001'; end if;
        v_left := array_remove(v_left, t);
      exception when foreign_key_violation then null;
      end;
    end loop;
    if cardinality(v_left) = v_before then raise exception 'other records depend on it' using errcode = '23514'; end if;
  end loop;
  perform app.recycle_triggers(v_tables, true);
  return v_bin;
end $$;

create function public.recycle_restore(p_bin uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare b public.recycle_bin; k record; v_tables text[]; v_left text[]; t text; l record; v_before integer; v_cols text;
begin
  select * into b from public.recycle_bin where id = p_bin and restored_at is null and purged_at is null for update;
  select * into k from app.recycle_kinds() x where x.kind = b.kind;
  if b.id is null or not found or not app.recycle_allowed(k.permission, k.branch_column, b.content -> 'rows' -> k.tbl -> 0) then raise exception 'not allowed' using errcode = '42501'; end if;
  select array_agg(x) into v_tables from unnest(array[k.tbl] || k.owned || (select coalesce(array_agg(split_part(d, '.', 1)), '{}') from unnest(k.detach) d)) x;
  perform app.recycle_triggers(v_tables, false);
  select array_agg(key) into v_left from jsonb_object_keys(b.content -> 'rows') key;
  while cardinality(v_left) > 0 loop
    v_before := cardinality(v_left);
    foreach t in array v_left loop
      select string_agg(quote_ident(a.attname), ', ') into v_cols from pg_catalog.pg_attribute a
      where a.attrelid = format('public.%I', t)::regclass and a.attnum > 0 and not a.attisdropped and a.attgenerated = '';
      begin
        execute format('insert into public.%I (%s) overriding system value select %s from jsonb_populate_recordset(null::public.%I, $1)', t, v_cols, v_cols, t) using b.content -> 'rows' -> t;
        v_left := array_remove(v_left, t);
      exception when foreign_key_violation then null;
      end;
    end loop;
    if cardinality(v_left) = v_before then raise exception 'a record it depends on no longer exists' using errcode = '23503'; end if;
  end loop;
  for l in select * from jsonb_to_recordset(b.content -> 'links') as x(t text, c text, id uuid, v uuid) loop
    execute format('update public.%I set %I = $1 where id = $2 and %I is null', l.t, l.c, l.c) using l.v, l.id;
  end loop;
  perform app.recycle_triggers(v_tables, true);
  update public.recycle_bin set restored_at = now(), restored_by = (select auth.uid()), restored_by_name = app.my_name() where id = b.id;
  return b.record_id::text;
end $$;

-- For good: the copy goes, the line that says who deleted what and when stays.
create function public.recycle_purge(p_bin uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare b public.recycle_bin; k record;
begin
  select * into b from public.recycle_bin where id = p_bin and restored_at is null and purged_at is null for update;
  select * into k from app.recycle_kinds() x where x.kind = b.kind;
  if b.id is null or not found or not app.recycle_allowed(k.permission, k.branch_column, b.content -> 'rows' -> k.tbl -> 0)
     or not (b.organization_id = any (app.permission_org_ids('settings.manage'))) then raise exception 'not allowed' using errcode = '42501'; end if;
  update public.recycle_bin set content = '{}'::jsonb, purged_at = now() where id = b.id;
end $$;

-- The bin shows each reader the records they could have deleted themselves.
create function public.recycle_list(p_organization_id uuid) returns table (id uuid, kind text, label text, reason text, attached integer, deleted_by_name text, deleted_at timestamptz, can_purge boolean)
language sql stable security definer set search_path = '' as $$
  select b.id, b.kind, b.label, b.reason, b.attached, b.deleted_by_name, b.deleted_at, b.organization_id = any (app.permission_org_ids('settings.manage'))
  from public.recycle_bin b join app.recycle_kinds() k on k.kind = b.kind
  where b.organization_id = p_organization_id and b.restored_at is null and b.purged_at is null
    and app.recycle_allowed(k.permission, k.branch_column, b.content -> 'rows' -> k.tbl -> 0)
  order by b.deleted_at desc limit 300
$$;

revoke all on function app.recycle_kinds(), app.recycle_allowed(text, text, jsonb), app.recycle_refusal(text, jsonb), app.recycle_collect(text, jsonb, text[], text[]), app.recycle_row(uuid, text, uuid),
  app.recycle_triggers(text[], boolean) from public, anon, authenticated;
revoke all on function public.recycle_preview(uuid, text, uuid), public.recycle_delete(uuid, text, uuid, text), public.recycle_restore(uuid), public.recycle_purge(uuid), public.recycle_list(uuid) from public, anon;
grant execute on function public.recycle_preview(uuid, text, uuid), public.recycle_delete(uuid, text, uuid, text), public.recycle_restore(uuid), public.recycle_purge(uuid), public.recycle_list(uuid) to authenticated;
